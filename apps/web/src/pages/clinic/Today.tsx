import { Check, Copy, FileText, Link as LinkIcon, Plus, RefreshCw, Send, TriangleAlert, X } from "lucide-react";
import { useCallback, useEffect, useState, type FormEvent } from "react";
import { Link, useOutletContext } from "react-router";
import { StatusBadge } from "../../components/StatusBadge";
import { Button, Card, ErrorText, Field } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
import type { Appointment } from "../../lib/types";
import type { ClinicContext } from "./ClinicLayout";

const c = ar.clinic;

function dayRange(d = new Date()) {
  const start = new Date(d); start.setHours(0, 0, 0, 0);
  const end = new Date(start); end.setDate(end.getDate() + 1);
  return [start.toISOString(), end.toISOString()] as const;
}

export function Today() {
  const { staff } = useOutletContext<ClinicContext>();
  const [rows, setRows] = useState<Appointment[]>([]);
  const [creating, setCreating] = useState(false);
  const [reissued, setReissued] = useState<{ id: string; link: string }>();
  const [reissueError, setReissueError] = useState<string>();

  async function reissue(r: Appointment) {
    if (!window.confirm(c.reissueConfirm)) return;
    setReissueError(undefined);
    const { data, error } = await supabase.rpc("reissue_link", { p_appointment: r.id });
    if (error || typeof data !== "string") { setReissueError(c.reissueFailed); return; }
    setReissued({ id: r.id, link: `${location.origin}/i/${data}` });
  }

  const load = useCallback(async () => {
    const [from, to] = dayRange();
    const { data } = await supabase.from("appointments")
      .select("id, patient_name, patient_phone, birth_year, sex, scheduled_at, status")
      .gte("scheduled_at", from).lt("scheduled_at", to).order("scheduled_at");
    setRows((data ?? []) as Appointment[]);
  }, []);

  useEffect(() => {
    void load();
    const timer = setInterval(load, 30_000);
    return () => clearInterval(timer);
  }, [load]);

  const isReception = staff.role === "reception";
  const urgentRows = rows.filter((row) => row.status === "emergency");
  const flags = urgentRows.length;
  const displayedRows = isReception && flags
    ? [...urgentRows, ...rows.filter((row) => row.status !== "emergency")]
    : rows;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-deep">{c.today}</h1>
          <p className="text-muted">{new Date().toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus size={20} strokeWidth={1.8} /> {c.newAppointment}</Button>
      </div>

      <div role="status">
        {flags > 0 && (isReception ? (
          <div className="mt-4 flex items-start gap-3 rounded-xl border border-danger/30 bg-danger/5 p-5">
            <TriangleAlert aria-hidden="true" size={24} strokeWidth={1.8} className="mt-0.5 shrink-0 text-danger" />
            <div className="min-w-0">
              <h2 className="font-display text-lg font-semibold text-danger">{c.receptionUrgentTitle}</h2>
              <p className="mt-1 text-ink">{c.receptionUrgentAction}</p>
            </div>
          </div>
        ) : (
          <div className="mt-4 rounded-xl bg-danger/10 p-3 font-medium text-danger">{flags} {ar.status.emergency}</div>
        ))}
      </div>

      {creating && <NewAppointment clinicName={staff.clinic.name} onClose={() => { setCreating(false); void load(); }} />}

      <div className="mt-6 space-y-3">
        <ErrorText>{reissueError}</ErrorText>
        {rows.length === 0 && <Card className="text-center text-muted">{c.empty}</Card>}
        {displayedRows.map((r) => (
          <Card key={r.id} className="flex flex-wrap items-center gap-4">
            <span className="w-20 shrink-0 whitespace-nowrap font-display text-lg font-semibold text-deep" dir="ltr">
              {new Date(r.scheduled_at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}
            </span>
            <div className="min-w-24 flex-1">
              <p className="break-words font-semibold">{r.patient_name}</p>
              <p className="text-sm text-muted">{new Date().getFullYear() - r.birth_year} سنة · {r.sex === "female" ? c.female : r.sex === "male" ? c.male : "—"}</p>
            </div>
            <StatusBadge status={r.status} label={isReception && r.status === "emergency" ? c.receptionUrgentBadge : undefined} />
            {["not_started", "in_progress"].includes(r.status) && (
              <Button variant="ghost" onClick={() => void reissue(r)}>
                <RefreshCw size={18} strokeWidth={1.8} /> {c.reissue}
              </Button>
            )}
            {staff.role === "doctor" && ["completed", "emergency"].includes(r.status) && (
              <Link to={`/clinic/a/${r.id}`} className="inline-flex items-center gap-1 font-medium text-primary">
                <FileText size={18} strokeWidth={1.8} /> {c.summary}
              </Link>
            )}
            {reissued?.id === r.id && (
              <div className="w-full">
                <LinkPanel link={reissued.link} name={r.patient_name} phone={r.patient_phone ?? ""} clinicName={staff.clinic.name} />
              </div>
            )}
          </Card>
        ))}
      </div>
    </div>
  );
}

function NewAppointment({ clinicName, onClose }: { clinicName: string; onClose: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [year, setYear] = useState("");
  const [sex, setSex] = useState<"male" | "female" | "">("");
  const [time, setTime] = useState("");
  const [link, setLink] = useState<string>();
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  async function create(e: FormEvent) {
    e.preventDefault();
    if (saving) return; // يمنع إنشاء موعدين بضغطتين سريعتين
    setSaving(true);
    setError(undefined);
    const { data, error } = await supabase.rpc("create_appointment", {
      p_patient_name: name, p_birth_year: Number(year), p_scheduled_at: new Date(time).toISOString(),
      p_patient_phone: phone || null, p_sex: sex || null,
    });
    setSaving(false);
    if (error || !data?.[0]) { setError("تعذّر إنشاء الموعد"); return; }
    setLink(`${location.origin}/i/${data[0].token}`);
  }

  return (
    <Card className="mt-6">
      <div className="flex items-center justify-between">
        <h2 className="text-lg font-semibold">{c.newAppointment}</h2>
        <button onClick={onClose} aria-label="إغلاق" className="text-muted"><X size={20} strokeWidth={1.8} /></button>
      </div>
      {!link ? (
        <form onSubmit={create} className="mt-4 grid gap-4 md:grid-cols-2">
          <Field label={c.patientName} value={name} onChange={(e) => setName(e.target.value)} required />
          <Field label={c.patientPhone} value={phone} dir="ltr" inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
          <Field label={c.patientBirthYear} value={year} dir="ltr" inputMode="numeric" pattern="(19|20)\d{2}" onChange={(e) => setYear(e.target.value)} required />
          <label className="block">
            <span className="mb-1 block text-sm font-medium text-muted">{c.sex}</span>
            <select value={sex} onChange={(e) => setSex(e.target.value as typeof sex)} className="min-h-12 w-full rounded-xl border border-line bg-white px-4">
              <option value="">—</option>
              <option value="male">{c.male}</option>
              <option value="female">{c.female}</option>
            </select>
          </label>
          <Field label={c.time} type="datetime-local" value={time} onChange={(e) => setTime(e.target.value)} required />
          <div className="flex items-end"><Button type="submit" className="w-full" disabled={saving}><LinkIcon size={18} strokeWidth={1.8} /> {c.create}</Button></div>
          <ErrorText>{error}</ErrorText>
        </form>
      ) : (
        <LinkPanel link={link} name={name} phone={phone} clinicName={clinicName} />
      )}
    </Card>
  );
}

/** رقم واتساب دولي من رقم يمني محلي: 0771234567 أو 771234567 ← 967771234567. */
function whatsappNumber(phone: string): string {
  return phone.replace(/\D/g, "").replace(/^0+/, "").replace(/^(7\d{8})$/, "967$1");
}

/** الرابط الخام يظهر هنا مرة واحدة: نسخ أو إرسال واتساب. */
function LinkPanel({ link, name, phone, clinicName }: { link: string; name: string; phone: string; clinicName: string }) {
  const [copied, setCopied] = useState(false);
  const waNumber = whatsappNumber(phone);
  return (
    <div className="mt-4 space-y-3">
      <p className="text-sm text-muted">{c.linkReady}</p>
      <p className="break-all rounded-xl bg-ground p-3 font-mono text-sm" dir="ltr">{link}</p>
      <div className="flex flex-wrap gap-3">
        {waNumber && (
          <a
            className="inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 font-semibold text-white"
            href={`https://wa.me/${waNumber}?text=${encodeURIComponent(ar.whatsappMessage(name, clinicName, link))}`}
            target="_blank" rel="noreferrer"
          >
            <Send size={18} strokeWidth={1.8} /> {c.sendWhatsApp}
          </a>
        )}
        <Button variant="secondary" onClick={async () => { await navigator.clipboard.writeText(link); setCopied(true); }}>
          {copied ? <Check size={18} strokeWidth={1.8} /> : <Copy size={18} strokeWidth={1.8} />} {copied ? c.copied : c.copy}
        </Button>
      </div>
    </div>
  );
}
