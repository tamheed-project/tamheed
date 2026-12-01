import { Gauge, ListChecks, Save, ShieldAlert, ShieldCheck, SlidersHorizontal, Users } from "lucide-react";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { Navigate, useOutletContext } from "react-router";
import { Button, Card, ErrorText, Field } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { logAudit } from "../../lib/audit";
import { parseClinicSettings } from "../../lib/clinicSettings";
import { supabase } from "../../lib/supabase";
import type { ClinicContext } from "./ClinicLayout";

const S = ar.settings;

interface Rule { id: string; label: string; patient_message: string; groups: string[][]; tags_all: string[]; enabled: boolean; reviewed: boolean }
interface Mandatory { id: string; field: string; question_text: string; position: number; enabled: boolean }
type ClinicForm = { name: string; phone: string; emergency_phone: string; ai_notes: string; retention_days: string };

export function Settings() {
  const { staff } = useOutletContext<ClinicContext>();
  const [form, setForm] = useState<ClinicForm>();
  const [formError, setFormError] = useState<string>();
  const [savedAt, setSavedAt] = useState<number>();
  const [saving, setSaving] = useState(false);
  const [rules, setRules] = useState<Rule[]>([]);
  const [mandatory, setMandatory] = useState<Mandatory[]>([]);
  const [usageToday, setUsageToday] = useState<number>();
  const [listError, setListError] = useState<string>();

  const audit = useCallback((action: string, target: string) => void logAudit(staff.clinic_id, staff.user_id, action, target), [staff]);

  const load = useCallback(async () => {
    const start = new Date(); start.setHours(0, 0, 0, 0);
    const [c, r, m, u] = await Promise.all([
      supabase.from("clinics").select("name, phone, emergency_phone, ai_notes, retention_days").eq("id", staff.clinic_id).single(),
      supabase.from("red_flag_rules").select("id, label, patient_message, groups, tags_all, enabled, reviewed").order("created_at"),
      supabase.from("mandatory_questions").select("id, field, question_text, position, enabled").order("position"),
      supabase.from("ai_usage").select("id", { count: "exact", head: true }).gte("created_at", start.toISOString()),
    ]);
    if (c.data) setForm({
      name: c.data.name, phone: c.data.phone ?? "", emergency_phone: c.data.emergency_phone,
      ai_notes: c.data.ai_notes ?? "", retention_days: String(c.data.retention_days),
    });
    setRules((r.data ?? []) as Rule[]);
    setMandatory((m.data ?? []) as Mandatory[]);
    setUsageToday(u.count ?? 0);
  }, [staff.clinic_id]);

  useEffect(() => { void load(); }, [load]);

  if (staff.role !== "doctor") return <Navigate to="/clinic" replace />;

  async function saveClinic(e: React.FormEvent) {
    e.preventDefault();
    if (!form) return;
    const r = parseClinicSettings(form);
    if (!r.ok) { setFormError(S.invalid[r.field]); return; }
    setSaving(true); setFormError(undefined);
    const { error } = await supabase.from("clinics").update(r.value).eq("id", staff.clinic_id);
    setSaving(false);
    if (error) { setFormError(S.saveFailed); return; }
    audit("update_clinic", staff.clinic_id);
    setSavedAt(Date.now());
    void load();
  }

  async function updateRule(rule: Rule, patch: Partial<Pick<Rule, "enabled" | "reviewed">>, action: string) {
    setListError(undefined);
    const { error } = await supabase.from("red_flag_rules").update(patch).eq("id", rule.id);
    if (error) { setListError(S.saveFailed); return; }
    audit(action, rule.id);
    void load();
  }
  function toggleRule(rule: Rule) {
    if (rule.enabled && !window.confirm(S.disableRuleConfirm)) return;
    void updateRule(rule, { enabled: !rule.enabled }, rule.enabled ? "disable_red_flag_rule" : "enable_red_flag_rule");
  }
  async function reviewAll() {
    setListError(undefined);
    const ids = rules.filter((r) => !r.reviewed).map((r) => r.id);
    if (!ids.length) return;
    const { error } = await supabase.from("red_flag_rules").update({ reviewed: true }).in("id", ids);
    if (error) { setListError(S.saveFailed); return; }
    audit("review_all_red_flag_rules", staff.clinic_id);
    void load();
  }
  async function toggleMandatory(q: Mandatory) {
    if (q.enabled && !window.confirm(S.disableMandatoryConfirm)) return;
    setListError(undefined);
    const { error } = await supabase.from("mandatory_questions").update({ enabled: !q.enabled }).eq("id", q.id);
    if (error) { setListError(S.saveFailed); return; }
    audit(q.enabled ? "disable_mandatory_question" : "enable_mandatory_question", q.id);
    void load();
  }

  const unreviewed = rules.filter((r) => !r.reviewed).length;
  const set = (k: keyof ClinicForm) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    setForm((f) => (f ? { ...f, [k]: e.target.value } : f));

  return (
    <div className="mx-auto max-w-4xl space-y-6">
      <h1 className="text-2xl font-bold text-deep">{ar.clinic.settings}</h1>

      <Section Icon={SlidersHorizontal} title={S.clinicData}>
        {form && (
          <form onSubmit={saveClinic} className="mt-4 grid gap-4 md:grid-cols-2">
            <Field label={ar.clinic.clinicName} value={form.name} onChange={set("name")} />
            <Field label={ar.clinic.phone} value={form.phone} onChange={set("phone")} dir="ltr" inputMode="tel" />
            <Field label={S.emergencyPhone} value={form.emergency_phone} onChange={set("emergency_phone")} dir="ltr" inputMode="tel" />
            <div>
              <Field label={S.retentionDays} value={form.retention_days} onChange={set("retention_days")} dir="ltr" inputMode="numeric" />
              <p className="mt-1 text-xs text-muted">{S.retentionHint}</p>
            </div>
            <label className="block md:col-span-2">
              <span className="mb-1 block text-sm font-medium text-muted">{S.aiNotes}</span>
              <textarea value={form.ai_notes} onChange={set("ai_notes")} rows={3} maxLength={1000}
                className="w-full rounded-xl border border-line bg-white px-4 py-3 text-ink outline-none focus:border-primary" />
              <span className="mt-1 block text-xs text-muted">{S.aiNotesHint}</span>
            </label>
            <div className="flex items-center gap-3 md:col-span-2">
              <Button type="submit" disabled={saving}><Save size={18} strokeWidth={1.8} /> {ar.clinic.save}</Button>
              {savedAt && !formError && <span className="text-sm text-success">{S.saved}</span>}
              <ErrorText>{formError}</ErrorText>
            </div>
          </form>
        )}
      </Section>

      <Section Icon={ShieldAlert} title={S.redFlags} tone="text-danger">
        <p className="mt-2 text-sm text-muted">{S.redFlagsHint}</p>
        {unreviewed > 0 && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warning/10 p-3">
            <span className="text-sm">{unreviewed} {S.needsReview}</span>
            <Button variant="secondary" onClick={reviewAll}><ShieldCheck size={18} strokeWidth={1.8} /> {S.markAllReviewed}</Button>
          </div>
        )}
        <ErrorText>{listError}</ErrorText>
        <ul className="mt-4 divide-y divide-line">
          {rules.map((r) => (
            <li key={r.id} className={`py-4 ${r.enabled ? "" : "opacity-60"}`}>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <p className="font-semibold">{r.label}</p>
                  <p className="mt-1 text-sm text-muted">
                    {r.groups.length
                      ? <>{S.phrases}: {r.groups.map((g) => g.join(" / ")).join(" + ")}</>
                      : S.tagsRule}
                  </p>
                  <p className="mt-1 text-sm text-muted">{S.patientMessage}: {r.patient_message}</p>
                </div>
                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {r.reviewed
                    ? <span className="inline-flex items-center gap-1 text-sm text-success"><ShieldCheck size={16} strokeWidth={1.8} /> {S.reviewed}</span>
                    : <Button variant="secondary" onClick={() => void updateRule(r, { reviewed: true }, "review_red_flag_rule")}>{S.markReviewed}</Button>}
                  <Button variant="ghost" onClick={() => toggleRule(r)} aria-pressed={r.enabled}>
                    {r.enabled ? S.disable : S.enable}
                  </Button>
                  <span className={`text-sm ${r.enabled ? "text-ink" : "text-muted"}`}>{r.enabled ? S.enabled : S.disabled}</span>
                </div>
              </div>
            </li>
          ))}
        </ul>
      </Section>

      <Section Icon={ListChecks} title={S.mandatory}>
        <p className="mt-2 text-sm text-muted">{S.mandatoryHint}</p>
        <ul className="mt-4 divide-y divide-line">
          {mandatory.map((q) => (
            <li key={q.id} className={`flex flex-wrap items-center justify-between gap-2 py-3 ${q.enabled ? "" : "opacity-60"}`}>
              <span>{q.question_text}</span>
              <span className="flex items-center gap-2">
                <Button variant="ghost" onClick={() => void toggleMandatory(q)} aria-pressed={q.enabled}>{q.enabled ? S.disable : S.enable}</Button>
                <span className={`text-sm ${q.enabled ? "text-ink" : "text-muted"}`}>{q.enabled ? S.enabled : S.disabled}</span>
              </span>
            </li>
          ))}
        </ul>
      </Section>

      <div className="grid gap-6 md:grid-cols-2">
        <Section Icon={Users} title={S.team}><p className="mt-2 text-sm text-muted">{S.teamSoon}</p></Section>
        <Section Icon={Gauge} title={S.usage}><p className="mt-2 text-sm text-muted">{S.usageToday}: {usageToday ?? "…"}</p></Section>
      </div>
    </div>
  );
}

function Section({ Icon, title, tone, children }: { Icon: typeof Gauge; title: string; tone?: string; children: ReactNode }) {
  return (
    <Card>
      <h2 className={`flex items-center gap-2 text-lg font-semibold ${tone ?? ""}`}>
        <span className="inline-flex rounded-xl bg-mint p-2 text-primary"><Icon size={20} strokeWidth={1.8} /></span>
        {title}
      </h2>
      {children}
    </Card>
  );
}
