import assert from "node:assert/strict";
import { requestGemini, readGeminiResponse } from "./gemini.mjs";

Deno.test("Gemini translates synthetic interview messages and keeps the key in a header", async () => {
  let request;
  const mock = async (url, init) => {
    request = new Request(url, init);
    return Response.json({
      candidates: [{ content: { parts: [{ text: "hidden", thought: true }, { text: '{"stop":true}' }] } }],
      usageMetadata: { totalTokenCount: 25 },
    });
  };
  const response = await requestGemini("fixture-key", "gemini-3.1-flash-lite", [
    { role: "system", content: "Synthetic fixture" }, { role: "user", content: "First answer" },
    { role: "assistant", content: "{}" }, { role: "user", content: "Try again" },
  ], true, mock);
  const body = await request.json();
  assert.equal(request.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent");
  assert.equal(request.headers.get("x-goog-api-key"), "fixture-key");
  assert.deepEqual(body.systemInstruction.parts, [{ text: "Synthetic fixture" }]);
  assert.deepEqual(body.contents.map((entry) => entry.role), ["user", "model", "user"]);
  assert.equal(body.generationConfig.responseMimeType, "application/json");
  assert.deepEqual(await readGeminiResponse(response), { text: '{"stop":true}', tokens: 25 });
});

Deno.test("Gemini blocked responses cannot produce interview text", async () => {
  assert.deepEqual(await readGeminiResponse(Response.json({ promptFeedback: { blockReason: "SAFETY" } })), { text: "", tokens: 0 });
});
