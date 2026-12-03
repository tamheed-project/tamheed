import { ArrowRight, PenLine, Printer, Quote, RefreshCw, RotateCcw, Save, ShieldCheck, Sparkles, Star, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, Card, ErrorText } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
import { logAudit } from "../../lib/audit";
import { cleanEditedSummary } from "../../lib/summaryEdit";
import type { Appointment, Summary, SummaryLine, Turn } from "../../lib/types";
import type { ClinicContext } from "./ClinicLayout";

interface SummaryRow { content: Summary; edited_content: Summary | null; status: "draft" | "approved"; model: string | null; doctor_rating: number | null }

export function SummaryPage() {
  const { id = "" } = useParams();
  const { staff } = useOutletContext<ClinicContext>();
  const [appt, setAppt] = useState<Appointment>();
  const [turns, setTurns] = useState<Turn[]>([]);
  const [summary, setSummary] = useState<SummaryRow | null>();
  const [flags, setFlags] = useState<{ detail: string | null; source: string }[]>([]);
  const [highlight, setHighlight] = useState<string[]>([]);
  const [draft, setDraft] = useState<Summary | null>(null);
  const [editError, setEditError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    const [a, t, s, f] = await Promise.all([
      supabase.from("appointments").select("id, patient_name, patient_phone, birth_year, sex, scheduled_at, status").eq("id", id).single(),
      supabase.from("turns").select("seq, kind, question_text, answer_text, input_mode").eq("appointment_id", id).order("seq"),
      supabase.from("summaries").select("content, edited_content, status, model, doctor_rating").eq("appointment_id", id).maybeSingle(),
      supabase.from("red_flag_events").select("detail, source").eq("appointment_id", id),
    ]);
    setAppt(a.data as Appointment);
    setTurns((t.data ?? []) as Turn[]);
    setSummary((s.data as SummaryRow) ?? null);
    setFlags(f.data ?? []);
  }, [id]);

  useEffect(() => {
    void load();
    void logAudit(staff.clinic_id, staff.user_id, "view_summary", id);
  }, [load, id, staff]);

  async function approve() {
    await supabase.from("summaries").update({ status: "approved", approved_by: staff.user_id, approved_at: new Date().toISOString() }).eq("appointment_id", id);
    void load();
  }
  async function rate(n: number) {
    await supabase.from("summaries").update({ doctor_rating: n }).eq("appointment_id", id);
    void load();
  }
  function startEdit() {
    const current = summary?.edited_content ?? summary?.content;
    if (!current) return;
    setEditError(undefined);
    setDraft(structuredClone(current));
  }
  async function saveEdit() {
    if (!draft || !summary) return;
    const valid = new Set(turns.filter((t) => t.answer_text).map((t) => `t${t.seq}`));
    const r = cleanEditedSummary(draft, summary.content, valid);
    if (!r.ok) { setEditError(r.reason === "empty_complaint" ? ar.clinic.editEmptyComplaint : ar.clinic.editBadSources); return; }
    setSaving(true);
    const { error } = await supabase.from("summaries").update({ edited_content: r.summary, updated_at: new Date().toISOString() }).eq("appointment_id", id);
    setSaving(false);
    if (error) { setEditError(ar.clinic.editFailed); return; }
    void logAudit(staff.clinic_id, staff.user_id, "edit_summary", id);
    setDraft(null);
    void load();
  }
  async function restoreOriginal() {
    if (!window.confirm(ar.clinic.restoreConfirm)) return;
    await supabase.from("summaries").update({ edited_content: null, updated_at: new Date().toISOString() }).eq("appointment_id", id);
    void logAudit(staff.clinic_id, staff.user_id, "restore_summary", id);
    void load();
  }
  async function regenerate() {
    await supabase.functions.invoke("summarize", { body: { appointment_id: id } });
    void load();
  }

  if (!appt) return null;
  const content = summary?.edited_content ?? summary?.content;

  return (
    <div className="mx-auto max-w-6xl">
      <Link to="/clinic" className="no-print inline-flex items-center gap-1 text-muted"><ArrowRight size={18} strokeWidth={1.8} /> {ar.clinic.today}</Link>
      <div className="mt-3 flex flex-wrap items-center gap-3">
        <h1 className="text-2xl font-bold text-deep">{appt.patient_name}</h1>
        <span className="text-muted">{new Date().getFullYear() - appt.birth_year} سنة</span>
        <StatusBadge status={appt.status} />
      </div>

      {flags.length > 0 && (
        <div className="mt-4 flex items-start gap-2 rounded-xl bg-danger/10 p-4 text-danger">
          <TriangleAlert size={22} strokeWidth={1.8} className="shrink-0" />
          <div>{flags.map((f, i) => <p key={i}>{f.detail} {f.source === "ai" && <span className="text-sm">(من الذكاء)</span>}</p>)}</div>
        </div>
      )}

      <div className="mt-6 grid gap-6 lg:grid-cols-[3fr_2fr]">
        <Card>
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-semibold">{ar.clinic.summary}</h2>
            {summary?.status === "approved"
              ? <span className="inline-flex items-center gap-1 text-success"><ShieldCheck size={18} strokeWidth={1.8} /> {ar.clinic.approved}</span>
              : summary?.edited_content
                ? <span className="inline-flex items-center gap-1 text-sm text-primary"><PenLine size={16} strokeWidth={1.8} /> {ar.clinic.edited}</span>
                : <span className="inline-flex items-center gap-1 text-sm text-ai"><Sparkles size={16} strokeWidth={1.8} /> {ar.clinic.aiDraft}</span>}
          </div>
          {!content && <p className="mt-4 text-muted">{summary === null ? "لم يُولَّد الملخص بعد." : "…"}</p>}
          {content && !draft && <SummaryView s={content} onSource={setHighlight} />}
          {draft && (
            <>
              <p className="no-print mt-3 text-sm text-muted">{ar.clinic.editHint}</p>
              <SummaryEditor s={draft} onChange={setDraft} onSource={setHighlight} />
              <ErrorText>{editError}</ErrorText>
              <div className="no-print mt-6 flex flex-wrap gap-2">
                <Button onClick={saveEdit} disabled={saving}><Save size={18} strokeWidth={1.8} /> {ar.clinic.saveEdit}</Button>
                <Button variant="ghost" onClick={() => setDraft(null)}><X size={18} strokeWidth={1.8} /> {ar.clinic.cancel}</Button>
              </div>
            </>
          )}
          {!draft && <div className="no-print mt-6 flex flex-wrap gap-2">
            {summary?.status !== "approved" && <Button onClick={approve}><ShieldCheck size={18} strokeWidth={1.8} /> {ar.clinic.approve}</Button>}
            <Button variant="secondary" onClick={() => window.print()}><Printer size={18} strokeWidth={1.8} /> {ar.clinic.print}</Button>
            {summary?.status !== "approved" && <Button variant="ghost" onClick={regenerate}><RefreshCw size={18} strokeWidth={1.8} /> {ar.clinic.regenerate}</Button>}
            {summary?.status !== "approved" && content && <Button variant="ghost" onClick={startEdit}><PenLine size={18} strokeWidth={1.8} /> {ar.clinic.edit}</Button>}
            {summary?.status !== "approved" && summary?.edited_content && <Button variant="ghost" onClick={restoreOriginal}><RotateCcw size={18} strokeWidth={1.8} /> {ar.clinic.restoreOriginal}</Button>}
          </div>}
          {summary && !draft && (
            <div className="no-print mt-4 flex items-center gap-1 text-sm text-muted">
              {ar.clinic.rating}:
              {[1, 2, 3, 4, 5].map((n) => (
                <button key={n} onClick={() => rate(n)} aria-label={`${n}`}>
                  <Star size={20} strokeWidth={1.8} className={n <= (summary.doctor_rating ?? 0) ? "fill-coral text-coral" : "text-line"} />
                </button>
              ))}
            </div>
          )}
        </Card>

        <Card className="no-print">
          <h2 className="flex items-center gap-2 text-lg font-semibold"><Quote size={18} strokeWidth={1.8} /> {ar.clinic.conversation}</h2>
          <ol className="mt-4 space-y-4">
            {turns.map((t) => (
              <li key={t.seq} id={`t${t.seq}`} className={`rounded-xl p-3 transition ${highlight.includes(`t${t.seq}`) ? "bg-mint ring-2 ring-primary" : ""}`}>
                <p className="text-sm text-muted">t{t.seq} · {t.question_text}</p>
                <p className="mt-1">{t.answer_text ?? "—"}</p>
              </li>
            ))}
          </ol>
        </Card>
      </div>
    </div>
  );
}

function SummaryView({ s, onSource }: { s: Summary; onSource: (ids: string[]) => void }) {
  const L = ar.summary;
  const Line = ({ l }: { l: SummaryLine }) => (
    <li className="leading-relaxed">
      {l.text}{" "}
      {l.status === "denied" && <Tag className="bg-line text-muted">{L.status_denied}</Tag>}
      {l.status === "unknown" && <Tag className="bg-line text-muted">{L.status_unknown}</Tag>}
      {l.origin === "system" && <Tag className="bg-ai/10 text-ai">{L.origin_system}</Tag>}
      {l.sources.map((src) => (
        <button key={src} className="no-print mx-0.5 rounded bg-mint px-1.5 text-xs text-primary" onClick={() => {
          onSource(l.sources);
          document.getElementById(src)?.scrollIntoView({ behavior: "smooth", block: "center" });
        }}>{src}</button>
      ))}
    </li>
  );
  const Section = ({ title, lines, tone }: { title: string; lines: (SummaryLine | null)[]; tone?: string }) => {
    const items = lines.filter((x): x is SummaryLine => !!x);
    if (!items.length) return null;
    return (
      <section className="mt-4">
        <h3 className={`text-sm font-semibold ${tone ?? "text-muted"}`}>{title}</h3>
        <ul className="mt-1 list-disc space-y-1 ps-5">{items.map((l, i) => <Line key={i} l={l} />)}</ul>
      </section>
    );
  };
  return (
    <div>
      <Section title={L.chief_complaint} lines={[s.chief_complaint]} />
      <Section title={L.red_flags} lines={s.red_flags} tone="text-danger" />
      <Section title={L.history} lines={s.history} />
      <Section title={L.medications} lines={[s.medications]} />
      <Section title={L.allergies} lines={[s.allergies]} />
      <Section title={L.chronic_conditions} lines={[s.chronic_conditions]} />
      <Section title={L.unclear} lines={s.unclear} tone="text-warning" />
      <Section title={L.patient_concern} lines={[s.patient_concern]} />
      {!!s.not_covered?.length && (
        <section className="mt-4">
          <h3 className="text-sm font-semibold text-muted">{L.not_covered}</h3>
          <p className="text-xs text-muted">{L.notCoveredHint}</p>
          <ul className="mt-1 list-disc space-y-1 ps-5 text-muted">{s.not_covered.map((x) => <li key={x}>{x}</li>)}</ul>
        </section>
      )}
    </div>
  );
}

function Tag({ className, children }: { className: string; children: string }) {
  return <span className={`mx-0.5 rounded px-1.5 text-xs ${className}`}>{children}</span>;
}

type ListKey = "history" | "unclear" | "red_flags";
type SingleKey = "chief_complaint" | "medications" | "allergies" | "chronic_conditions" | "patient_concern";

/** سطر في المحرر: النص قابل للتعديل، والمصادر ثابتة معه. */
function EditRow({ l, onText, onSource, danger }: { l: SummaryLine; onText: (text: string) => void; onSource: (ids: string[]) => void; danger?: boolean }) {
  return (
    <div className="flex items-start gap-2">
      <textarea
        value={l.text} rows={Math.max(1, Math.ceil(l.text.length / 70))}
        onChange={(e) => onText(e.target.value)}
        className={`min-h-12 w-full rounded-xl border border-line bg-white px-3 py-2 leading-relaxed outline-none focus:border-primary ${danger ? "text-danger" : ""}`}
      />
      <div className="flex shrink-0 flex-wrap gap-0.5 pt-2">
        {l.sources.map((src) => (
          <button key={src} type="button" className="rounded bg-mint px-1.5 text-xs text-primary" onClick={() => {
            onSource(l.sources);
            document.getElementById(src)?.scrollIntoView({ behavior: "smooth", block: "center" });
          }}>{src}</button>
        ))}
      </div>
    </div>
  );
}

/** محرر الملخص بنفس ترتيب العرض. */
function SummaryEditor({ s, onChange, onSource }: { s: Summary; onChange: (s: Summary) => void; onSource: (ids: string[]) => void }) {
  const L = ar.summary;
  const list = (title: string, k: ListKey, tone?: string) => s[k].length > 0 && (
    <section key={k} className="mt-4 space-y-2">
      <h3 className={`text-sm font-semibold ${tone ?? "text-muted"}`}>{title}</h3>
      {s[k].map((l, i) => (
        <EditRow key={i} l={l} danger={k === "red_flags"} onSource={onSource}
          onText={(text) => onChange({ ...s, [k]: s[k].map((x, j) => (j === i ? { ...x, text } : x)) })} />
      ))}
    </section>
  );
  const single = (title: string, k: SingleKey) => {
    const l = s[k];
    return l && (
      <section key={k} className="mt-4 space-y-2">
        <h3 className="text-sm font-semibold text-muted">{title}</h3>
        <EditRow l={l} onSource={onSource} onText={(text) => onChange({ ...s, [k]: { ...l, text } })} />
      </section>
    );
  };
  return (
    <div>
      {single(L.chief_complaint, "chief_complaint")}
      {list(L.red_flags, "red_flags", "text-danger")}
      {list(L.history, "history")}
      {single(L.medications, "medications")}
      {single(L.allergies, "allergies")}
      {single(L.chronic_conditions, "chronic_conditions")}
      {list(L.unclear, "unclear", "text-warning")}
      {single(L.patient_concern, "patient_concern")}
    </div>
  );
}
