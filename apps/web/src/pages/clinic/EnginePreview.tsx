import { useState } from "react";
import { Navigate, useOutletContext } from "react-router";
import { Button, Card, ErrorText } from "../../components/ui";
import { ar } from "../../i18n/ar";
import { supabase } from "../../lib/supabase";
import type { ClinicContext } from "./ClinicLayout";

type PreviewResult = {
  description: string;
  question?: string | null;
  references: string[];
  model?: string;
  version: string;
  outcome: "question" | "complete" | "safety_stop";
};

export function EnginePreview() {
  const { staff } = useOutletContext<ClinicContext>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [result, setResult] = useState<PreviewResult>();
  const copy = ar.enginePreview;
  if (staff.role !== "doctor") return <Navigate to="/clinic" replace />;

  async function run(caseId: "headache" | "dizziness") {
    setBusy(true);
    setError(false);
    setResult(undefined);
    try {
      const { data, error: requestError } = await supabase.functions.invoke<PreviewResult>("interview-preview", {
        body: { case_id: caseId },
      });
      if (requestError || !data) setError(true);
      else setResult(data);
    } catch {
      setError(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="mx-auto max-w-2xl space-y-4">
      <Card className="space-y-4">
        <h1 className="text-2xl font-semibold text-ink">{copy.title}</h1>
        <p className="text-muted">{copy.intro}</p>
        <div className="flex flex-wrap gap-2">
          <Button disabled={busy} onClick={() => void run("headache")}>{copy.headache}</Button>
          <Button disabled={busy} variant="secondary" onClick={() => void run("dizziness")}>{copy.dizziness}</Button>
        </div>
        {busy && <p role="status">{copy.running}</p>}
        <ErrorText>{error ? copy.error : undefined}</ErrorText>
      </Card>
      {result && (
        <Card className="space-y-3">
          <h2 className="font-semibold text-ink">{copy.description}</h2>
          <p>{result.description}</p>
          <h2 className="font-semibold text-ink">{copy.question}</h2>
          <p role="status" className="text-lg text-ai">{result.question ?? (result.outcome === "safety_stop" ? copy.safetyStop : copy.complete)}</p>
          <p dir="ltr" className="text-start text-sm text-muted">{[result.model, `v${result.version}`].filter(Boolean).join(" · ")}</p>
          {result.references.length > 0 && (
            <>
              <h2 className="font-semibold text-ink">{copy.references}</h2>
              <ul className="space-y-1 text-sm text-muted">
                {result.references.map((reference) => {
                  const link = /^- (NICE \w+) \((https:[^)]+)\)/.exec(reference);
                  return link && <li key={link[2]}><a href={link[2]} className="underline" target="_blank" rel="noreferrer">{link[1]}</a></li>;
                })}
              </ul>
            </>
          )}
        </Card>
      )}
    </section>
  );
}
