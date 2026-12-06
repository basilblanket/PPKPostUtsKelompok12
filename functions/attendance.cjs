const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const {
  checkAttendance,
  validateLocation,
  validId,
  canManageSessions,
  policy,
  lateness,
  attendancePlace,
  fineId,
} = require("./domain.cjs");
const { enqueue } = require("./notify.cjs");
const { verifyQrToken } = require("./qr.cjs");
const region = "asia-southeast2";

// Membuat catatan hadir + (jika terlambat) tepat satu tagihan denda di dalam
// transaksi yang sama. ID tagihan deterministik sehingga satu kejadian
// keterlambatan hanya menghasilkan satu tagihan.
function writeAttendance(tx, db, { c, s, uid, cls, session, name, extra }) {
  const rr = db.doc(`classes/${c}/sessions/${s}/records/${uid}`);
  const { graceMinutes, fineAmount } = policy(cls);
  const start = session.at?.toMillis?.();
  const timing = lateness(start, Date.now(), graceMinutes);
  const billed = timing.late && fineAmount > 0;
  const id = fineId(c, s, uid);
  tx.create(rr, {
    kind: "hadir",
    name,
    created: FieldValue.serverTimestamp(),
    attendance: timing.status,
    late: timing.late,
    lateMinutes: timing.lateMinutes,
    graceMinutes,
    ...(billed ? { fineId: id } : {}),
    ...extra,
  });
  if (billed)
    tx.create(db.doc(`fines/${id}`), {
      uid,
      name,
      manager: cls.owner,
      classId: c,
      classTitle: cls.title,
      course: cls.course || "",
      sessionId: s,
      sessionTitle: session.title,
      sessionAt: session.at,
      recordPath: rr.path,
      lateMinutes: timing.lateMinutes,
      graceMinutes,
      amount: fineAmount,
      status: "belum dibayar",
      created: FieldValue.serverTimestamp(),
    });
  return { ...timing, fine: billed ? { id, amount: fineAmount } : null };
}

async function notifyFine(result, uid, c, s, session, cls) {
  if (!result.fine) return;
  await enqueue(
    { id: "fine:" + result.fine.id },
    [uid],
    "Tagihan denda keterlambatan",
    `${session.title} · ${cls.title}: terlambat ${result.lateMinutes} menit. Denda Rp${result.fine.amount.toLocaleString("id-ID")}.`,
    c,
    s,
  ).catch((e) => console.error("Notifikasi denda gagal:", e.message));
}

exports.attendSession = onCall({ region }, async (req) => {
  const c = validId(req.data?.classId),
    s = validId(req.data?.sessionId);
  checkAuth(req);
  const db = getFirestore(),
    cr = db.doc(`classes/${c}`),
    sr = cr.collection("sessions").doc(s),
    rr = sr.collection("records").doc(req.auth.uid);
  const out = await db.runTransaction(async (tx) => {
    const [cls, session, profile, record] = await tx.getAll(
      cr,
      sr,
      db.doc(`profiles/${req.auth.uid}`),
      rr,
    );
    checkAttendance(
      req.auth,
      cls.data(),
      session.data(),
      profile.data(),
      record.exists,
    );
    if (session.data().qrRequired === true) {
      if (!req.data?.qrToken) {
        throw new HttpsError(
          "failed-precondition",
          "Sesi ini mewajibkan kode QR. Pindai atau tempel kode QR terlebih dahulu.",
        );
      }
      verifyQrToken(req.data.qrToken, c, s, Date.now());
    }
    const labId = session.data().labId;
    const lab = labId
      ? (await tx.get(db.doc(`labs/${validId(labId)}`))).data()
      : null;
    const meters = validateLocation(
      req.data.location,
      attendancePlace(cls.data(), session.data(), lab),
    );
    const result = writeAttendance(tx, db, {
      c,
      s,
      uid: req.auth.uid,
      cls: cls.data(),
      session: session.data(),
      name: profile.data().name,
      extra: {
        location: {
          latitude: req.data.location.latitude,
          longitude: req.data.location.longitude,
          accuracy: req.data.location.accuracy,
        },
        distance: meters,
        ...(labId ? { labId } : {}),
        ...(session.data().qrRequired === true ? { qrVerified: true } : {}),
      },
    });
    return { result, cls: cls.data(), session: session.data(), meters };
  });
  await notifyFine(out.result, req.auth.uid, c, s, out.session, out.cls);
  return {
    distance: out.meters,
    attendance: out.result.status,
    lateMinutes: out.result.lateMinutes,
    fine: out.result.fine,
  };
});

// Asprak/Aslab mencatat kehadiran praktikan secara manual (misalnya GPS
// perangkat bermasalah). Aturan keterlambatan dan denda tetap berlaku.
exports.manualAttendance = onCall({ region }, async (req) => {
  checkAuth(req);
  const c = validId(req.data?.classId),
    s = validId(req.data?.sessionId),
    uid = validId(req.data?.uid);
  const db = getFirestore(),
    cr = db.doc(`classes/${c}`),
    sr = cr.collection("sessions").doc(s);
  const out = await db.runTransaction(async (tx) => {
    const [cls, session, profile, record] = await tx.getAll(
      cr,
      sr,
      db.doc(`profiles/${uid}`),
      sr.collection("records").doc(uid),
    );
    if (!canManageSessions(req.auth.token, req.auth.uid, cls.data()))
      throw new HttpsError(
        "permission-denied",
        "Hanya Asprak/Aslab laboratorium ini.",
      );
    if (!cls.data().members.includes(uid))
      throw new HttpsError(
        "failed-precondition",
        "Praktikan bukan anggota lab ini.",
      );
    if (session.data()?.status !== "terbuka")
      throw new HttpsError("failed-precondition", "Sesi belum dibuka.");
    if (record.exists)
      throw new HttpsError(
        "already-exists",
        "Presensi atau izin sudah tercatat.",
      );
    if (!profile.data()?.name)
      throw new HttpsError("failed-precondition", "Profil praktikan kosong.");
    const result = writeAttendance(tx, db, {
      c,
      s,
      uid,
      cls: cls.data(),
      session: session.data(),
      name: profile.data().name,
      extra: { manual: true, recordedBy: req.auth.uid },
    });
    return { result, cls: cls.data(), session: session.data() };
  });
  await notifyFine(out.result, uid, c, s, out.session, out.cls);
  return { attendance: out.result.status, fine: out.result.fine };
});

function checkAuth(req) {
  if (!req.auth) throw new HttpsError("unauthenticated", "Silakan masuk.");
}
