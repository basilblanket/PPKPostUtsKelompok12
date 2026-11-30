const { HttpsError } = require("firebase-functions/v2/https");
function fail(code, message) {
  throw new HttpsError(code, message);
}
function distance(a, b) {
  const r = Math.PI / 180,
    dlat = (b.latitude - a.latitude) * r,
    dlon = (b.longitude - a.longitude) * r;
  const h =
    Math.sin(dlat / 2) ** 2 +
    Math.cos(a.latitude * r) *
      Math.cos(b.latitude * r) *
      Math.sin(dlon / 2) ** 2;
  return 6371000 * 2 * Math.asin(Math.sqrt(Math.min(1, h)));
}
function validateLocation(p, lab, now = Date.now()) {
  if (
    !p ||
    !Number.isFinite(p.latitude) ||
    Math.abs(p.latitude) > 90 ||
    !Number.isFinite(p.longitude) ||
    Math.abs(p.longitude) > 180 ||
    !Number.isFinite(p.accuracy) ||
    p.accuracy < 0 ||
    !Number.isFinite(p.timestamp)
  )
    fail("invalid-argument", "Koordinat perangkat tidak valid.");
  if (p.mocked === true)
    fail(
      "failed-precondition",
      "Lokasi simulasi tidak dapat digunakan untuk presensi.",
    );
  if (now - p.timestamp > 60000 || p.timestamp > now + 10000)
    fail("failed-precondition", "Lokasi kedaluwarsa. Periksa lokasi kembali.");
  if (
    !lab ||
    lab.archived ||
    !Number.isFinite(lab.latitude) ||
    !Number.isFinite(lab.longitude) ||
    !Number.isFinite(lab.radius)
  )
    fail("failed-precondition", "Lokasi laboratorium belum tersedia.");
  if (p.accuracy > Math.min(lab.radius, 100))
    fail(
      "failed-precondition",
      "Akurasi lokasi belum cukup. Aktifkan lokasi presisi dan coba di area terbuka.",
    );
  const meters = distance(p, lab);
  if (meters > lab.radius)
    fail(
      "failed-precondition",
      `Anda berada di luar radius laboratorium (${Math.round(meters)} m; radius ${lab.radius} m).`,
    );
  return Math.round(meters);
}
function checkAttendance(user, cls, session, profile, existing) {
  if (!user) fail("unauthenticated", "Silakan masuk kembali.");
  if (
    user.token.asisten ||
    user.token.aslab ||
    !cls ||
    cls.archived ||
    !cls.members.includes(user.uid)
  )
    fail("permission-denied", "Anda bukan praktikan kelas ini.");
  if (!session || session.status !== "terbuka")
    fail(
      "failed-precondition",
      "Sesi presensi belum dibuka atau sudah ditutup.",
    );
  if (!profile?.name)
    fail("failed-precondition", "Lengkapi profil terlebih dahulu.");
  if (existing)
    fail(
      "already-exists",
      "Presensi atau pengajuan izin sudah tercatat untuk sesi ini.",
    );
}
function validId(id) {
  if (typeof id !== "string" || !id || id.length > 150 || id.includes("/"))
    fail("invalid-argument", "ID data tidak valid.");
  return id;
}
// Sprint 4: Aslab mengelola laboratorium miliknya; Asprak mengelola sesi
// laboratorium yang menugaskannya (atau kelas lama yang ia buat).
function isManager(token, uid, cls) {
  return !!(token?.aslab && cls && cls.owner === uid && !cls.archived);
}
function isAsprak(token, uid, cls) {
  return !!(
    token?.asisten &&
    cls &&
    !cls.archived &&
    (cls.owner === uid || (cls.aspraks || []).includes(uid))
  );
}
function canManageSessions(token, uid, cls) {
  return isManager(token, uid, cls) || isAsprak(token, uid, cls);
}
const DEFAULT_GRACE_MINUTES = 15,
  DEFAULT_FINE = 10000;
function policy(cls) {
  const grace = Number(cls?.graceMinutes),
    fine = Number(cls?.fineAmount);
  return {
    graceMinutes:
      Number.isInteger(grace) && grace >= 0 && grace <= 240
        ? grace
        : DEFAULT_GRACE_MINUTES,
    fineAmount:
      Number.isInteger(fine) && fine >= 0 && fine <= 1000000
        ? fine
        : DEFAULT_FINE,
  };
}
// Tepat waktu bila presensi <= mulai sesi + grace period (inklusif).
function lateness(startMillis, attendMillis, graceMinutes) {
  if (!Number.isFinite(startMillis) || !Number.isFinite(attendMillis))
    fail("failed-precondition", "Waktu mulai sesi tidak valid.");
  const limit = startMillis + graceMinutes * 60000,
    late = attendMillis > limit;
  return {
    late,
    lateMinutes: late ? Math.ceil((attendMillis - limit) / 60000) : 0,
    status: late ? "terlambat" : "tepat waktu",
  };
}
// Lokasi acuan: koordinat laboratorium Sprint 4 pada kelas, lalu lokasi
// laboratorium fisik Sprint 3 yang dipilih untuk sesi.
function attendancePlace(cls, session, lab) {
  if (
    Number.isFinite(cls?.latitude) &&
    Number.isFinite(cls?.longitude) &&
    Number.isFinite(cls?.radius)
  )
    return {
      latitude: cls.latitude,
      longitude: cls.longitude,
      radius: session?.radius ?? cls.radius,
      archived: false,
    };
  return lab ? { ...lab, radius: session?.radius ?? lab.radius } : null;
}
function fineId(classId, sessionId, uid) {
  return `${classId}_${sessionId}_${uid}`;
}
// Tripay: HMAC-SHA256 dengan private key. Untuk membuat transaksi datanya
// merchant_code + merchant_ref + amount; untuk callback datanya raw JSON body.
function tripaySignature(data, privateKey) {
  return require("node:crypto")
    .createHmac("sha256", privateKey)
    .update(data)
    .digest("hex");
}
function safeEqual(a, b) {
  const x = Buffer.from(String(a)),
    y = Buffer.from(String(b));
  return x.length === y.length && require("node:crypto").timingSafeEqual(x, y);
}
function paymentStatus(tripayStatus) {
  if (tripayStatus === "PAID") return "success";
  if (["EXPIRED", "FAILED", "REFUND"].includes(tripayStatus)) return "failed";
  return "pending";
}
module.exports = {
  distance,
  validateLocation,
  checkAttendance,
  validId,
  isManager,
  isAsprak,
  canManageSessions,
  policy,
  lateness,
  attendancePlace,
  fineId,
  tripaySignature,
  safeEqual,
  paymentStatus,
  DEFAULT_GRACE_MINUTES,
  DEFAULT_FINE,
  fail,
};
