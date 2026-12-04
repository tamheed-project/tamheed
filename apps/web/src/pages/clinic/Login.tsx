import { useState } from "react";
import { useLocation, useNavigate } from "react-router";
import { Logo } from "../../components/Logo";
import { Button, Card, ErrorText, Field } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";

export function Login() {
  const nav = useNavigate();
  const { state } = useLocation();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  return (
    <div className="flex min-h-dvh items-center justify-center p-4">
      <Card className="w-full max-w-sm">
        <Logo />
        <h1 className="mt-6 text-xl font-semibold">{ar.clinic.login}</h1>
        <form
          className="mt-4 space-y-4"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            const { error } = await supabase.auth.signInWithPassword({ email, password });
            setBusy(false);
            if (error) setError("بيانات الدخول غير صحيحة");
            else nav(state?.returnToEnginePreview === true ? "/clinic/engine-preview" : "/clinic", { replace: true });
          }}
        >
          <Field label={ar.clinic.email} type="email" dir="ltr" autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} required />
          <Field label={ar.clinic.password} type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} required />
          <ErrorText>{error}</ErrorText>
          <Button type="submit" disabled={busy} className="w-full">{ar.clinic.signIn}</Button>
        </form>
      </Card>
    </div>
  );
}
