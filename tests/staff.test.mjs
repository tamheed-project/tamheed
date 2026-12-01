import { test } from "node:test";
import assert from "node:assert/strict";
import { canRemoveStaff, generateTempPassword } from "../supabase/functions/_shared/staff.ts";

test("temp password: length, unambiguous alphabet, not repeated", () => {
  const seen = new Set();
  for (let i = 0; i < 200; i++) {
    const p = generateTempPassword();
    assert.equal(p.length, 12);
    assert.match(p, /^[a-km-np-zA-HJ-NP-Z2-9]+$/);
    assert.doesNotMatch(p, /[0O1lI]/);
    seen.add(p);
  }
  assert.equal(seen.size, 200);
  assert.equal(generateTempPassword(20).length, 20);
});

const doctor = { user_id: "d1", clinic_id: "c1", role: "doctor" };
test("doctor removes a receptionist of the same clinic only", () => {
  assert.equal(canRemoveStaff(doctor, { user_id: "r1", clinic_id: "c1", role: "reception" }), "ok");
  assert.equal(canRemoveStaff(doctor, { user_id: "r2", clinic_id: "c2", role: "reception" }), "not_found");
  assert.equal(canRemoveStaff(doctor, null), "not_found");
});

test("doctor cannot remove self or another doctor", () => {
  assert.equal(canRemoveStaff(doctor, doctor), "forbidden");
  assert.equal(canRemoveStaff(doctor, { user_id: "d2", clinic_id: "c1", role: "doctor" }), "forbidden");
});
