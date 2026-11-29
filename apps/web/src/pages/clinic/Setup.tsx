import { Stethoscope } from "lucide-react";
import { useState } from "react";
import { Navigate, useNavigate } from "react-router";
import { Button, Card, ErrorText, Field } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
import { useStaff } from "../../lib/useStaff";

/** أول دخول للطبيب: ينشئ العيادة ويجعله طبيبها (حساب الطبيب هو حساب الإدارة). */
export function Setup() {
  const nav = useNavigate();
  const { session, staff, loading } = useStaff();
  const [clinicName, setClinicName] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string>();

  if (loading) return null;
  if (!session) return <Navigate to="/clinic/login" replace />;
  if (staff) return <Navigate to="/clinic" replace />;

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-md">
        <Stethoscope size={32} strokeWidth={1.8} className="text-primary" />
        <h1 className="mt-3 text-xl font-semibold">{ar.clinic.setupTitle}</h1>
        <form
          className="mt-4 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            const { error } = await supabase.rpc("bootstrap_clinic", { p_clinic_name: clinicName, p_display_name: displayName, p_phone: phone || null });
            if (error) setError("تعذّر الإعداد. تأكد أن الحساب غير مرتبط بعيادة.");
            else nav("/clinic", { replace: true });
          }}
        >
          <Field label={ar.clinic.clinicName} value={clinicName} onChange={(e) => setClinicName(e.target.value)} required />
          <Field label={ar.clinic.doctorName} value={displayName} onChange={(e) => setDisplayName(e.target.value)} required />
          <Field label={ar.clinic.phone} value={phone} dir="ltr" inputMode="tel" onChange={(e) => setPhone(e.target.value)} />
          <ErrorText>{error}</ErrorText>
          <Button type="submit" className="w-full">{ar.clinic.save}</Button>
        </form>
      </Card>
    </div>
  );
}
