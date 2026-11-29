const BASE = "https://api.groq.com/openai/v1";

export class ProviderError extends Error {
  constructor(public status: number, public provider: string, message: string) {
    super(message);
  }
}

export interface ChatMessage { role: "system" | "user" | "assistant"; content: string }
export interface ChatResult { text: string; model: string; tokens_in?: number; tokens_out?: number }

export async function groqChatJson(model: string, messages: ChatMessage[], opts: { temperature?: number; maxTokens?: number } = {}): Promise<ChatResult> {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new ProviderError(0, "groq", "GROQ_API_KEY missing");
  const res = await fetch(`${BASE}/chat/completions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      messages,
      temperature: opts.temperature ?? 0.2,
      max_completion_tokens: opts.maxTokens ?? 2000,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new ProviderError(res.status, "groq", `chat ${res.status}`);
  const data = await res.json();
  return {
    text: data.choices?.[0]?.message?.content ?? "",
    model,
    tokens_in: data.usage?.prompt_tokens,
    tokens_out: data.usage?.completion_tokens,
  };
}

export interface SttSegment { text: string; avg_logprob?: number; no_speech_prob?: number; start?: number; end?: number }
export interface SttResult { text: string; segments: SttSegment[]; duration?: number; model: string; provider: string }

export async function groqTranscribe(audio: Blob, filename: string, model: string, prompt?: string): Promise<SttResult> {
  const key = Deno.env.get("GROQ_API_KEY");
  if (!key) throw new ProviderError(0, "groq", "GROQ_API_KEY missing");
  const form = new FormData();
  form.append("file", audio, filename);
  form.append("model", model);
  form.append("language", "ar");
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  if (prompt) form.append("prompt", prompt);
  const res = await fetch(`${BASE}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${key}` },
    body: form,
    signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new ProviderError(res.status, "groq", `stt ${res.status}`);
  const data = await res.json();
  return { text: data.text ?? "", segments: data.segments ?? [], duration: data.duration, model, provider: "groq" };
}
