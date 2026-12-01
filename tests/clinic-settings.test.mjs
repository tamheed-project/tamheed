import { test } from "node:test";
import assert from "node:assert/strict";
import { parseClinicSettings } from "../apps/web/src/lib/clinicSettings.ts";

const base = { name: " عيادة الأمل ", phone: "01 234567", emergency_phone: "191", ai_notes: "  ", retention_days: "180" };

test("trims, coerces, and empties optional fields to null", () => {
  const r = parseClinicSettings(base);
  assert.equal(r.ok, true);
  assert.deepEqual(r.value, { name: "عيادة الأمل", phone: "01 234567", emergency_phone: "191", ai_notes: null, retention_days: 180 });
  assert.equal(parseClinicSettings({ ...base, phone: "" }).value.phone, null);
});

test("accepts international phone and keeps notes", () => {
  const r = parseClinicSettings({ ...base, phone: "+967 771-234-567", ai_notes: "العيادة باطنية" });
  assert.equal(r.value.phone, "+967 771-234-567");
  assert.equal(r.value.ai_notes, "العيادة باطنية");
});

test("rejects bad fields and names the first one", () => {
  assert.deepEqual(parseClinicSettings({ ...base, name: "ع" }), { ok: false, field: "name" });
  assert.deepEqual(parseClinicSettings({ ...base, phone: "abc" }), { ok: false, field: "phone" });
  assert.deepEqual(parseClinicSettings({ ...base, emergency_phone: "" }), { ok: false, field: "emergency_phone" });
  assert.deepEqual(parseClinicSettings({ ...base, ai_notes: "x".repeat(1001) }), { ok: false, field: "ai_notes" });
});

test("retention must be a whole number between 7 and 3650 days", () => {
  for (const bad of ["6", "3651", "30.5", "abc"]) {
    assert.deepEqual(parseClinicSettings({ ...base, retention_days: bad }), { ok: false, field: "retention_days" }, bad);
  }
  assert.equal(parseClinicSettings({ ...base, retention_days: 7 }).value.retention_days, 7);
});
