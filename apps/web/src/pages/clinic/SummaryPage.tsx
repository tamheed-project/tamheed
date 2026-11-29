import { ArrowRight, PenLine, Printer, Quote, RefreshCw, ShieldCheck, Sparkles, Star, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Link, useOutletContext, useParams } from "react-router";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, Card } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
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
    void supabase.from("audit_log").insert({ clinic_id: staff.clinic_id, actor: staff.user_id, action: "view_summary", target: id });
  }, [load, id, staff]);

  async function approve() {
    await supabase.from("summaries").update({ status: "approved", approved_by: staff.user_id, approved_at: new Date().toISOString() }).eq("appointment_id", id);
    void load();
  }
  async function rate(n: number) {
    await supabase.from("summaries").update({ doctor_rating: n }).eq("appointment_id", id);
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
              : <span className="inline-flex items-center gap-1 text-sm text-ai"><Sparkles size={16} strokeWidth={1.8} /> {ar.clinic.aiDraft}</span>}
          </div>
          {!content && <p className="mt-4 text-muted">{summary === null ? "لم يُولَّد الملخص بعد." : "…"}</p>}
          {content && <SummaryView s={content} onSource={setHighlight} />}
          <div className="no-print mt-6 flex flex-wrap gap-2">
            {summary?.status !== "approved" && <Button onClick={approve}><ShieldCheck size={18} strokeWidth={1.8} /> {ar.clinic.approve}</Button>}
            <Button variant="secondary" onClick={() => window.print()}><Printer size={18} strokeWidth={1.8} /> {ar.clinic.print}</Button>
            {summary?.status !== "approved" && <Button variant="ghost" onClick={regenerate}><RefreshCw size={18} strokeWidth={1.8} /> {ar.clinic.regenerate}</Button>}
            <Button variant="ghost" disabled title="المرحلة 6"><PenLine size={18} strokeWidth={1.8} /> تعديل</Button>
          </div>
          {summary && (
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
    </div>
  );
}
