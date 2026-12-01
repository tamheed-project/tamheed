import { KeyRound } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import { Button, Card, ErrorText, Field } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { checkNewPassword, mustChangePassword, PASSWORD_MIN } from "../../lib/password";
import { supabase } from "../../lib/supabase";
import { useStaff } from "../../lib/useStaff";

const P = ar.password;

export function ChangePassword() {
  const nav = useNavigate();
  const { session } = useStaff();
  const forced = mustChangePassword(session?.user.user_metadata);
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const problem = checkNewPassword(password, confirm);
    if (problem) { setError(P.problems[problem]); return; }
    setBusy(true); setError(undefined);
    const { error } = await supabase.auth.updateUser({ password, data: { must_change_password: false } });
    setBusy(false);
    if (error) { setError(error.code === "same_password" ? P.samePassword : P.failed); return; }
    setPassword(""); setConfirm(""); setDone(true);
    if (forced) nav("/clinic", { replace: true });
  }

  return (
    <div className="mx-auto max-w-md">
      <Card>
        <h1 className="flex items-center gap-2 text-xl font-semibold">
          <KeyRound size={22} strokeWidth={1.8} className="text-primary" /> {P.title}
        </h1>
        {forced && <p className="mt-3 rounded-xl bg-mint p-3 text-sm">{P.forced}</p>}
        <form onSubmit={submit} className="mt-4 space-y-4">
          <Field label={P.newPassword} type="password" dir="ltr" autoComplete="new-password" value={password}
            onChange={(e) => { setPassword(e.target.value); setDone(false); }} required minLength={PASSWORD_MIN} />
          <Field label={P.confirm} type="password" dir="ltr" autoComplete="new-password" value={confirm}
            onChange={(e) => { setConfirm(e.target.value); setDone(false); }} required />
          <p className="text-xs text-muted">{P.hint}</p>
          <ErrorText>{error}</ErrorText>
          {done && <p className="text-sm text-success">{P.changed}</p>}
          <Button type="submit" disabled={busy} className="w-full">{P.save}</Button>
        </form>
      </Card>
    </div>
  );
}
