import test from "node:test";
import assert from "node:assert/strict";
import {
  ADMIN_REGISTER_AUTH_CODE,
  INVITER_DEFAULT_AUTH_CODE,
  validateAdminRegisterAuthCode,
} from "./adminAuth";

test("admin registration requires KSW2026 while inviter code remains 100PRAYER", () => {
  assert.equal(ADMIN_REGISTER_AUTH_CODE, "KSW2026");
  assert.equal(INVITER_DEFAULT_AUTH_CODE, "100PRAYER");

  assert.equal(validateAdminRegisterAuthCode("KSW2026"), true);
  assert.equal(validateAdminRegisterAuthCode("  KSW2026  "), true);
  assert.equal(validateAdminRegisterAuthCode("100PRAYER"), false);
  assert.equal(validateAdminRegisterAuthCode("ksw2026"), false);
  assert.equal(validateAdminRegisterAuthCode(""), false);
});
