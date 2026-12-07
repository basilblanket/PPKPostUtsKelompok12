import { test } from "node:test";
import assert from "node:assert/strict";
import {
  hasPasswordLogin,
  validateNewPassword,
  validatePasswordChange,
  passwordErrorMessage,
} from "../src/password.js";

test("hasPasswordLogin: mendeteksi provider password dengan benar", () => {
  assert.equal(hasPasswordLogin(null), false);
  assert.equal(hasPasswordLogin({}), false);
  assert.equal(hasPasswordLogin({ providerData: [] }), false);
  assert.equal(
    hasPasswordLogin({ providerData: [{ providerId: "google.com" }] }),
    false,
  );
  assert.equal(
    hasPasswordLogin({
      providerData: [{ providerId: "google.com" }, { providerId: "password" }],
    }),
    true,
  );
});

test("validateNewPassword: panjang 6-128 dan konfirmasi sama", () => {
  assert.doesNotThrow(() => validateNewPassword("Rahasia1", "Rahasia1"));
  assert.doesNotThrow(() => validateNewPassword("123456", "123456"));
  assert.doesNotThrow(() =>
    validateNewPassword("a".repeat(128), "a".repeat(128)),
  );
  assert.throws(() => validateNewPassword("", ""), /minimal 6/);
  assert.throws(() => validateNewPassword("12345", "12345"), /minimal 6/);
  assert.throws(
    () => validateNewPassword("a".repeat(129), "a".repeat(129)),
    /maksimal 128/,
  );
  assert.throws(() => validateNewPassword("Rahasia1", "Rahasia2"), /sama/);
});

test("validatePasswordChange: wajib password lama, validasi baru, dan harus berbeda", () => {
  assert.doesNotThrow(() =>
    validatePasswordChange("Lama123", "Baru123", "Baru123"),
  );
  assert.throws(
    () => validatePasswordChange("", "Baru123", "Baru123"),
    /saat ini/,
  );
  assert.throws(
    () => validatePasswordChange("Lama123", "123", "123"),
    /minimal 6/,
  );
  assert.throws(
    () => validatePasswordChange("Lama123", "Baru123", "Salah123"),
    /sama/,
  );
  assert.throws(
    () => validatePasswordChange("Sama123", "Sama123", "Sama123"),
    /berbeda/,
  );
});

test("passwordErrorMessage: memetakan seluruh kode error Firebase ke bahasa Indonesia", () => {
  assert.match(
    passwordErrorMessage({ code: "auth/operation-not-allowed" }),
    /Firebase Console/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/weak-password" }),
    /lemah/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/provider-already-linked" }),
    /sudah/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/email-already-in-use" }),
    /Email/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/credential-already-in-use" }),
    /Kredensial/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/requires-recent-login" }),
    /terlalu lama|Masuk ulang/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/popup-blocked" }),
    /Pop-up/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/popup-closed-by-user" }),
    /ditutup/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/cancelled-popup-request" }),
    /dibatalkan/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/network-request-failed" }),
    /koneksi/,
  );
  assert.match(
    passwordErrorMessage({ code: "auth/too-many-requests" }),
    /Terlalu banyak/,
  );
  assert.equal(
    passwordErrorMessage({ code: "auth/wrong-password" }),
    "Kata sandi saat ini salah.",
  );
  assert.equal(
    passwordErrorMessage({ code: "auth/invalid-credential" }),
    "Kata sandi saat ini salah.",
  );
  assert.equal(passwordErrorMessage({ message: "Pesan lain" }), "Pesan lain");
});
