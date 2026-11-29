import { Check, Copy, FileText, Link as LinkIcon, Plus, Send, X } from "lucide-react";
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

  const flags = rows.filter((r) => r.status === "emergency").length;

  return (
    <div className="mx-auto max-w-4xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-deep">{c.today}</h1>
          <p className="text-muted">{new Date().toLocaleDateString("ar", { weekday: "long", day: "numeric", month: "long" })}</p>
        </div>
        <Button onClick={() => setCreating(true)}><Plus size={20} strokeWidth={1.8} /> {c.newAppointment}</Button>
      </div>

      {flags > 0 && (
        <div className="mt-4 rounded-xl bg-danger/10 p-3 font-medium text-danger">{flags} {ar.status.emergency}</div>
      )}

      {creating && <NewAppointment clinicName={staff.clinic.name} onClose={() => { setCreating(false); void load(); }} />}

      <div className="mt-6 space-y-3">
        {rows.length === 0 && <Card className="text-center text-muted">{c.empty}</Card>}
        {rows.map((r) => (
          <Card key={r.id} className="flex flex-wrap items-center gap-4">
            <span className="w-16 font-display text-lg font-semibold text-deep" dir="ltr">
              {new Date(r.scheduled_at).toLocaleTimeString("ar", { hour: "2-digit", minute: "2-digit" })}
            </span>
            <div className="flex-1">
              <p className="font-semibold">{r.patient_name}</p>
              <p className="text-sm text-muted">{new Date().getFullYear() - r.birth_year} سنة · {r.sex === "female" ? c.female : r.sex === "male" ? c.male : "—"}</p>
            </div>
            <StatusBadge status={r.status} />
            {staff.role === "doctor" && ["completed", "emergency"].includes(r.status) && (
              <Link to={`/clinic/a/${r.id}`} className="inline-flex items-center gap-1 font-medium text-primary">
                <FileText size={18} strokeWidth={1.8} /> {c.summary}
              </Link>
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
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string>();

  async function create(e: FormEvent) {
    e.preventDefault();
    const { data, error } = await supabase.rpc("create_appointment", {
      p_patient_name: name, p_birth_year: Number(year), p_scheduled_at: new Date(time).toISOString(),
      p_patient_phone: phone || null, p_sex: sex || null,
    });
    if (error || !data?.[0]) { setError("تعذّر إنشاء الموعد"); return; }
    setLink(`${location.origin}/i/${data[0].token}`);
  }

  const waNumber = phone.replace(/\D/g, "").replace(/^0+/, "").replace(/^(7\d{8})$/, "967$1");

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
          <div className="flex items-end"><Button type="submit" className="w-full"><LinkIcon size={18} strokeWidth={1.8} /> {c.create}</Button></div>
          <ErrorText>{error}</ErrorText>
        </form>
      ) : (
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
      )}
    </Card>
  );
}
