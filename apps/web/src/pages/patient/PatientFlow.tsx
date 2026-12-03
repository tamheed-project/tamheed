import { ArrowLeft, CircleCheck, Keyboard, Mic, Phone, RotateCcw, Sparkles, Square, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { useParams } from "react-router";
import { LogoMark } from "../../components/Logo";
import { Button, ErrorText } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { ApiError, patientApi } from "../../lib/api";
import { canRecord, startRecording, type Recording } from "../../lib/recorder";
import type { PublicQuestion, SessionResponse, TranscriptSegment } from "../../lib/types";

const t = ar.patient;
type Stage =
  | { kind: "loading" }
  | { kind: "welcome"; clinic: string }
  | { kind: "question"; q: PublicQuestion; completeness: number; suggestFinish: boolean }
  | { kind: "emergency"; message: string; phone: string }
  | { kind: "done" }
  | { kind: "error"; message: string };

const draftKey = (token: string, seq: number) => `tamheed:draft:${token.slice(0, 8)}:${seq}`;

export function PatientFlow() {
  const { token = "" } = useParams();
  const [stage, setStage] = useState<Stage>({ kind: "loading" });
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    patientApi.open(token)
      .then(async (r) => {
        if (r.verified) {
          const session = await patientApi.verify(token, 0);
          apply(session.status === "in_progress" && !session.question ? await patientApi.answer(token, "", "text") : session);
        }
        else setStage({ kind: "welcome", clinic: r.clinic_name });
      })
      .catch((e: ApiError) => setStage({ kind: "error", message: e.message }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  function apply(r: SessionResponse) {
    if (r.status === "emergency") setStage({ kind: "emergency", message: r.message ?? ar.patient.emergencyTitle, phone: r.emergency_phone ?? "191" });
    else if (r.status === "completed") setStage({ kind: "done" });
    else if (!r.question) setStage({ kind: "error", message: t.resumeError });
    else setStage((s) => ({ kind: "question", q: r.question!, completeness: r.completeness ?? (s.kind === "question" ? s.completeness : 5), suggestFinish: r.suggest_finish === true }));
  }

  async function run(fn: () => Promise<SessionResponse>) {
    setBusy(true);
    setError(undefined);
    try {
      apply(await fn());
    } catch (e) {
      setError(e instanceof ApiError ? e.message : navigator.onLine ? "حدث خطأ. حاول مرة أخرى." : t.offline);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col bg-ground text-lg">
      {stage.kind === "loading" && <Centered><LogoMark size={64} className="animate-pulse" /></Centered>}
      {stage.kind === "error" && <Centered><p className="text-center text-muted">{stage.message}</p></Centered>}
      {stage.kind === "welcome" && <Welcome clinic={stage.clinic} busy={busy} error={error} onStart={(y) => run(() => patientApi.verify(token, y))} />}
      {stage.kind === "question" && (
        <QuestionScreen
          key={stage.q.seq}
          token={token}
          q={stage.q}
          completeness={stage.completeness}
          suggestFinish={stage.suggestFinish}
          busy={busy}
          error={error}
          onAnswer={(text, mode) => run(() => patientApi.answer(token, text, mode))}
          onFinish={(text) => run(() => patientApi.finish(token, text))}
        />
      )}
      {stage.kind === "emergency" && <Emergency message={stage.message} phone={stage.phone} />}
      {stage.kind === "done" && <Done />}
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="flex flex-1 items-center justify-center p-6">{children}</div>;
}

function Welcome({ clinic, busy, error, onStart }: { clinic: string; busy: boolean; error?: string; onStart: (year: number) => void }) {
  const [year, setYear] = useState("");
  const valid = /^(19|20)\d{2}$/.test(year);
  return (
    <>
      <header className="rounded-b-3xl bg-deep px-6 pb-10 pt-12 text-white">
        <LogoMark size={56} />
        <p className="mt-6 text-base text-white/70">{clinic}</p>
        <h1 className="mt-1 text-3xl font-bold">{t.welcomeTitle}</h1>
        <p className="mt-3 leading-relaxed text-white/85">{t.welcomeBody}</p>
      </header>
      <form
        className="flex flex-1 flex-col gap-4 p-6"
        onSubmit={(e) => { e.preventDefault(); if (valid) onStart(Number(year)); }}
      >
        <label className="block">
          <span className="mb-2 block text-base text-muted">{t.birthYear}</span>
          <input
            inputMode="numeric" autoComplete="bday-year" maxLength={4} value={year} dir="ltr"
            onChange={(e) => setYear(e.target.value.replace(/\D/g, ""))}
            className="min-h-14 w-full rounded-2xl border border-line bg-white px-4 text-center text-2xl tracking-widest outline-none focus:border-primary"
          />
        </label>
        <ErrorText>{error}</ErrorText>
        <div className="mt-auto space-y-3">
          <Button type="submit" disabled={!valid || busy} className="w-full text-lg">
            {t.start} <ArrowLeft size={20} strokeWidth={1.8} />
          </Button>
          <p className="text-center text-sm leading-relaxed text-muted">
            {t.privacyLine} <a href={import.meta.env.VITE_PRIVACY_URL ?? "/privacy"} className="text-primary underline">{t.privacy}</a>
          </p>
        </div>
      </form>
    </>
  );
}

function QuestionScreen(props: {
  token: string; q: PublicQuestion; completeness: number; suggestFinish: boolean; busy: boolean; error?: string;
  onAnswer: (text: string, mode: "choice" | "text" | "voice") => void;
  onFinish: (text?: string) => void;
}) {
  const { token, q, completeness, suggestFinish, busy, error, onAnswer, onFinish } = props;
  const [text, setText] = useState(() => localStorage.getItem(draftKey(token, q.seq)) ?? "");
  const [mode, setMode] = useState<"text" | "voice">("text");
  const [recording, setRecording] = useState<Recording | null>(null);
  const [transcribing, setTranscribing] = useState(false);
  const [segments, setSegments] = useState<TranscriptSegment[] | null>(null);
  const [voiceError, setVoiceError] = useState<string>();
  const isFree = q.kind === "free_description";
  // الملخص للتأكيد: السطر الأول عنوان، والباقي «فهمنا منك» سطرًا سطرًا.
  const isRecap = q.kind === "recap";
  const [recapHeader, ...recapLines] = isRecap ? q.text.split("\n") : [q.text];

  useEffect(() => {
    try { localStorage.setItem(draftKey(token, q.seq), text); } catch { /* التخزين قد يكون معطلًا */ }
  }, [text, token, q.seq]);

  async function toggleRecord() {
    setVoiceError(undefined);
    if (recording) {
      const blob = await recording.stop();
      setRecording(null);
      await sendAudio(blob);
      return;
    }
    try {
      setRecording(await startRecording((blob) => { setRecording(null); void sendAudio(blob); }));
    } catch {
      setVoiceError(t.voiceFailed);
    }
  }

  async function sendAudio(blob: Blob) {
    setTranscribing(true);
    try {
      const r = await patientApi.transcribe(token, blob);
      setSegments(r.segments);
      setText((prev) => (prev ? `${prev} ${r.text}` : r.text));
      setMode("voice");
    } catch (e) {
      setVoiceError(e instanceof ApiError ? e.message : t.voiceFailed);
    } finally {
      setTranscribing(false);
    }
  }

  const submit = (value: string, m: "choice" | "text" | "voice") => {
    if (!value.trim()) return;
    try { localStorage.removeItem(draftKey(token, q.seq)); } catch { /* */ }
    onAnswer(value.trim(), m);
  };

  return (
    <div className="flex flex-1 flex-col p-5">
      <div className="flex items-center gap-3">
        <LogoMark size={32} />
        <div className="h-2 flex-1 overflow-hidden rounded-full bg-line" aria-label={t.progress}>
          <div className="h-full rounded-full bg-primary transition-all" style={{ width: `${Math.max(5, completeness)}%` }} />
        </div>
      </div>

      <div className="mt-8">
        {q.ai && (
          <span className="mb-3 inline-flex items-center gap-1 rounded-full bg-ai/10 px-3 py-1 text-sm text-ai">
            <Sparkles size={14} strokeWidth={1.8} /> {t.aiQuestion}
          </span>
        )}
        <h1 className="text-2xl font-semibold leading-snug text-ink">{isRecap ? recapHeader : q.text}</h1>
        {isRecap && (
          <ul className="mt-4 space-y-2 rounded-2xl bg-white p-4 leading-relaxed text-ink">
            {recapLines.map((l, i) => <li key={i} className="flex gap-2"><CircleCheck size={20} strokeWidth={1.8} className="mt-1 shrink-0 text-primary" />{l}</li>)}
          </ul>
        )}
        {isFree && <p className="mt-2 text-base text-muted">{t.describeHint}</p>}
        {isRecap && <p className="mt-3 text-base text-muted">{t.recapHint}</p>}
      </div>

      {q.options.length > 0 && (
        <div className="mt-6 grid gap-3">
          {q.options.map((o) => (
            <button
              key={o} disabled={busy} onClick={() => submit(o, "choice")}
              className="min-h-14 rounded-2xl border border-line bg-white px-4 text-start font-medium hover:border-primary hover:bg-mint disabled:opacity-50"
            >
              {o}
            </button>
          ))}
        </div>
      )}

      <div className="mt-6">
        {segments && segments.some((s) => s.uncertain) && (
          <div className="mb-3 rounded-2xl bg-white p-3 text-base leading-loose">
            <p className="mb-1 text-sm text-muted">{t.confirmTranscript} · {t.uncertain}</p>
            {segments.map((s, i) => (
              <span key={i} className={s.uncertain ? "rounded bg-warning/15 px-1 text-warning" : ""}>{s.text} </span>
            ))}
          </div>
        )}
        <textarea
          value={text} onChange={(e) => setText(e.target.value)} rows={isFree ? 5 : 3}
          placeholder={t.typeHere}
          className="w-full rounded-2xl border border-line bg-white p-4 outline-none focus:border-primary"
        />
        <div className="mt-3 flex items-center gap-3">
          {canRecord() && (
            <Button
              type="button" variant={recording ? "danger" : "secondary"} onClick={toggleRecord} disabled={transcribing || busy}
              aria-label={recording ? t.stop : t.record}
            >
              {recording ? <Square size={20} strokeWidth={1.8} /> : segments ? <RotateCcw size={20} strokeWidth={1.8} /> : <Mic size={20} strokeWidth={1.8} />}
              {recording ? t.stop : segments ? t.rerecord : t.record}
            </Button>
          )}
          {transcribing && <span className="text-base text-muted">{t.thinking}</span>}
          {!canRecord() && <Keyboard size={20} strokeWidth={1.8} className="text-muted" />}
        </div>
        <ErrorText>{voiceError ?? error}</ErrorText>
      </div>

      {suggestFinish && !isFree && (
        <p className="mt-6 rounded-2xl bg-mint p-4 text-base leading-relaxed text-ink" role="note">{t.finishHint}</p>
      )}

      <div className="mt-auto flex gap-3 pt-6">
        <Button className="flex-1 text-lg" disabled={!text.trim() || busy || !!recording} onClick={() => submit(text, mode)}>
          {busy ? t.thinking : t.next} <ArrowLeft size={20} strokeWidth={1.8} />
        </Button>
        {!isFree && (
          <Button variant={suggestFinish ? "secondary" : "ghost"} disabled={busy} onClick={() => onFinish(text.trim() || undefined)}>{t.finish}</Button>
        )}
      </div>
    </div>
  );
}

function Emergency({ message, phone }: { message: string; phone: string }) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center gap-6 bg-danger p-8 text-center text-white">
      <TriangleAlert size={64} strokeWidth={1.8} />
      <h1 className="text-3xl font-bold">{t.emergencyTitle}</h1>
      <p className="text-xl leading-relaxed">{message}</p>
      <a href={`tel:${phone}`} className="inline-flex min-h-14 items-center gap-2 rounded-2xl bg-white px-8 text-xl font-bold text-danger">
        <Phone size={24} strokeWidth={1.8} /> {t.call} {phone}
      </a>
    </div>
  );
}

function Done() {
  const once = useRef(false);
  useEffect(() => {
    if (once.current) return;
    once.current = true;
    try { Object.keys(localStorage).filter((k) => k.startsWith("tamheed:draft:")).forEach((k) => localStorage.removeItem(k)); } catch { /* */ }
  }, []);
  return (
    <Centered>
      <div className="text-center">
        <CircleCheck size={72} strokeWidth={1.8} className="mx-auto text-success" />
        <h1 className="mt-4 text-3xl font-bold">{t.doneTitle}</h1>
        <p className="mt-3 text-muted">{t.doneBody}</p>
      </div>
    </Centered>
  );
}
