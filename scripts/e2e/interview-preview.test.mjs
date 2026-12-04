import assert from "node:assert/strict";
import { preparePreviewCase } from "../../supabase/functions/interview-preview/cases.ts";

Deno.test("only a built-in preview case can reach the interview prompt", () => {
  assert.equal(preparePreviewCase({ case_id: "headache", description: "arbitrary data" }), null);
  assert.equal(preparePreviewCase({ case_id: "other" }), null);
  assert.match(preparePreviewCase({ case_id: "headache" }).messages[1].content, /NICE CG150/);
  assert.match(preparePreviewCase({ case_id: "dizziness" }).messages[1].content, /NICE NG127/);
});

Deno.test("the preview serves a validated hosted-style turn only to a doctor", async () => {
  const settings = {
    SUPABASE_URL: "https://db.fixture.invalid",
    SUPABASE_ANON_KEY: "fixture",
    SUPABASE_SERVICE_ROLE_KEY: "fixture",
    GROQ_API_KEY: "fixture",
    AI_TEXT_MODELS: "fixture-model",
  };
  const previousSettings = Object.fromEntries(Object.keys(settings).map((key) => [key, Deno.env.get(key)]));
  const originalServe = Deno.serve;
  const originalFetch = globalThis.fetch;
  let handler;
  let role = "reception";
  let completions = 0;
  try {
    for (const [key, value] of Object.entries(settings)) Deno.env.set(key, value);
    Deno.serve = (callback) => { handler = callback; };
    globalThis.fetch = async (input, init) => {
      const request = new Request(input, init);
      const url = new URL(request.url);
      if (url.host === "api.groq.com") {
        completions++;
        const body = await request.json();
        assert.match(body.messages[1].content, /NICE CG150/);
        return Response.json({ choices: [{ message: { content: JSON.stringify({
          case_state: { plan: ["associated_symptoms"] },
          completeness: 20, stop: false, stop_reason: "none",
          next_question: { text: "إيش لاحظت مع وجع الراس وقتها؟", target_field: "associated_symptoms" },
        }) } }] });
      }
      assert.equal(url.host, "db.fixture.invalid");
      if (url.pathname === "/auth/v1/user") return Response.json({ id: "synthetic-user" });
      if (url.pathname === "/rest/v1/staff") return Response.json([{ clinic_id: "synthetic-clinic", role }]);
      if (url.pathname === "/rest/v1/ai_usage") return new Response(null, { status: 201 });
      throw new Error(`Unexpected mock request: ${url.pathname}`);
    };
    await import("../../supabase/functions/interview-preview/index.ts");
    const invoke = (body, authorized = true) => handler(new Request("https://fixture.invalid", {
      method: "POST", headers: authorized ? { Authorization: "Bearer fixture" } : {}, body: JSON.stringify(body),
    }));
    assert.equal((await invoke({ case_id: "headache" }, false)).status, 401);
    assert.equal((await invoke({ case_id: "headache" })).status, 403);
    role = "doctor";
    assert.equal((await invoke({ case_id: "headache", description: "arbitrary" })).status, 400);
    assert.equal(completions, 0);
    const result = await invoke({ case_id: "headache" });
    assert.equal(result.status, 200);
    assert.equal((await result.json()).question, "إيش لاحظت مع وجع الراس وقتها؟");
    assert.equal(completions, 1);
  } finally {
    Deno.serve = originalServe;
    globalThis.fetch = originalFetch;
    for (const [key, value] of Object.entries(previousSettings)) {
      if (value === undefined) Deno.env.delete(key);
      else Deno.env.set(key, value);
    }
  }
});
