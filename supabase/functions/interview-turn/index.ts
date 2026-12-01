// دورة المقابلة: حفظ الإجابة ← علامات الخطر ← الذكاء ← الفحص ← الاحتياطي ← الإلزامية ← الإكمال.
import { callJson } from "../_shared/ai/router.ts";
import { serviceClient } from "../_shared/db.ts";
import { fail, json, logEvent, preflight, serve } from "../_shared/http.ts";
import { ageFrom, loadAppointment, loadTurns, publicQuestion, type TurnRow } from "../_shared/patient.ts";
import { checkPlan, mergePlan, remainingPlan, trailingDontKnow } from "../_shared/interview-logic.ts";
import { buildInterviewMessages } from "../_shared/prompts/interview-turn.ts";
import { evaluateRedFlags, type RedFlagRule } from "../_shared/redflags.ts";
import { type CaseState, emptyCaseState, TurnResult } from "../_shared/schemas.ts";
import { generateSummary } from "../_shared/summary.ts";
import { cleanOptions, collectSources, invalidSources, validateNextQuestion } from "../_shared/validators.ts";

declare const EdgeRuntime: { waitUntil(p: Promise<unknown>): void } | undefined;

const MODES = new Set(["choice", "text", "voice"]);
const MAX_ANSWER_CHARS = 4000;

serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail(405, "method");

  let body: { token?: unknown; answer?: unknown; input_mode?: unknown; finish?: unknown; low_confidence_spans?: unknown };
  try { body = await req.json(); } catch { return fail(400, "bad_request"); }

  const loaded = await loadAppointment(body.token, true);
  if (!loaded.ok) return fail(loaded.code === "bad_token" ? 404 : 410, loaded.code);
  const appt = loaded.appt;
  if (appt.status !== "in_progress") return json({ status: appt.status, question: null });

  const db = serviceClient();
  const answer = typeof body.answer === "string" ? body.answer.trim().slice(0, MAX_ANSWER_CHARS) : "";
  const mode = typeof body.input_mode === "string" && MODES.has(body.input_mode) ? body.input_mode : "text";
  const finish = body.finish === true;

  let turns = await loadTurns(appt.id);
  const open = turns.find((t) => t.answer_text === null);
  if (open) {
    if (!answer && !finish) return fail(400, "empty_answer", "اكتب إجابتك أو اختر من الخيارات.");
    if (answer) {
      await db.from("turns").update({
        answer_text: answer, input_mode: mode, answered_at: new Date().toISOString(),
        low_confidence_spans: Array.isArray(body.low_confidence_spans) ? body.low_confidence_spans : [],
      }).eq("id", open.id);
      turns = turns.map((t) => (t.id === open.id ? { ...t, answer_text: answer, input_mode: mode } : t));
    } else {
      // «انتهيت» على سؤال مفتوح: يُحذف السؤال غير المُجاب.
      await db.from("turns").delete().eq("id", open.id);
      turns = turns.filter((t) => t.id !== open.id);
    }
  }
  const answered = turns.filter((t) => t.answer_text !== null);

  const { data: csRow } = await db.from("case_states").select("state").eq("appointment_id", appt.id).maybeSingle();
  let caseState: CaseState = { ...emptyCaseState(), ...((csRow?.state ?? {}) as Partial<CaseState>) };

  // 1) علامات الخطر بالقواعد (قبل أي ذكاء)
  const { data: rules } = await db.from("red_flag_rules").select("id, label, patient_message, groups, tags_all, enabled").eq("clinic_id", appt.clinic_id);
  const ruleHits = evaluateRedFlags((rules ?? []) as RedFlagRule[], answered.map((t) => t.answer_text!), caseState.symptom_tags);
  // مصدر التنبيه: الإجابات التي طابقت القاعدة، وإلا آخر إجابة (هي التي أدت للتقييم).
  const lastSeq = answered.at(-1)?.seq;
  const seqsOf = (idx: number[]) => {
    const s = idx.map((i) => answered[i]?.seq).filter((x): x is number => typeof x === "number");
    return s.length ? s : lastSeq ? [lastSeq] : [];
  };
  if (ruleHits.length) return await emergency(appt.id, appt.clinic_id, ruleHits.map((h) => ({ rule_id: h.rule_id, detail: h.label, turn_seqs: seqsOf(h.answer_indexes) })), ruleHits[0].patient_message);

  // 2) هل نحن في مرحلة الأسئلة الإلزامية؟
  const { data: mandatory } = await db.from("mandatory_questions").select("field, question_text, options, position").eq("clinic_id", appt.clinic_id).eq("enabled", true).order("position");
  const inMandatoryPhase = finish || turns.some((t) => t.kind === "mandatory");
  const guard = Number(Deno.env.get("MAX_TURNS_GUARD") ?? "50");
  const guardHit = guard > 0 && answered.length >= guard;
  if (guardHit) logEvent("max_turns_guard", { appointment: appt.id, turns: answered.length });

  let next: { kind: string; field: string | null; text: string; options: string[]; model?: string } | null = null;
  let completeness: number | null = null;

  if (!inMandatoryPhase && !guardHit) {
    const validIds = new Set(answered.map((t) => `t${t.seq}`));
    const previous = turns.map((t) => ({ question: t.question_text, field: t.field }));
    const mandatoryFields = (mandatory ?? []).map((m) => m.field);
    const { data: clinic } = await db.from("clinics").select("ai_notes").eq("id", appt.clinic_id).single();
    const askedFields = turns.map((t) => t.field);
    const prevPlan = mergePlan(caseState.plan, [], mandatoryFields);
    const signals = {
      questionsAsked: Math.max(0, turns.length - 1),
      trailingDontKnow: trailingDontKnow(answered.map((t) => t.answer_text)),
      plan: prevPlan,
      remaining: remainingPlan(prevPlan, askedFields),
    };

    const ai = await callJson({
      clinicId: appt.clinic_id,
      purpose: "interview_turn",
      schema: TurnResult,
      messages: buildInterviewMessages({
        age: ageFrom(appt.birth_year), sex: appt.sex, clinicNotes: clinic?.ai_notes, caseState,
        turns: turns.map((t) => ({ id: `t${t.seq}`, question: t.question_text, answer: t.answer_text, field: t.field })),
        mandatoryFields,
        signals,
      }),
      check: (r) => {
        // تنبيه الخطر من الذكاء لا يُرفض أبدًا بسبب فحوص السؤال التالي (القاعدة 2: الذكاء يضيف ولا يُسقَط تنبيهه).
        if (r.ai_red_flag) return null;
        const bad = invalidSources(collectSources(r.case_state), validIds);
        if (bad.length) return `unknown sources ${bad.join(",")}; valid ids: ${[...validIds].join(",")}`;
        if (!r.stop && !r.next_question) return "stop=false requires next_question";
        if (r.next_question) {
          const v = validateNextQuestion(r.next_question, previous, mandatoryFields);
          if (!v.ok) return `next_question rejected: ${v.reason}${v.detail ? ` (${v.detail})` : ""}`;
        }
        return checkPlan(r, mergePlan(prevPlan, r.case_state.plan, mandatoryFields), askedFields);
      },
    });

    if (ai) {
      // الخطة تُدمج في الخادم: لا يُحذف منها بند سابق.
      caseState = { ...ai.value.case_state, plan: mergePlan(prevPlan, ai.value.case_state.plan, mandatoryFields) };
      completeness = ai.value.completeness;
      await db.from("case_states").upsert({ appointment_id: appt.id, state: caseState, completeness, updated_at: new Date().toISOString() });
      if (ai.value.ai_red_flag) {
        return await emergency(appt.id, appt.clinic_id, [{ rule_id: null, detail: ai.value.ai_red_flag.reason, turn_seqs: seqsOf([]) }], null, "ai");
      }
      // وسوم جديدة قد تُطلق قاعدة بالوسوم
      const tagHits = evaluateRedFlags((rules ?? []) as RedFlagRule[], [], caseState.symptom_tags);
      if (tagHits.length) return await emergency(appt.id, appt.clinic_id, tagHits.map((h) => ({ rule_id: h.rule_id, detail: h.label, turn_seqs: seqsOf([]) })), tagHits[0].patient_message);
      if (!ai.value.stop && ai.value.next_question) {
        const q = ai.value.next_question;
        next = { kind: "generated", field: q.target_field, text: q.text, options: cleanOptions(q.options), model: ai.model };
      }
      logEvent("ai_turn", { appointment: appt.id, model: ai.model, stop: ai.value.stop, reason: ai.value.stop_reason, completeness, plan_items: caseState.plan.length, dont_know: signals.trailingDontKnow });
    } else {
      // 3) الذكاء غير متاح: سؤال احتياطي لم يُسأل بعد
      const { data: fb } = await db.from("fallback_questions").select("field, question_text, options").eq("clinic_id", appt.clinic_id).order("position");
      const asked = new Set(turns.map((t) => t.field));
      const f = (fb ?? []).find((q) => !asked.has(q.field));
      if (f) next = { kind: "fallback", field: f.field, text: f.question_text, options: f.options as string[] };
      logEvent("ai_unavailable", { appointment: appt.id, fallback: !!f });
    }
  }

  // 4) الأسئلة الإلزامية بعد التوقف
  if (!next) {
    const asked = new Set(turns.map((t) => t.field));
    const covered = (field: string) => {
      const v = (caseState as Record<string, unknown>)[field];
      return !!(v && typeof v === "object" && "sources" in (v as object));
    };
    const m = (mandatory ?? []).find((q) => !asked.has(q.field) && !covered(q.field));
    if (m) next = { kind: "mandatory", field: m.field, text: m.question_text, options: m.options as string[] };
  }

  // 5) الإكمال
  if (!next) {
    await db.from("appointments").update({ status: "completed", completed_at: new Date().toISOString() }).eq("id", appt.id);
    const job = generateSummary(appt.id).catch((e) => logEvent("summary_failed", { appointment: appt.id, error: String(e?.message ?? e) }));
    if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job); else await job;
    logEvent("interview_completed", { appointment: appt.id, turns: answered.length });
    return json({ status: "completed", question: null, completeness: 100 });
  }

  const seq = (turns.at(-1)?.seq ?? 0) + 1;
  const { data: inserted, error } = await db.from("turns").insert({
    appointment_id: appt.id, seq, kind: next.kind, field: next.field,
    question_text: next.text, options: next.options, model: next.model ?? null,
  }).select("id, seq, kind, field, question_text, options, answer_text, input_mode").single();
  if (error || !inserted) { logEvent("turn_insert_failed", { appointment: appt.id }); return fail(500, "server"); }

  // بعد إجابتين «لا أعرف» متتاليتين يُقترح على المريض زر «انتهيت» (القرار له).
  const suggestFinish = next.kind === "generated" && trailingDontKnow(answered.map((t) => t.answer_text)) >= 2;
  return json({ status: "in_progress", question: publicQuestion(inserted as TurnRow), completeness: completeness ?? undefined, suggest_finish: suggestFinish });
});

async function emergency(appointmentId: string, clinicId: string, events: { rule_id: string | null; detail: string; turn_seqs: number[] }[], message: string | null, source: "rule" | "ai" = "rule") {
  const db = serviceClient();
  await db.from("red_flag_events").insert(events.map((e) => ({ appointment_id: appointmentId, rule_id: e.rule_id, source, detail: e.detail, turn_seqs: e.turn_seqs })));
  await db.from("appointments").update({ status: "emergency" }).eq("id", appointmentId);
  const { data: clinic } = await db.from("clinics").select("emergency_phone, phone").eq("id", clinicId).single();
  logEvent("red_flag", { appointment: appointmentId, source, count: events.length });
  const job = generateSummary(appointmentId).catch(() => {});
  if (typeof EdgeRuntime !== "undefined") EdgeRuntime.waitUntil(job);
  return json({
    status: "emergency",
    question: null,
    message: message ?? "ما وصفته قد يحتاج تقييمًا عاجلًا. توجّه لأقرب طوارئ الآن أو اتصل بالإسعاف.",
    emergency_phone: clinic?.emergency_phone ?? "191",
    clinic_phone: clinic?.phone ?? null,
  });
}
