import test from "node:test";
import assert from "node:assert/strict";
import { isRecoveryCallback } from "../src/recovery-route.mjs";

test("detecta el callback de restablecimiento de contraseña de Supabase", () => {
  assert.equal(
    isRecoveryCallback("#access_token=opaque-token&type=recovery&token_type=bearer"),
    true
  );
});

test("dirige los errores de OTP al cliente de autenticación para mostrarlos", () => {
  assert.equal(
    isRecoveryCallback("#error=access_denied&error_code=otp_expired"),
    true
  );
});

test("no intercepta sesiones normales ni fragmentos ajenos a recuperación", () => {
  assert.equal(isRecoveryCallback("#access_token=ordinary-session"), false);
  assert.equal(isRecoveryCallback("#type=signup"), false);
  assert.equal(isRecoveryCallback(""), false);
  assert.equal(isRecoveryCallback(null), false);
});

