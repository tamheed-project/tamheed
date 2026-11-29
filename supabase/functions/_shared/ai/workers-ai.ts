import { ProviderError, type SttResult } from "./groq.ts";

/** احتياطي التفريغ: Cloudflare Workers AI عبر REST. */
export async function workersAiTranscribe(audio: Blob): Promise<SttResult> {
  const account = Deno.env.get("CF_ACCOUNT_ID");
  const token = Deno.env.get("CF_API_TOKEN");
  const model = Deno.env.get("CF_STT_MODEL") ?? "@cf/openai/whisper-large-v3-turbo";
  if (!account || !token) throw new ProviderError(0, "workers-ai", "CF credentials missing");

  const bytes = new Uint8Array(await audio.arrayBuffer());
  let binary = "";
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));

  const res = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${model}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify({ audio: btoa(binary), language: "ar", task: "transcribe" }),
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new ProviderError(res.status, "workers-ai", `stt ${res.status}`);
  const data = await res.json();
  const r = data.result ?? {};
  return {
    text: r.text ?? "",
    segments: (r.segments ?? []).map((s: { text: string; avg_logprob?: number; no_speech_prob?: number }) => ({
      text: s.text, avg_logprob: s.avg_logprob, no_speech_prob: s.no_speech_prob,
    })),
    duration: r.transcription_info?.duration,
    model,
    provider: "workers-ai",
  };
}
