import assert from "node:assert/strict";
import { test } from "node:test";
import { patientLink } from "../apps/web/src/lib/patient-link.ts";

test("patient links use the configured site from previews and keep the current site otherwise", () => {
  const production = "https://tamheed-a63t.netlify.app";
  const preview = "https://deploy-preview-8--tamheed-a63t.netlify.app";
  assert.equal(patientLink("opaque_token-1", preview, production), `${production}/i/opaque_token-1`);
  assert.equal(patientLink("opaque_token-1", "http://localhost:5173"), "http://localhost:5173/i/opaque_token-1");
  assert.equal(patientLink("a/b?c#d", preview, production), `${production}/i/a%2Fb%3Fc%23d`);
});
