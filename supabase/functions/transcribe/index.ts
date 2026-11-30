// تفريغ الصوت: Groq Whisper ثم Workers AI. الصوت لا يُخزَّن.
import { transcribe } from "../_shared/ai/router.ts";
import { fail, json, logEvent, preflight, serve } from "../_shared/http.ts";
import { loadAppointment } from "../_shared/patient.ts";

const MAX_BYTES = 10 * 1024 * 1024; // دقيقتان تقريبًا أقل بكثير من هذا
const HINT = "مريض يمني يصف أعراضه للطبيب باللهجة اليمنية.";

serve(async (req) => {
  const pre = preflight(req);
  if (pre) return pre;
  if (req.method !== "POST") return fail(405, "method");

  let form: FormData;
  try { form = await req.formData(); } catch { return fail(400, "bad_request"); }
  const loaded = await loadAppointment(form.get("token"), true);
  if (!loaded.ok) return fail(loaded.code === "bad_token" ? 404 : 410, loaded.code);

  const audio = form.get("audio");
  if (!(audio instanceof File) || audio.size === 0) return fail(400, "no_audio");
  if (audio.size > MAX_BYTES) return fail(413, "too_large", "التسجيل طويل جدًا. سجّل رسالة أقصر.");

  const r = await transcribe(loaded.appt.clinic_id, audio, audio.name || "audio.webm", HINT);
  if (!r) return fail(503, "stt_unavailable", "تعذّر فهم التسجيل الآن. اكتب إجابتك من فضلك.");

  const segments = r.segments.map((s) => ({
    text: s.text.trim(),
    uncertain: (s.avg_logprob ?? 0) < -1 || (s.no_speech_prob ?? 0) > 0.5,
  })).filter((s) => s.text);
  logEvent("stt", { appointment: loaded.appt.id, provider: r.provider, seconds: r.duration ?? null, uncertain: segments.filter((s) => s.uncertain).length });
  return json({ text: r.text.trim(), segments: segments.length ? segments : [{ text: r.text.trim(), uncertain: false }] });
});
