import { test } from "node:test";
import assert from "node:assert/strict";
import { checkNewPassword, mustChangePassword } from "../apps/web/src/lib/password.ts";

test("new password rules", () => {
  assert.equal(checkNewPassword("short1", "short1"), "too_short");
  assert.equal(checkNewPassword("1234567890", "1234567890"), "only_digits");
  assert.equal(checkNewPassword("a".repeat(73), "a".repeat(73)), "too_long");
  assert.equal(checkNewPassword("ح".repeat(40), "ح".repeat(40)), "too_long"); // 80 بايت
  assert.equal(checkNewPassword("good-pass-123", "good-pass-124"), "mismatch");
  assert.equal(checkNewPassword("good-pass-123", "good-pass-123"), null);
  assert.equal(checkNewPassword("كلمة سر طويلة", "كلمة سر طويلة"), null);
});

test("must change flag is strict true only", () => {
  assert.equal(mustChangePassword({ must_change_password: true }), true);
  assert.equal(mustChangePassword({ must_change_password: "true" }), false);
  assert.equal(mustChangePassword({}), false);
  assert.equal(mustChangePassword(undefined), false);
});
