// دورة المقابلة: حفظ الإجابة ← علامات الخطر ← الذكاء ← الفحص ← الاحتياطي
// ← الملخص للتأكيد ← «ما يشغل بالك» ← الإلزامية ← الإكمال. الترتيب في interview-logic.ts.
import { callJson } from "../_shared/ai/router.ts";
import { serviceClient } from "../_shared/db.ts";
import { fail, json, logEvent, preflight, serve } from "../_shared/http.ts";
import { ageFrom, loadAppointment, loadTurns, publicQuestion, type TurnRow } from "../_shared/patient.ts";
import {
  aiPhaseActive, checkPlan, chooseFallbackQuestion, clarifySecondPattern, closingStep, CONCERN_OPTIONS, CONCERN_QUESTION, contextualRecallQuestion, mergePlan, remainingPlan,
  COURSE_CLARIFICATION_FIELD, COURSE_CLARIFICATION_QUESTION, DANGER_DETAILS_QUESTION, needsDangerDetails, patternDetails, selectPatternDetail, SYSTEM_FIELDS, trailingDontKnow, wantsWhyNow, WHY_NOW_OPTIONS, WHY_NOW_QUESTION,
} from "../_shared/interview-logic.ts";
import {
  COURSE_EVIDENCE_CONFLICT, COURSE_REVIEW_FOCUS, coveredInterviewFields, enforceFindings, hasCourseEvidenceConflict, hasReportedCourse,
} from "../_shared/findings.ts";
import { buildInterviewMessages } from "../_shared/prompts/interview-turn.ts";
import { evaluateRedFlags, type RedFlagRule } from "../_shared/redflags.ts";
import { type CaseState, emptyCaseState, TurnResult } from "../_shared/schemas.ts";
import { generateSummary } from "../_shared/summary.ts";
import { collectSources, interviewQuestionOptions, invalidSources, isScreeningField, nextQuestionFeedback, normalizeFieldKey, validateNextQuestion, validateQuestion } from "../_shared/validators.ts";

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
      const { data: saved, error } = await db.from("turns").update({
        answer_text: answer, input_mode: mode, answered_at: new Date().toISOString(),
        low_confidence_spans: Array.isArray(body.low_confidence_spans) ? body.low_confidence_spans : [],
      }).eq("id", open.id).is("answer_text", null).select("id").maybeSingle();
      if (error) return fail(500, "server");
      if (!saved) return fail(409, "turn_already_changed");
      turns = turns.map((t) => (t.id === open.id ? { ...t, answer_text: answer, input_mode: mode } : t));
    } else {
      // «انتهيت» على سؤال مفتوح: يُحذف السؤال غير المُجاب.
      const { data: removed, error } = await db.from("turns").delete().eq("id", open.id).is("answer_text", null).select("id").maybeSingle();
      if (error) return fail(500, "server");
      if (!removed) return fail(409, "turn_already_changed");
      turns = turns.filter((t) => t.id !== open.id);
    }
  }
  const answered = turns.filter((t) => t.answer_text !== null);
  const answers = new Map(answered.map((turn) => [`t${turn.seq}`, turn.answer_text]));
  const fieldsBySource = new Map(answered.map((turn) => [`t${turn.seq}`, turn.field]));

  const { data: csRow } = await db.from("case_states").select("state").eq("appointment_id", appt.id).maybeSingle();
  let caseState: CaseState = { ...emptyCaseState(), ...((csRow?.state ?? {}) as Partial<CaseState>) };

  // 1) علامات الخطر بالقواعد (قبل أي ذكاء)
  const { data: rules, error: rulesError } = await db.from("red_flag_rules").select("id, label, patient_message, groups, tags_all, enabled").eq("clinic_id", appt.clinic_id);
  if (rulesError) return fail(500, "server");
  const redFlagRules = (rules ?? []) as RedFlagRule[];
  const ruleHits = evaluateRedFlags(redFlagRules, answered.map((t) => t.answer_text!), caseState.symptom_tags);
  // مصدر التنبيه: الإجابات التي طابقت القاعدة، وإلا آخر إجابة (هي التي أدت للتقييم).
  const lastSeq = answered.at(-1)?.seq;
  const seqsOf = (idx: number[]) => {
    const s = idx.map((i) => answered[i]?.seq).filter((x): x is number => typeof x === "number");
    return s.length ? s : lastSeq ? [lastSeq] : [];
  };
  if (ruleHits.length) return await emergency(appt.id, appt.clinic_id, ruleHits.map((h) => ({ rule_id: h.rule_id, detail: h.label, turn_seqs: seqsOf(h.answer_indexes) })), ruleHits[0].patient_message);

  // 2) أين نحن في المقابلة؟
  const { data: mandatory, error: mandatoryError } = await db.from("mandatory_questions").select("field, question_text, options, position").eq("clinic_id", appt.clinic_id).eq("enabled", true).order("position");
  if (mandatoryError) return fail(500, "server");
  const flow = turns.map((t) => ({ kind: t.kind, field: t.field, answer: t.answer_text }));
  const guard = Number(Deno.env.get("MAX_TURNS_GUARD") ?? "50");
  const guardHit = guard > 0 && answered.length >= guard;
  if (guardHit) logEvent("max_turns_guard", { appointment: appt.id, turns: answered.length });

  let next: { kind: string; field: string | null; text: string; options: string[]; model?: string } | null = null;
  let completeness: number | null = null;
  if (!finish && needsDangerDetails(flow.at(-1))) {
    next = { kind: "system", field: "danger_details", text: DANGER_DETAILS_QUESTION, options: [] };
  }

  if (!next && answered.length && aiPhaseActive(flow, finish) && !guardHit) {
    const latest = answered[answered.length - 1];
    const latestAnswer = { id: `t${latest.seq}`, text: latest.answer_text! };
    let courseConflict = false;
    const validIds = new Set(answers.keys());
    const previous = turns.map((t) => ({ question: t.question_text, field: t.field }));
    const patternClarification = clarifySecondPattern(answered.map((turn) => ({
      field: turn.field, answer: turn.answer_text, question: turn.question_text,
    })));
    // الحقول التي يسألها النظام (الإلزامية وأسئلته الثابتة) لا يستهدفها الذكاء.
    const mandatoryFields = [...(mandatory ?? []).map((m) => m.field), ...SYSTEM_FIELDS];
    const { data: clinic } = await db.from("clinics").select("ai_notes").eq("id", appt.clinic_id).single();
    const askedFields = turns.map((t) => t.field);
    const patternQuestions = patternDetails(flow);
    const prevPlan = mergePlan(caseState.plan, patternQuestions.map((question) => question.target_field), mandatoryFields);
    const covered = coveredInterviewFields(caseState, answers, fieldsBySource);
    const signals = {
      questionsAsked: turns.filter((t) => t.kind === "generated" || t.kind === "fallback").length,
      trailingDontKnow: trailingDontKnow(answered.map((t) => t.answer_text)),
      plan: prevPlan,
      remaining: remainingPlan(prevPlan, askedFields, covered),
      covered: [...covered],
    };

    const ai = await callJson({
      clinicId: appt.clinic_id,
      purpose: "interview_turn",
      schema: TurnResult,
      review: { problem: COURSE_EVIDENCE_CONFLICT, focus: COURSE_REVIEW_FOCUS },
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
        if (bad.length) return `unknown sources; valid ids: ${[...validIds].join(",")}`;
        if (hasCourseEvidenceConflict(r.case_state, latestAnswer) || (courseConflict && !hasReportedCourse(r.case_state, latestAnswer.id))) {
          if (evaluateRedFlags(redFlagRules, [], r.case_state.symptom_tags).length) return null;
          courseConflict = true;
          return COURSE_EVIDENCE_CONFLICT;
        }
        if (!r.stop && !r.next_question) return "stop=false requires next_question";
        if (r.next_question) {
          const problem = nextQuestionFeedback(r.next_question, previous, mandatoryFields);
          if (problem) return problem;
        }
        const plan = mergePlan(prevPlan, r.case_state.plan, mandatoryFields);
        const updated = coveredInterviewFields(r.case_state, answers, fieldsBySource);
        return checkPlan(r, plan, askedFields, new Set([...covered, ...updated]));
      },
    });

    if (ai) {
      if (ai.value.ai_red_flag) {
        const sourceSeqs = ai.value.ai_red_flag.sources.filter((id) => answers.has(id)).map((id) => Number(id.slice(1)));
        return await emergency(appt.id, appt.clinic_id, [{ rule_id: null, detail: ai.value.ai_red_flag.reason, turn_seqs: sourceSeqs.length ? [...new Set(sourceSeqs)] : seqsOf([]) }], null, "ai");
      }
      // قاعدة خطر من وسم جديد تسبق حفظ أي نتيجة للمقابلة.
      const tagHits = evaluateRedFlags(redFlagRules, [], ai.value.case_state.symptom_tags);
      if (tagHits.length) return await emergency(appt.id, appt.clinic_id, tagHits.map((h) => ({ rule_id: h.rule_id, detail: h.label, turn_seqs: seqsOf([]) })), tagHits[0].patient_message);
      // الخطة تُدمج في الخادم: لا يُحذف منها بند سابق. والنفي بلا دليل يُحذف (غياب الذكر ليس نفيًا).
      const enforced = enforceFindings({ ...ai.value.case_state, plan: mergePlan(prevPlan, ai.value.case_state.plan, mandatoryFields) }, answers, fieldsBySource);
      caseState = enforced.state;
      if (enforced.droppedDenials) logEvent("denial_without_evidence", { appointment: appt.id, count: enforced.droppedDenials });
      completeness = ai.value.completeness;
      let question = ai.value.stop ? null : ai.value.next_question;
      let questionModel: string | undefined = ai.model;
      const documented = new Set([...covered, ...coveredInterviewFields(caseState, answers, fieldsBySource)]);
      const pending = remainingPlan(caseState.plan, askedFields, documented);
      if (ai.value.stop && ai.value.stop_reason === "complete" && signals.trailingDontKnow < 2) {
        question = selectPatternDetail(patternQuestions, pending, previous);
        if (question) questionModel = undefined;
      }
      if (question && ["character", "severity"].includes(normalizeFieldKey(question.target_field))) {
        const recall = contextualRecallQuestion(flow.at(-1), pending, askedFields, documented);
        if (recall && validateNextQuestion(recall, previous, mandatoryFields).ok) {
          question = recall;
          questionModel = undefined;
          caseState.plan = mergePlan(caseState.plan, [recall.target_field], mandatoryFields);
        }
      }
      await db.from("case_states").upsert({ appointment_id: appt.id, state: caseState, completeness, updated_at: new Date().toISOString() });
      if (patternClarification && (!ai.value.stop || ai.value.stop_reason === "complete") &&
        !pending.some(isScreeningField) && !isScreeningField(question?.target_field ?? "")) {
        next = { kind: "system", ...patternClarification };
      } else if (question) {
        next = { kind: "generated", field: normalizeFieldKey(question.target_field), text: question.text, options: interviewQuestionOptions(question), model: questionModel };
      }
      logEvent("ai_turn", { appointment: appt.id, model: ai.model, stop: ai.value.stop, reason: ai.value.stop_reason, completeness, plan_items: caseState.plan.length, dont_know: signals.trailingDontKnow });
    } else {
      // 3) المسار الاحتياطي. لا يسبق السؤال الثابت فهم الوصف عند توفر النموذج.
      const patternFollowup = signals.trailingDontKnow < 2 ? selectPatternDetail(patternQuestions, signals.remaining, previous) : null;
      if (courseConflict && !askedFields.some((field) => normalizeFieldKey(field) === COURSE_CLARIFICATION_FIELD) &&
        validateQuestion(COURSE_CLARIFICATION_QUESTION, previous.map((turn) => turn.question)).ok) {
        next = { kind: "system", field: COURSE_CLARIFICATION_FIELD, text: COURSE_CLARIFICATION_QUESTION, options: [] };
      } else if (wantsWhyNow(flow, finish)) {
        next = { kind: "system", field: "why_now", text: WHY_NOW_QUESTION, options: WHY_NOW_OPTIONS };
      } else if (patternClarification && signals.trailingDontKnow < 2 && !signals.remaining.some(isScreeningField)) {
        next = { kind: "system", ...patternClarification };
      } else if (patternFollowup) {
        next = { kind: "fallback", field: patternFollowup.target_field, text: patternFollowup.text, options: patternFollowup.options };
      } else {
        const { data: fb } = await db.from("fallback_questions").select("field, question_text, options").eq("clinic_id", appt.clinic_id).order("position");
        const f = chooseFallbackQuestion(fb ?? [], prevPlan, askedFields, covered);
        if (f) next = { kind: "fallback", field: f.field, text: f.question_text, options: f.options as string[] };
      }
      logEvent("ai_unavailable", { appointment: appt.id, fallback: !!next });
    }
  }

  // 4) الختام بسؤال ثابت يتيح الإضافة من المريض. تبقى صياغة الملخص في لوحة الطبيب.
  if (!next && closingStep(flow, finish, false) === "concern") {
    next = { kind: "system", field: "concern", text: CONCERN_QUESTION, options: CONCERN_OPTIONS };
  }

  // 5) الأسئلة الإلزامية
  if (!next) {
    const asked = new Set(answered.map((turn) => normalizeFieldKey(turn.field)));
    const m = (mandatory ?? []).find((q) => !asked.has(normalizeFieldKey(q.field)));
    if (m) next = { kind: "mandatory", field: m.field, text: m.question_text, options: m.options as string[] };
  }

  // 6) الإكمال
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
