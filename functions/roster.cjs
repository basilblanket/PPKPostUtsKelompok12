const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
const { validId } = require("./domain.cjs");

const region = "asia-southeast2";
const ACTIONS = new Set([
  "addMember",
  "removeMember",
  "moveMember",
  "addAsprak",
  "removeAsprak",
  "moveAsprak",
]);

function normalizeItem(raw) {
  const action = raw?.action;
  if (!ACTIONS.has(action)) {
    throw new HttpsError("invalid-argument", "Aksi distribusi tidak valid.");
  }
  const uid = validId(raw?.uid);
  if (action === "moveMember" || action === "moveAsprak") {
    const fromClassId = validId(raw?.fromClassId);
    const toClassId = validId(raw?.toClassId);
    if (fromClassId === toClassId) {
      throw new HttpsError(
        "invalid-argument",
        "Laboratorium asal dan tujuan harus berbeda.",
      );
    }
    return { action, fromClassId, toClassId, uid };
  }
  return { action, classId: validId(raw?.classId), uid };
}

exports.updateRoster = onCall({ region }, async (req) => {
  if (!req.auth) {
    throw new HttpsError("unauthenticated", "Silakan masuk kembali.");
  }
  if (!req.auth.token?.aslab) {
    throw new HttpsError(
      "permission-denied",
      "Hanya Aslab yang dapat mengatur distribusi laboratorium.",
    );
  }
  const items =
    req.data?.action === "batch"
      ? (() => {
          if (
            !Array.isArray(req.data?.items) ||
            !req.data.items.length ||
            req.data.items.length > 300
          ) {
            throw new HttpsError(
              "invalid-argument",
              "Daftar perubahan harus berisi 1–300 baris.",
            );
          }
          return req.data.items.map(normalizeItem);
        })()
      : [normalizeItem(req.data)];

  const uniqueUids = [...new Set(items.map((x) => x.uid))];
  const authUsers = new Map();
  for (let i = 0; i < uniqueUids.length; i += 100) {
    const chunk = uniqueUids.slice(i, i + 100);
    const res = await getAuth().getUsers(chunk.map((uid) => ({ uid })));
    for (const u of res.users) authUsers.set(u.uid, u);
  }

  for (const item of items) {
    const user = authUsers.get(item.uid);
    if (!user) {
      throw new HttpsError(
        "not-found",
        `Akun ${item.uid} tidak ditemukan di Firebase Auth.`,
      );
    }
    const claims = user.customClaims || {};
    if (item.action === "addMember" || item.action === "moveMember") {
      if (claims.asisten || claims.aslab) {
        throw new HttpsError(
          "failed-precondition",
          "Akun dengan peran Asprak/Aslab tidak dapat menjadi praktikan.",
        );
      }
    }
    if (item.action === "addAsprak" || item.action === "moveAsprak") {
      if (!claims.asisten) {
        throw new HttpsError(
          "failed-precondition",
          "Akun harus memiliki peran Asprak.",
        );
      }
    }
  }

  const db = getFirestore();
  const studentUids = [
    ...new Set(
      items
        .filter((x) => x.action === "addMember" || x.action === "moveMember")
        .map((x) => x.uid),
    ),
  ];

  return db.runTransaction(async (tx) => {
    const ownedSnap = await tx.get(
      db.collection("classes").where("owner", "==", req.auth.uid),
    );
    const owned = new Map();
    for (const d of ownedSnap.docs) {
      const data = d.data();
      owned.set(d.id, {
        ref: d.ref,
        data,
        members: [...(data.members || [])],
        aspraks: [...(data.aspraks || [])],
        dirtyMembers: false,
        dirtyAspraks: false,
      });
    }

    const referencedIds = [
      ...new Set(
        items.flatMap((x) =>
          x.classId ? [x.classId] : [x.fromClassId, x.toClassId],
        ),
      ),
    ];
    for (const cid of referencedIds) {
      if (!owned.has(cid)) {
        const snap = await tx.get(db.doc(`classes/${cid}`));
        if (!snap.exists) {
          throw new HttpsError("not-found", "Laboratorium tidak ditemukan.");
        }
        throw new HttpsError(
          "permission-denied",
          "Hanya Aslab pemilik laboratorium ini.",
        );
      }
      if (owned.get(cid).data.archived) {
        throw new HttpsError(
          "failed-precondition",
          "Laboratorium yang diarsipkan tidak dapat diubah.",
        );
      }
    }

    if (studentUids.length) {
      const profiles = await tx.getAll(
        ...studentUids.map((uid) => db.doc(`profiles/${uid}`)),
      );
      for (const p of profiles) {
        if (!p.exists || !p.data()?.name) {
          throw new HttpsError(
            "failed-precondition",
            "Praktikan belum menyimpan profil nama.",
          );
        }
      }
    }

    for (const item of items) {
      if (item.action === "addMember") {
        const cls = owned.get(item.classId);
        if (cls.members.includes(item.uid)) {
          throw new HttpsError(
            "already-exists",
            "Praktikan sudah terdaftar di laboratorium ini.",
          );
        }
        for (const other of owned.values()) {
          if (
            !other.data.archived &&
            other.ref.id !== item.classId &&
            (other.data.course || "") === (cls.data.course || "") &&
            other.members.includes(item.uid)
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Praktikan hanya boleh berada di satu laboratorium per mata kuliah.",
            );
          }
        }
        if (cls.members.length >= 200) {
          throw new HttpsError(
            "failed-precondition",
            "Laboratorium sudah mencapai batas 200 praktikan.",
          );
        }
        cls.members.push(item.uid);
        cls.dirtyMembers = true;
      } else if (item.action === "removeMember") {
        const cls = owned.get(item.classId);
        if (cls.members.includes(item.uid)) {
          cls.members = cls.members.filter((m) => m !== item.uid);
          cls.dirtyMembers = true;
        }
      } else if (item.action === "moveMember") {
        const from = owned.get(item.fromClassId);
        const to = owned.get(item.toClassId);
        if (!from.members.includes(item.uid)) {
          throw new HttpsError(
            "failed-precondition",
            "Praktikan tidak terdaftar di laboratorium asal.",
          );
        }
        if (to.members.includes(item.uid)) {
          throw new HttpsError(
            "already-exists",
            "Praktikan sudah terdaftar di laboratorium tujuan.",
          );
        }
        for (const other of owned.values()) {
          if (
            !other.data.archived &&
            other.ref.id !== item.fromClassId &&
            other.ref.id !== item.toClassId &&
            (other.data.course || "") === (to.data.course || "") &&
            other.members.includes(item.uid)
          ) {
            throw new HttpsError(
              "failed-precondition",
              "Praktikan sudah terdaftar di laboratorium lain untuk mata kuliah ini.",
            );
          }
        }
        if (to.members.length >= 200) {
          throw new HttpsError(
            "failed-precondition",
            "Laboratorium tujuan sudah mencapai batas 200 praktikan.",
          );
        }
        from.members = from.members.filter((m) => m !== item.uid);
        from.dirtyMembers = true;
        to.members.push(item.uid);
        to.dirtyMembers = true;
      } else if (item.action === "addAsprak") {
        const cls = owned.get(item.classId);
        if (cls.aspraks.includes(item.uid)) {
          throw new HttpsError(
            "already-exists",
            "Asprak sudah terdaftar di laboratorium ini.",
          );
        }
        if (cls.aspraks.length >= 20) {
          throw new HttpsError(
            "failed-precondition",
            "Laboratorium sudah mencapai batas 20 asprak.",
          );
        }
        cls.aspraks.push(item.uid);
        cls.dirtyAspraks = true;
      } else if (item.action === "removeAsprak") {
        const cls = owned.get(item.classId);
        if (cls.aspraks.includes(item.uid)) {
          cls.aspraks = cls.aspraks.filter((a) => a !== item.uid);
          cls.dirtyAspraks = true;
        }
      } else if (item.action === "moveAsprak") {
        const from = owned.get(item.fromClassId);
        const to = owned.get(item.toClassId);
        if (!from.aspraks.includes(item.uid)) {
          throw new HttpsError(
            "failed-precondition",
            "Asprak tidak terdaftar di laboratorium asal.",
          );
        }
        if (to.aspraks.includes(item.uid)) {
          throw new HttpsError(
            "already-exists",
            "Asprak sudah terdaftar di laboratorium tujuan.",
          );
        }
        if (to.aspraks.length >= 20) {
          throw new HttpsError(
            "failed-precondition",
            "Laboratorium tujuan sudah mencapai batas 20 asprak.",
          );
        }
        from.aspraks = from.aspraks.filter((a) => a !== item.uid);
        from.dirtyAspraks = true;
        to.aspraks.push(item.uid);
        to.dirtyAspraks = true;
      }
    }

    let updatedClasses = 0;
    for (const cls of owned.values()) {
      const patch = {};
      if (cls.dirtyMembers) patch.members = cls.members;
      if (cls.dirtyAspraks) patch.aspraks = cls.aspraks;
      if (Object.keys(patch).length) {
        tx.update(cls.ref, patch);
        updatedClasses++;
      }
    }
    return { updatedClasses, applied: items.length };
  });
});
