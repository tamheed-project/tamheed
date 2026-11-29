import { anonKey, functionsUrl } from "./supabase";
import type { SessionResponse, TranscriptSegment } from "./types";

export class ApiError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

async function call<T>(fn: string, body: BodyInit, json = true): Promise<T> {
  const res = await fetch(`${functionsUrl}/${fn}`, {
    method: "POST",
    headers: { apikey: anonKey, ...(json ? { "Content-Type": "application/json" } : {}) },
    body,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, data.error ?? "network", data.message ?? "حدث خطأ. حاول مرة أخرى.");
  return data as T;
}

export const patientApi = {
  open: (token: string) => call<{ clinic_name: string; status: string; verified: boolean }>("patient-session", JSON.stringify({ token, action: "open" })),
  verify: (token: string, birthYear: number) => call<SessionResponse>("patient-session", JSON.stringify({ token, action: "verify", birth_year: birthYear })),
  answer: (token: string, answer: string, inputMode: "choice" | "text" | "voice") =>
    call<SessionResponse>("interview-turn", JSON.stringify({ token, answer, input_mode: inputMode })),
  finish: (token: string, answer?: string) => call<SessionResponse>("interview-turn", JSON.stringify({ token, answer: answer ?? "", finish: true })),
  transcribe: (token: string, audio: Blob) => {
    const form = new FormData();
    form.append("token", token);
    form.append("audio", audio, audio.type.includes("mp4") ? "audio.mp4" : "audio.webm");
    return call<{ text: string; segments: TranscriptSegment[] }>("transcribe", form, false);
  },
};
