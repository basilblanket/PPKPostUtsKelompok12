import { createRequire } from "node:module";
import assert from "node:assert/strict";
import { initializeApp, deleteApp } from "firebase/app";
import {
  getAuth,
  connectAuthEmulator,
  createUserWithEmailAndPassword,
} from "firebase/auth";
import {
  getFirestore,
  connectFirestoreEmulator,
  doc,
  setDoc,
  updateDoc,
  getDoc,
  serverTimestamp,
  Timestamp,
  onSnapshot,
  collection,
} from "firebase/firestore";
import {
  getFunctions,
  connectFunctionsEmulator,
  httpsCallable,
} from "firebase/functions";
const require = createRequire(
  new URL("../functions/index.js", import.meta.url),
);
const { initializeApp: adminInit } = require("firebase-admin/app"),
  { getAuth: adminAuth } = require("firebase-admin/auth");
adminInit({ projectId: "demo-sprint3" });
const apps = [];
let localServer;
if (process.env.TEST_LOCAL_BACKEND === "1") {
  const { spawn } = await import("node:child_process");
  localServer = spawn(process.execPath, ["functions/local.cjs"], {
    env: {
      ...process.env,
      FIREBASE_PROJECT_ID: "demo-sprint3",
      BACKEND_PORT: "18492",
      AI_URL: "https://example.invalid",
      AI_TOKEN: "NONE",
      QR_SECRET: process.env.QR_SECRET || "test-qr-secret-sprint3",
    },
    stdio: ["ignore", "pipe", "pipe"],
  });
  await new Promise((resolve, reject) => {
    const timeout = setTimeout(
      () => reject(Error("Backend startup timeout")),
      20000,
    );
    localServer.stdout.on("data", (b) => {
      if (b.toString().includes("Backend siap")) {
        clearTimeout(timeout);
        resolve();
      }
    });
    localServer.on("exit", (code) => {
      clearTimeout(timeout);
      reject(Error("Backend exited " + code));
    });
    localServer.stderr.on("data", (b) => process.stderr.write(b));
  });
}
async function client(name, role = "praktikan") {
  const app = initializeApp(
    { projectId: "demo-sprint3", apiKey: "fake", appId: "demo" },
    name,
  );
  apps.push(app);
  const auth = getAuth(app);
  connectAuthEmulator(auth, "http://127.0.0.1:18490", {
    disableWarnings: true,
  });
  const u = (
    await createUserWithEmailAndPassword(
      auth,
      name + "@demo.test",
      "Praktikum123",
    )
  ).user;
  if (role === true || role === "aslab") {
    // Sprint 4: pembuat lab & pengelola distribusi adalah Aslab.
    await adminAuth().setCustomUserClaims(u.uid, { aslab: true });
    await u.getIdToken(true);
  } else if (role === "asprak") {
    await adminAuth().setCustomUserClaims(u.uid, { asisten: true });
    await u.getIdToken(true);
  }
  const db = getFirestore(app);
  connectFirestoreEmulator(db, "127.0.0.1", 18480);
  const f = getFunctions(app, "asia-southeast2");
  connectFunctionsEmulator(f, "127.0.0.1", 18491);
  await setDoc(doc(db, "profiles", u.uid), { name });
  const call =
    process.env.TEST_LOCAL_BACKEND === "1"
      ? async (fn, data) => {
          const r = await fetch("http://127.0.0.1:18492/" + fn, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: "Bearer " + (await u.getIdToken()),
            },
            body: JSON.stringify(data),
          });
          const result = await r.json();
          if (result.error) throw Error(result.error.message);
          return result.result;
        }
      : (fn, data) => httpsCallable(f, fn)(data).then((r) => r.data);
  return {
    u,
    db,
    call,
    attend: (data) => call("attendSession", data),
  };
}
async function waitFor(ref, predicate) {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      off();
      reject(Error("Listener timeout"));
    }, 40000);
    const off = onSnapshot(
      ref,
      (s) => {
        if (predicate(s)) {
          clearTimeout(timer);
          off();
          resolve(s);
        }
      },
      (e) => {
        clearTimeout(timer);
        reject(e);
      },
    );
  });
}
try {
  const a = await client("assistant", "aslab"),
    ap = await client("asprak", "asprak"),
    p = await client("student"),
    q = await client("outsider");
  const lab = {
    title: "Lab test",
    owner: a.u.uid,
    latitude: -7,
    longitude: 110,
    radius: 100,
    archived: false,
  };
  await setDoc(doc(a.db, "labs/lab"), lab);
  await setDoc(doc(a.db, "classes/c"), {
    title: "Kelas test",
    owner: a.u.uid,
    members: [],
    archived: false,
  });
  await a.call("updateRoster", {
    action: "addMember",
    classId: "c",
    uid: p.u.uid,
  });
  const s = "classes/c/sessions/s";
  await setDoc(doc(a.db, s), {
    title: "Praktikum test",
    at: Timestamp.now(),
    status: "terjadwal",
    labId: "lab",
  });
  const payload = () => ({
    classId: "c",
    sessionId: "s",
    location: {
      latitude: -7,
      longitude: 110,
      accuracy: 5,
      timestamp: Date.now(),
    },
  });
  await assert.rejects(p.attend(payload()), /ditutup|dibuka/);
  await updateDoc(doc(a.db, s), { status: "terbuka" });
  await assert.rejects(q.attend(payload()), /bukan praktikan/);
  await assert.rejects(
    p.attend({
      ...payload(),
      location: { ...payload().location, latitude: -7.1 },
    }),
    /luar radius/,
  );
  await assert.rejects(
    p.attend({
      ...payload(),
      location: { ...payload().location, timestamp: Date.now() - 120000 },
    }),
    /kedaluwarsa/,
  );
  await assert.rejects(
    setDoc(doc(p.db, s + "/records/" + p.u.uid), {
      kind: "hadir",
      name: "student",
      created: serverTimestamp(),
    }),
  );
  const results = await Promise.allSettled([
    p.attend(payload()),
    p.attend(payload()),
  ]);
  assert.equal(results.filter((r) => r.status === "fulfilled").length, 1);
  const record = (await getDoc(doc(a.db, s + "/records/" + p.u.uid))).data();
  assert.equal(record.distance, 0);
  assert.equal(record.kind, "hadir");
  await waitFor(
    collection(p.db, "profiles", p.u.uid, "notifications"),
    (snap) => snap.docs.some((d) => d.data().title === "Sesi praktikum dibuka"),
  );
  await updateDoc(doc(a.db, s), { title: "Jadwal diperbarui" });
  await waitFor(
    collection(p.db, "profiles", p.u.uid, "notifications"),
    (snap) =>
      snap.docs.some((d) => d.data().title === "Jadwal praktikum berubah"),
  );
  const s2 = "classes/c/sessions/leave";
  await setDoc(doc(a.db, s2), {
    title: "Izin test",
    at: Timestamp.now(),
    status: "terjadwal",
    labId: "lab",
  });
  await setDoc(doc(p.db, s2 + "/records/" + p.u.uid), {
    name: "student",
    kind: "izin",
    reason: "Sakit",
    decision: "menunggu",
    ai: "diproses",
    created: serverTimestamp(),
  });
  await waitFor(
    doc(p.db, s2 + "/records/" + p.u.uid),
    (snap) => snap.data()?.ai === "tidak tersedia",
  );
  assert.equal(
    (await getDoc(doc(p.db, s2 + "/records/" + p.u.uid))).data().decision,
    "menunggu",
  );
  await updateDoc(doc(a.db, s2 + "/records/" + p.u.uid), {
    decision: "diterima",
    reviewer: a.u.uid,
    reviewed: serverTimestamp(),
  });
  await waitFor(
    collection(p.db, "profiles", p.u.uid, "notifications"),
    (snap) => snap.docs.some((d) => d.data().title === "Izin diterima"),
  );
  await assert.rejects(getDoc(doc(q.db, s + "/records/" + p.u.uid)));
  await updateDoc(doc(a.db, s), { status: "ditutup" });
  await assert.rejects(p.attend(payload()), /ditutup/);

  // Uji alur presensi QR Code (opsional per sesi) + validasi lokasi tetap wajib.
  const sQr = "classes/c/sessions/qr";
  await setDoc(doc(a.db, sQr), {
    title: "Praktikum QR",
    at: Timestamp.now(),
    status: "terjadwal",
    labId: "lab",
  });
  await updateDoc(doc(a.db, sQr), { status: "terbuka" });
  const qrPayload = (extra = {}) => ({
    ...payload(),
    sessionId: "qr",
    ...extra,
  });
  await assert.rejects(
    p.call("setQrMode", { classId: "c", sessionId: "qr", enabled: true }),
    /Asprak|Aslab/,
  );
  await assert.rejects(
    p.call("issueQrToken", { classId: "c", sessionId: "qr" }),
    /Asprak|Aslab/,
  );
  await a.call("setQrMode", { classId: "c", sessionId: "qr", enabled: true });
  assert.equal((await getDoc(doc(a.db, sQr))).data().qrRequired, true);
  await assert.rejects(p.attend(qrPayload()), /mewajibkan kode QR/);
  await assert.rejects(
    p.attend(qrPayload({ qrToken: "format.salah" })),
    /Format kode QR/,
  );
  const { token: qrToken } = await a.call("issueQrToken", {
    classId: "c",
    sessionId: "qr",
  });
  await assert.rejects(
    p.attend(
      qrPayload({
        qrToken,
        location: { ...payload().location, latitude: -7.1 },
      }),
    ),
    /luar radius/,
  );
  assert.equal((await getDoc(doc(a.db, sQr + "/records/" + p.u.uid))).exists(), false);
  await p.attend(qrPayload({ qrToken }));
  const qrRecord = (await getDoc(doc(a.db, sQr + "/records/" + p.u.uid))).data();
  assert.equal(qrRecord.kind, "hadir");
  assert.equal(qrRecord.qrVerified, true);
  await assert.rejects(p.attend(qrPayload({ qrToken })), /sudah tercatat/);

  // Uji updateRoster (peran, 1 lab per mata kuliah, pindah praktikan & asprak, batch).
  await setDoc(doc(a.db, "classes/c1"), {
    title: "Lab Mobile A",
    course: "Mobile",
    owner: a.u.uid,
    latitude: -7,
    longitude: 110,
    radius: 100,
    members: [],
    aspraks: [],
    archived: false,
  });
  await setDoc(doc(a.db, "classes/c2"), {
    title: "Lab Mobile B",
    course: "Mobile",
    owner: a.u.uid,
    latitude: -7,
    longitude: 110,
    radius: 100,
    members: [],
    aspraks: [],
    archived: false,
  });
  await assert.rejects(
    p.call("updateRoster", { action: "addMember", classId: "c1", uid: p.u.uid }),
    /Hanya Aslab/,
  );
  await assert.rejects(
    ap.call("updateRoster", { action: "addMember", classId: "c1", uid: p.u.uid }),
    /Hanya Aslab/,
  );
  await assert.rejects(
    a.call("updateRoster", { action: "addMember", classId: "c1", uid: ap.u.uid }),
    /Asprak\/Aslab/,
  );
  await assert.rejects(
    a.call("updateRoster", { action: "addAsprak", classId: "c1", uid: p.u.uid }),
    /Asprak/,
  );
  await a.call("updateRoster", { action: "addMember", classId: "c1", uid: p.u.uid });
  await assert.rejects(
    a.call("updateRoster", { action: "addMember", classId: "c2", uid: p.u.uid }),
    /satu laboratorium per mata kuliah/,
  );
  await a.call("updateRoster", {
    action: "moveMember",
    fromClassId: "c1",
    toClassId: "c2",
    uid: p.u.uid,
  });
  assert.deepEqual((await getDoc(doc(a.db, "classes/c1"))).data().members, []);
  assert.deepEqual((await getDoc(doc(a.db, "classes/c2"))).data().members, [
    p.u.uid,
  ]);
  await a.call("updateRoster", { action: "addAsprak", classId: "c1", uid: ap.u.uid });
  await a.call("updateRoster", {
    action: "moveAsprak",
    fromClassId: "c1",
    toClassId: "c2",
    uid: ap.u.uid,
  });
  assert.deepEqual((await getDoc(doc(a.db, "classes/c1"))).data().aspraks, []);
  assert.deepEqual((await getDoc(doc(a.db, "classes/c2"))).data().aspraks, [
    ap.u.uid,
  ]);
  await a.call("updateRoster", { action: "removeMember", classId: "c2", uid: p.u.uid });
  await a.call("updateRoster", { action: "removeAsprak", classId: "c2", uid: ap.u.uid });
  await a.call("updateRoster", {
    action: "batch",
    items: [
      { action: "addMember", classId: "c1", uid: p.u.uid },
      { action: "addAsprak", classId: "c1", uid: ap.u.uid },
    ],
  });
  assert.deepEqual((await getDoc(doc(a.db, "classes/c1"))).data().members, [
    p.u.uid,
  ]);
  assert.deepEqual((await getDoc(doc(a.db, "classes/c1"))).data().aspraks, [
    ap.u.uid,
  ]);
  await waitFor(
    doc(p.db, "labDirectory/c1"),
    (snap) => snap.exists() && snap.data().title === "Lab Mobile A",
  );
  await waitFor(
    doc(p.db, "labDirectory/c"),
    (snap) =>
      snap.exists() && snap.data().currentSession?.title === "Praktikum QR",
  );

  console.log(
    "LULUS: callable geofence, login emulator, lokasi ditolak, presensi konkuren tunggal, QR Code + lokasi, updateRoster, labDirectory, AI gagal tanpa keputusan otomatis, event notifikasi buka/jadwal/izin.",
  );
} finally {
  localServer?.kill("SIGTERM");
  await Promise.all(apps.map(deleteApp));
}
