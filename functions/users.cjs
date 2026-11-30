// Sprint 4 — Aslab mencocokkan email/UID dari file bulk insert dengan akun
// Firebase Authentication. Hanya Aslab yang boleh memanggil.
const { onCall, HttpsError } = require("firebase-functions/v2/https");
const { getAuth } = require("firebase-admin/auth");
const { getFirestore } = require("firebase-admin/firestore");
exports.lookupUsers = onCall({ region: "asia-southeast2" }, async (req) => {
  if (!req.auth?.token?.aslab)
    throw new HttpsError("permission-denied", "Hanya Aslab.");
  const list = req.data?.identifiers;
  if (!Array.isArray(list) || list.length > 300)
    throw new HttpsError("invalid-argument", "Maksimal 300 baris per proses.");
  const ids = [
    ...new Set(
      list
        .filter((x) => typeof x === "string")
        .map((x) => x.trim())
        .filter((x) => x && x.length <= 254 && !x.includes("/")),
    ),
  ];
  const found = new Map();
  for (let i = 0; i < ids.length; i += 100) {
    const chunk = ids.slice(i, i + 100);
    const res = await getAuth().getUsers(
      chunk.map((x) => (x.includes("@") ? { email: x.toLowerCase() } : { uid: x })),
    );
    for (const u of res.users) found.set(u.uid, u);
  }
  const users = [...found.values()];
  const profiles = users.length
    ? await getFirestore().getAll(
        ...users.map((u) => getFirestore().doc(`profiles/${u.uid}`)),
      )
    : [];
  const names = new Map(profiles.map((p) => [p.id, p.data()?.name || ""]));
  return {
    users: ids.map((input) => {
      const u = users.find(
        (x) =>
          x.uid === input ||
          (x.email && x.email.toLowerCase() === input.toLowerCase()),
      );
      if (!u) return { input, found: false };
      const c = u.customClaims || {};
      return {
        input,
        found: true,
        uid: u.uid,
        email: u.email || "",
        name: names.get(u.uid) || "",
        hasProfile: !!names.get(u.uid),
        role: c.aslab ? "aslab" : c.asisten ? "asprak" : "praktikan",
      };
    }),
  };
});
