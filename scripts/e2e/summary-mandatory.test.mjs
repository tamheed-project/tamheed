import assert from "node:assert/strict";
import { generateSummary } from "../../supabase/functions/_shared/summary.ts";

const appointmentId = "synthetic-appointment";
const turn = (seq, field, answer_text) => ({
  id: seq, seq, field, kind: field === "chief_complaint" ? "free_description" : "mandatory",
  question_text: "سؤال الاختبار", options: [], answer_text, input_mode: "text",
});
const defaultSummary = {
  chief_complaint: { text: "ألم في المعصم", sources: ["t1"] },
  history: [],
  medications: null,
  allergies: null,
  chronic_conditions: null,
  red_flags: [],
  unclear: [],
  patient_concern: null,
};

Deno.test("stores sourced answers for mandatory fields omitted by a valid AI summary", async () => {
  Deno.env.set("SUPABASE_URL", "https://db.fixture.invalid");
  Deno.env.set("SUPABASE_SERVICE_ROLE_KEY", "fixture");
  Deno.env.set("GROQ_API_KEY", "fixture");
  Deno.env.set("AI_TEXT_MODELS", "summary-fixture");

  let turns = [
    turn(1, "chief_complaint", "معصمي يوجعني"),
    turn(2, "medications", "ما آخذ شي"),
    turn(3, "allergies", "ما أعرف"),
    turn(4, "chronic_conditions", "عندي ضغط من سنتين"),
    turn(5, "medications", "تذكّرت إني آخذ فيتامين كل يوم"),
    turn(6, "medications", null),
  ];
  let modelSummary = defaultSummary;
  let stored;
  const originalFetch = globalThis.fetch;

  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init);
    const url = new URL(request.url);
    if (url.host === "api.groq.com") {
      return Response.json({ choices: [{ message: { content: JSON.stringify(modelSummary) } }] });
    }
    assert.equal(url.host, "db.fixture.invalid");
    switch (url.pathname.split("/").at(-1)) {
      case "appointments":
        return Response.json({ clinic_id: "synthetic-clinic", birth_year: 1980, sex: "female" });
      case "turns":
        return Response.json(turns);
      case "case_states":
      case "red_flag_events":
        return Response.json([]);
      case "summaries":
        assert.equal(request.method, "POST");
        stored = await request.json();
        return new Response(null, { status: 204 });
      case "ai_usage":
        return new Response(null, { status: 204 });
      default:
        throw new Error(`unexpected fixture request: ${request.method} ${url.pathname}`);
    }
  };

  try {
    await generateSummary(appointmentId);
    assert.equal(stored?.model, "summary-fixture");
    assert.deepEqual(stored.content.medications, { text: "تذكّرت إني آخذ فيتامين كل يوم", sources: ["t5"] });
    assert.deepEqual(stored.content.allergies, { text: "ما أعرف", sources: ["t3"], status: "unknown" });
    assert.deepEqual(stored.content.chronic_conditions, { text: "عندي ضغط من سنتين", sources: ["t4"] });

    const medications = { text: "يتناول فيتامينًا يوميًا", sources: ["t5"], status: "reported" };
    modelSummary = { ...defaultSummary, medications };
    turns = turns.filter(({ seq }) => seq === 1 || seq >= 5).concat([
      turn(7, "allergies", null),
      turn(8, "chronic_conditions", "  "),
    ]);
    stored = undefined;
    await generateSummary(appointmentId);
    assert.deepEqual(stored?.content.medications, medications);
    assert.equal(stored.content.allergies, null);
    assert.equal(stored.content.chronic_conditions, null);
  } finally {
    globalThis.fetch = originalFetch;
  }
});
