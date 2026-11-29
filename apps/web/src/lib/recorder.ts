/** تسجيل صوت قصير في المتصفح. webm/opus في أندرويد وكروم، mp4 في Safari. */
export const MAX_RECORD_MS = 120_000;

function pickMime(): string {
  const candidates = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/aac"];
  return candidates.find((m) => typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported(m)) ?? "";
}

export function canRecord(): boolean {
  return typeof window !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
}

export interface Recording {
  stop: () => Promise<Blob>;
  cancel: () => void;
}

export async function startRecording(onAutoStop?: (blob: Blob) => void): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } });
  const mime = pickMime();
  const rec = new MediaRecorder(stream, mime ? { mimeType: mime, audioBitsPerSecond: 32_000 } : undefined);
  const chunks: BlobPart[] = [];
  rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);

  let resolveStop: (b: Blob) => void = () => {};
  const stopped = new Promise<Blob>((r) => (resolveStop = r));
  rec.onstop = () => {
    stream.getTracks().forEach((t) => t.stop());
    resolveStop(new Blob(chunks, { type: rec.mimeType || "audio/webm" }));
  };
  rec.start(1000);

  const timer = setTimeout(async () => {
    if (rec.state === "recording") {
      rec.stop();
      onAutoStop?.(await stopped);
    }
  }, MAX_RECORD_MS);

  return {
    stop: async () => {
      clearTimeout(timer);
      if (rec.state === "recording") rec.stop();
      return stopped;
    },
    cancel: () => {
      clearTimeout(timer);
      if (rec.state === "recording") rec.stop();
    },
  };
}
