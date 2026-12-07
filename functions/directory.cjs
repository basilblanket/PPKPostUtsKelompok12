const { onDocumentWritten } = require("firebase-functions/v2/firestore");
const { getFirestore } = require("firebase-admin/firestore");
const { validId } = require("./domain.cjs");

const region = "asia-southeast2";

function pickSession(s) {
  if (!s) return null;
  return {
    title: s.title || "",
    at: s.at || null,
    status: s.status || "",
  };
}

function sameSession(a, b) {
  if (!a && !b) return true;
  if (!a || !b) return false;
  return (
    a.title === b.title &&
    a.status === b.status &&
    (a.at?.toMillis?.() ?? null) === (b.at?.toMillis?.() ?? null)
  );
}

function sameDirectory(a, b) {
  if (!a || !b) return false;
  return (
    a.title === b.title &&
    a.course === b.course &&
    a.location === b.location &&
    a.latitude === b.latitude &&
    a.longitude === b.longitude &&
    a.radius === b.radius &&
    a.archived === b.archived &&
    sameSession(a.currentSession, b.currentSession) &&
    sameSession(a.nextSession, b.nextSession)
  );
}

async function syncLabDirectory(classId) {
  const id = validId(classId);
  const db = getFirestore();
  const classRef = db.doc(`classes/${id}`);
  const dirRef = db.doc(`labDirectory/${id}`);
  const [clsSnap, dirSnap] = await Promise.all([classRef.get(), dirRef.get()]);
  if (!clsSnap.exists) {
    if (dirSnap.exists) await dirRef.delete();
    return;
  }
  const cls = clsSnap.data();
  const sessionsSnap = await classRef.collection("sessions").get();
  const now = Date.now();
  const active = sessionsSnap.docs
    .map((d) => d.data())
    .filter((s) => s.status !== "diarsipkan");
  const current =
    active
      .filter((s) => s.status === "terbuka")
      .sort((a, b) => (a.at?.toMillis?.() ?? 0) - (b.at?.toMillis?.() ?? 0))[0] ||
    null;
  const next =
    active
      .filter(
        (s) => s.status === "terjadwal" && (s.at?.toMillis?.() ?? 0) >= now,
      )
      .sort((a, b) => (a.at?.toMillis?.() ?? 0) - (b.at?.toMillis?.() ?? 0))[0] ||
    null;
  const payload = {
    title: cls.title || "",
    course: cls.course || "",
    location: cls.location || "",
    latitude: Number.isFinite(cls.latitude) ? cls.latitude : null,
    longitude: Number.isFinite(cls.longitude) ? cls.longitude : null,
    radius: Number.isFinite(cls.radius) ? cls.radius : null,
    archived: cls.archived === true,
    currentSession: pickSession(current),
    nextSession: pickSession(next),
  };
  if (dirSnap.exists && sameDirectory(dirSnap.data(), payload)) return;
  await dirRef.set(payload);
}

exports.syncLabDirectory = syncLabDirectory;
exports.labDirectoryOnClass = onDocumentWritten(
  { document: "classes/{c}", region },
  (event) => syncLabDirectory(event.params.c),
);
exports.labDirectoryOnSession = onDocumentWritten(
  { document: "classes/{c}/sessions/{s}", region },
  (event) => syncLabDirectory(event.params.c),
);
