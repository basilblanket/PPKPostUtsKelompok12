const { test } = require("node:test");
const assert = require("node:assert/strict");
const {
  validateLocation,
  distance,
  checkAttendance,
} = require("../functions/domain.cjs");
const now = Date.now(),
  lab = { latitude: -7, longitude: 110, radius: 100, archived: false },
  p = { latitude: -7, longitude: 110, accuracy: 5, timestamp: now };
test("radius and valid coordinates", () => {
  assert.equal(validateLocation(p, lab, now), 0);
  assert.ok(distance(p, { latitude: -7.01, longitude: 110 }) > 1000);
  assert.throws(
    () => validateLocation({ ...p, latitude: -7.01 }, lab, now),
    /luar radius/,
  );
});
test("stale, inaccurate, mocked and invalid location rejected", () => {
  for (const patch of [
    { timestamp: now - 61000 },
    { accuracy: 101 },
    { mocked: true },
    { latitude: NaN },
    { latitude: 91 },
    { timestamp: now + 11000 },
  ])
    assert.throws(() => validateLocation({ ...p, ...patch }, lab, now));
  assert.throws(() => validateLocation(p, { ...lab, archived: true }, now));
});
test("identity, membership, session and duplicates checked", () => {
  const u = { uid: "p", token: {} },
    c = { members: ["p"], archived: false },
    s = { status: "terbuka" },
    profile = { name: "Putri" };
  assert.doesNotThrow(() => checkAttendance(u, c, s, profile, false));
  for (const args of [
    [null, c, s, profile, false],
    [{ uid: "x", token: {} }, c, s, profile, false],
    [u, c, { status: "ditutup" }, profile, false],
    [u, c, s, profile, true],
    [{ uid: "p", token: { asisten: true } }, c, s, profile, false],
  ])
    assert.throws(() => checkAttendance(...args));
});

const {
  lateness,
  policy,
  attendancePlace,
  fineId,
  tripaySignature,
  safeEqual,
  paymentStatus,
  canManageSessions,
} = require("../functions/domain.cjs");
test("grace period: tepat pada batas toleransi masih tepat waktu", () => {
  const start = Date.UTC(2026, 10, 30, 1, 0);
  assert.equal(lateness(start, start - 60000, 15).status, "tepat waktu");
  assert.equal(lateness(start, start + 15 * 60000, 15).late, false);
  const late = lateness(start, start + 15 * 60000 + 1000, 15);
  assert.equal(late.late, true);
  assert.equal(late.lateMinutes, 1);
  assert.equal(lateness(start, start + 40 * 60000, 15).lateMinutes, 25);
  assert.throws(() => lateness(undefined, start, 15));
});
test("kebijakan default dan nilai tidak valid", () => {
  assert.deepEqual(policy({}), { graceMinutes: 15, fineAmount: 10000 });
  assert.deepEqual(policy({ graceMinutes: 5, fineAmount: 2500 }), {
    graceMinutes: 5,
    fineAmount: 2500,
  });
  assert.deepEqual(policy({ graceMinutes: -1, fineAmount: 1.5 }), {
    graceMinutes: 15,
    fineAmount: 10000,
  });
});
test("satu tagihan per kejadian: ID deterministik", () => {
  assert.equal(fineId("c", "s", "u"), fineId("c", "s", "u"));
  assert.notEqual(fineId("c", "s", "u"), fineId("c", "s2", "u"));
});
test("lokasi lab Sprint 4 diprioritaskan, abaikan session.radius, fallback lokasi fisik", () => {
  const cls = { latitude: -7, longitude: 110, radius: 50 };
  assert.equal(attendancePlace(cls, {}, null).radius, 50);
  assert.equal(attendancePlace(cls, { radius: 80 }, null).radius, 50);
  assert.equal(
    attendancePlace({}, { radius: 80 }, { latitude: 1, longitude: 2, radius: 30 })
      .radius,
    30,
  );
  assert.equal(
    attendancePlace({}, {}, { latitude: 1, longitude: 2, radius: 30 }).latitude,
    1,
  );
  assert.equal(attendancePlace({}, {}, null), null);
});
test("signature Tripay HMAC-SHA256 dan pemetaan status", () => {
  assert.equal(
    tripaySignature("The quick brown fox jumps over the lazy dog", "key"),
    "f7bc83f430538424b13298e6aa6fb143ef4d59a14946175997479dbc2d1a3cd8",
  );
  const sig = tripaySignature("T0001DENDA-110000", "priv");
  assert.ok(safeEqual(sig, tripaySignature("T0001DENDA-110000", "priv")));
  assert.ok(!safeEqual(sig, tripaySignature("T0001DENDA-110000", "lain")));
  assert.ok(!safeEqual(sig, "pendek"));
  assert.equal(paymentStatus("PAID"), "success");
  assert.equal(paymentStatus("UNPAID"), "pending");
  for (const s of ["EXPIRED", "FAILED", "REFUND"])
    assert.equal(paymentStatus(s), "failed");
});
test("peran: Aslab pemilik dan Asprak yang ditugaskan", () => {
  const cls = { owner: "lab", aspraks: ["ap"], members: [], archived: false };
  assert.ok(canManageSessions({ aslab: true }, "lab", cls));
  assert.ok(canManageSessions({ asisten: true }, "ap", cls));
  assert.ok(!canManageSessions({ asisten: true }, "lain", cls));
  assert.ok(!canManageSessions({}, "ap", cls));
  assert.ok(!canManageSessions({ aslab: true }, "lain", cls));
  assert.ok(!canManageSessions({ aslab: true }, "lab", { ...cls, archived: true }));
});

const {
  signQrToken,
  verifyQrToken,
  QR_TTL_MS,
  QR_TOLERANCE_MS,
} = require("../functions/qr.cjs");

test("QR token: pembuatan dan verifikasi valid (termasuk toleransi jam)", () => {
  const secret = "test-qr-secret-0123456789abcdef";
  const t0 = 1700000000000;
  const { token, expiresAt } = signQrToken("cls1", "ses1", t0, secret);
  assert.equal(expiresAt, t0 + QR_TTL_MS);
  assert.deepEqual(verifyQrToken(token, "cls1", "ses1", t0 + 10000, secret), {
    expiresAt,
  });
  assert.deepEqual(
    verifyQrToken(token, "cls1", "ses1", expiresAt + QR_TOLERANCE_MS, secret),
    { expiresAt },
  );
});

test("QR token: kedaluwarsa ditolak", () => {
  const secret = "test-qr-secret-0123456789abcdef";
  const t0 = 1700000000000;
  const { token, expiresAt } = signQrToken("cls1", "ses1", t0, secret);
  assert.throws(
    () =>
      verifyQrToken(
        token,
        "cls1",
        "ses1",
        expiresAt + QR_TOLERANCE_MS + 1,
        secret,
      ),
    /kedaluwarsa/,
  );
});

test("QR token: kelas atau sesi salah ditolak", () => {
  const secret = "test-qr-secret-0123456789abcdef";
  const t0 = 1700000000000;
  const { token } = signQrToken("cls1", "ses1", t0, secret);
  assert.throws(
    () => verifyQrToken(token, "cls2", "ses1", t0, secret),
    /kelas atau sesi/,
  );
  assert.throws(
    () => verifyQrToken(token, "cls1", "ses2", t0, secret),
    /kelas atau sesi/,
  );
});

test("QR token: tanda tangan dirusak, rahasia salah, atau format salah ditolak", () => {
  const secret = "test-qr-secret-0123456789abcdef";
  const t0 = 1700000000000;
  const { token } = signQrToken("cls1", "ses1", t0, secret);
  const last = token.slice(-1) === "a" ? "b" : "a";
  const tampered = token.slice(0, -1) + last;
  assert.throws(
    () => verifyQrToken(tampered, "cls1", "ses1", t0, secret),
    /Tanda tangan/,
  );
  assert.throws(
    () => verifyQrToken(token, "cls1", "ses1", t0, "rahasia-lain"),
    /Tanda tangan/,
  );
  for (const bad of [
    "",
    null,
    "bukan-token",
    "cls1.ses1.123",
    "cls1.ses1.abc." + "0".repeat(64),
    "cls1.ses1.1700000030000.pendek",
  ]) {
    assert.throws(
      () => verifyQrToken(bad, "cls1", "ses1", t0, secret),
      /Format/,
    );
  }
  assert.throws(() => signQrToken("cls1", "ses1", t0, ""), /QR_SECRET/);
});
