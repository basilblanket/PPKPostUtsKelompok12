const crypto = require("node:crypto");
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore } = require("firebase-admin/firestore");
const { validId, canManageSessions, safeEqual } = require("./domain.cjs");

const region = "asia-southeast2";
const QR_TTL_MS = 30000;
const QR_TOLERANCE_MS = 5000;

function getQrSecret() {
  const secret = process.env.QR_SECRET;
  if (!secret || secret === "NONE") {
    throw new HttpsError(
      "failed-precondition",
      "Konfigurasi QR_SECRET di server belum diisi.",
    );
  }
  return secret;
}

function signQrToken(classId, sessionId, now = Date.now(), secret) {
  const c = validId(classId);
  const s = validId(sessionId);
  const key = secret !== undefined ? secret : getQrSecret();
  if (!key || key === "NONE") {
    throw new HttpsError(
      "failed-precondition",
      "Konfigurasi QR_SECRET di server belum diisi.",
    );
  }
  const issuedAt = Number.isFinite(now) ? now : Date.now();
  const expiresAt = issuedAt + QR_TTL_MS;
  const payload = `${c}.${s}.${expiresAt}`;
  const sig = crypto.createHmac("sha256", key).update(payload).digest("hex");
  return { token: `${payload}.${sig}`, expiresAt };
}

function verifyQrToken(token, classId, sessionId, now = Date.now(), secret) {
  const c = validId(classId);
  const s = validId(sessionId);
  const key = secret !== undefined ? secret : getQrSecret();
  if (!key || key === "NONE") {
    throw new HttpsError(
      "failed-precondition",
      "Konfigurasi QR_SECRET di server belum diisi.",
    );
  }
  if (typeof token !== "string" || !token || token.length > 512 || /\s/.test(token)) {
    throw new HttpsError("invalid-argument", "Format kode QR tidak valid.");
  }
  const lastDot = token.lastIndexOf(".");
  const prevDot = lastDot > 0 ? token.lastIndexOf(".", lastDot - 1) : -1;
  if (lastDot <= 0 || prevDot <= 0) {
    throw new HttpsError("invalid-argument", "Format kode QR tidak valid.");
  }
  const target = token.slice(0, prevDot);
  const expStr = token.slice(prevDot + 1, lastDot);
  const sig = token.slice(lastDot + 1);
  if (
    !target.includes(".") ||
    !/^\d+$/.test(expStr) ||
    !/^[0-9a-f]{64}$/i.test(sig)
  ) {
    throw new HttpsError("invalid-argument", "Format kode QR tidak valid.");
  }
  const expiresAt = Number(expStr);
  if (!Number.isSafeInteger(expiresAt) || expiresAt <= 0) {
    throw new HttpsError("invalid-argument", "Format kode QR tidak valid.");
  }
  if (target !== `${c}.${s}`) {
    throw new HttpsError(
      "failed-precondition",
      "Kode QR tidak cocok dengan kelas atau sesi ini.",
    );
  }
  const payload = `${c}.${s}.${expiresAt}`;
  const expected = crypto
    .createHmac("sha256", key)
    .update(payload)
    .digest("hex");
  if (!safeEqual(sig.toLowerCase(), expected)) {
    throw new HttpsError(
      "permission-denied",
      "Tanda tangan kode QR tidak valid.",
    );
  }
  const current = Number.isFinite(now) ? now : Date.now();
  if (current > expiresAt + QR_TOLERANCE_MS) {
    throw new HttpsError(
      "failed-precondition",
      "Kode QR sudah kedaluwarsa. Pindai ulang kode QR terbaru.",
    );
  }
  return { expiresAt };
}

exports.issueQrToken = onCall({ region }, async (req) => {
  if (!req.auth) {
    throw new HttpsError("unauthenticated", "Silakan masuk kembali.");
  }
  const c = validId(req.data?.classId);
  const s = validId(req.data?.sessionId);
  const db = getFirestore();
  const [cls, session] = await db.getAll(
    db.doc(`classes/${c}`),
    db.doc(`classes/${c}/sessions/${s}`),
  );
  if (!canManageSessions(req.auth.token, req.auth.uid, cls.data())) {
    throw new HttpsError(
      "permission-denied",
      "Hanya Asprak/Aslab laboratorium ini.",
    );
  }
  if (!session.exists || session.data()?.status !== "terbuka") {
    throw new HttpsError(
      "failed-precondition",
      "Sesi harus berstatus terbuka untuk menampilkan QR presensi.",
    );
  }
  return signQrToken(c, s);
});

exports.setQrMode = onCall({ region }, async (req) => {
  if (!req.auth) {
    throw new HttpsError("unauthenticated", "Silakan masuk kembali.");
  }
  const c = validId(req.data?.classId);
  const s = validId(req.data?.sessionId);
  if (typeof req.data?.enabled !== "boolean") {
    throw new HttpsError(
      "invalid-argument",
      "Status mode QR harus berupa boolean.",
    );
  }
  const enabled = req.data.enabled;
  const db = getFirestore();
  const sr = db.doc(`classes/${c}/sessions/${s}`);
  const [cls, session] = await db.getAll(db.doc(`classes/${c}`), sr);
  if (!canManageSessions(req.auth.token, req.auth.uid, cls.data())) {
    throw new HttpsError(
      "permission-denied",
      "Hanya Asprak/Aslab laboratorium ini.",
    );
  }
  if (!session.exists || session.data()?.status === "diarsipkan") {
    throw new HttpsError("not-found", "Sesi presensi tidak ditemukan.");
  }
  if (enabled && session.data()?.status !== "terbuka") {
    throw new HttpsError(
      "failed-precondition",
      "Sesi harus berstatus terbuka untuk mengaktifkan QR presensi.",
    );
  }
  await sr.update({ qrRequired: enabled });
  return { qrRequired: enabled };
});

exports.signQrToken = signQrToken;
exports.verifyQrToken = verifyQrToken;
exports.QR_TTL_MS = QR_TTL_MS;
exports.QR_TOLERANCE_MS = QR_TOLERANCE_MS;
