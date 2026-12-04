import type { ZodType, ZodTypeDef } from "npm:zod@3";
import { serviceClient } from "../db.ts";
import { logEvent } from "../http.ts";
import { type ChatMessage, groqChatJson, ProviderError, type SttResult, groqTranscribe } from "./groq.ts";
import { workersAiTranscribe } from "./workers-ai.ts";

export function textModels(): string[] {
  return (Deno.env.get("AI_TEXT_MODELS") ?? "openai/gpt-oss-120b,qwen/qwen3.8-27b")
    .split(",").map((s) => s.trim()).filter(Boolean);
}

async function logUsage(row: {
  clinic_id: string; purpose: string; provider: string; model: string;
  tokens_in?: number; tokens_out?: number; audio_seconds?: number; ok: boolean;
}) {
  // أرقام فقط، دون أي نص.
  await serviceClient().from("ai_usage").insert(row).then(() => {}, () => {});
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export interface JsonCallOptions<T> {
  clinicId: string;
  purpose: string;
  messages: ChatMessage[];
  /** النوع T هو ناتج المخطط بعد تطبيق القيم الافتراضية، لا مدخله. */
  schema: ZodType<T, ZodTypeDef, unknown>;
  /** فحص إضافي بعد المخطط؛ يرجع سبب الرفض أو null. */
  check?: (value: T) => string | null;
  /** يطلب قراءة مستقلة من النموذج التالي عند رمز رفض محدد. */
  review?: { problem: string; focus: string };
  temperature?: number;
}

/**
 * يجرب سلسلة النماذج بالترتيب. لكل نموذج: محاولة، وعند 429 انتظار قصير وإعادة،
 * وعند رفض المخطط/الفحص محاولة ثانية مع سبب الرفض، إلا إذا طُلِبت قراءة مستقلة.
 * يرجع null إن فشل الكل.
 */
export async function callJson<T>(opts: JsonCallOptions<T>): Promise<{ value: T; model: string } | null> {
  let reviewFocus: ChatMessage | null = null;
  for (const model of new Set(textModels())) {
    const base = reviewFocus ? [...opts.messages, reviewFocus] : opts.messages;
    let messages = base;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const r = await groqChatJson(model, messages, { temperature: opts.temperature });
        await logUsage({ clinic_id: opts.clinicId, purpose: opts.purpose, provider: "groq", model, tokens_in: r.tokens_in, tokens_out: r.tokens_out, ok: true });
        let parsed: unknown;
        try { parsed = JSON.parse(r.text); } catch { parsed = null; }
        const result = opts.schema.safeParse(parsed);
        // سبب الرفض: مسارات الحقول ورموز الخطأ فقط، دون أي نص من المريض أو من رد النموذج.
        const problem = parsed === null
          ? "invalid_json"
          : !result.success
          ? `invalid_json_schema: ${result.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"} ${i.code}`).join("; ")}`
          : opts.check?.(result.data) ?? null;
        if (result.success && !problem) return { value: result.data, model };
        logEvent("ai_rejected", { purpose: opts.purpose, model, attempt, problem: problem!.slice(0, 300) });
        if (opts.review && problem === opts.review.problem) {
          reviewFocus = { role: "user", content: opts.review.focus };
          break;
        }
        messages = [...base, { role: "assistant", content: r.text },
          { role: "user", content: `Your previous output was rejected: ${problem}. Return corrected JSON only.` }];
      } catch (e) {
        const status = e instanceof ProviderError ? e.status : -1;
        await logUsage({ clinic_id: opts.clinicId, purpose: opts.purpose, provider: "groq", model, ok: false });
        if (status === 429 && attempt === 0) { await sleep(1500); continue; }
        break; // انتقل للنموذج التالي
      }
    }
  }
  return null;
}

export async function transcribe(clinicId: string, audio: Blob, filename: string, hint?: string): Promise<SttResult | null> {
  const model = Deno.env.get("AI_STT_MODEL") ?? "whisper-large-v3";
  try {
    const r = await groqTranscribe(audio, filename, model, hint);
    await logUsage({ clinic_id: clinicId, purpose: "stt", provider: "groq", model, audio_seconds: r.duration, ok: true });
    return r;
  } catch {
    await logUsage({ clinic_id: clinicId, purpose: "stt", provider: "groq", model, ok: false });
  }
  try {
    const r = await workersAiTranscribe(audio);
    await logUsage({ clinic_id: clinicId, purpose: "stt", provider: "workers-ai", model: r.model, audio_seconds: r.duration, ok: true });
    return r;
  } catch {
    await logUsage({ clinic_id: clinicId, purpose: "stt", provider: "workers-ai", model: "workers-ai", ok: false });
  }
  return null;
}
