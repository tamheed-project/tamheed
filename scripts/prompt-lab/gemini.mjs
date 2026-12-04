import { z } from "npm:zod@3";

const GeminiResponse = z.object({
  candidates: z.array(z.object({
    finishReason: z.string().optional(),
    content: z.object({
      parts: z.array(z.object({ text: z.string().optional(), thought: z.boolean().optional() })).optional(),
    }).optional(),
  })).optional(),
  usageMetadata: z.object({ totalTokenCount: z.number().int().nonnegative().optional() }).optional(),
});

// This adapter belongs to the synthetic prompt lab, outside the deployed functions.
export function requestGemini(key, model, messages, json, send = fetch) {
  const system = messages.filter(({ role }) => role === "system").map(({ content }) => ({ text: content }));
  const contents = messages.filter(({ role }) => role !== "system").map(({ role, content }) => ({
    role: role === "assistant" ? "model" : "user",
    parts: [{ text: content }],
  }));
  return send(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`, {
    method: "POST",
    headers: { "x-goog-api-key": key, "Content-Type": "application/json" },
    body: JSON.stringify({
      ...(system.length ? { systemInstruction: { parts: system } } : {}),
      contents,
      generationConfig: {
        temperature: 0.2,
        maxOutputTokens: 4096,
        ...(json ? { responseMimeType: "application/json" } : {}),
      },
    }),
    signal: AbortSignal.timeout(45_000),
  });
}

export async function readGeminiResponse(response) {
  const data = GeminiResponse.parse(await response.json());
  const candidate = data.candidates?.[0];
  const parts = candidate?.finishReason && candidate.finishReason !== "STOP" ? [] : candidate?.content?.parts ?? [];
  return {
    text: parts.filter(({ thought }) => !thought).map(({ text }) => text ?? "").join(""),
    tokens: data.usageMetadata?.totalTokenCount ?? 0,
  };
}
