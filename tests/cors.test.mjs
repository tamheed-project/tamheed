import { test } from "node:test";
import assert from "node:assert/strict";
import { allowOriginFor, parseAllowedOrigins } from "../supabase/functions/_shared/cors.ts";

test("parseAllowedOrigins", () => {
  assert.deepEqual(parseAllowedOrigins("http://localhost:5173, http://localhost:5174/"), ["http://localhost:5173", "http://localhost:5174"]);
  assert.deepEqual(parseAllowedOrigins(""), ["*"]);
  assert.deepEqual(parseAllowedOrigins(undefined), ["*"]);
});

test("allowOriginFor echoes only listed origins", () => {
  const list = ["http://localhost:5173", "http://localhost:5174"];
  assert.equal(allowOriginFor("http://localhost:5174", list), "http://localhost:5174");
  assert.equal(allowOriginFor("http://localhost:5173/", list), "http://localhost:5173");
  assert.equal(allowOriginFor("https://evil.example", list), null);
  assert.equal(allowOriginFor(null, list), null);
  assert.equal(allowOriginFor("https://any.example", ["*"]), "*");
});
