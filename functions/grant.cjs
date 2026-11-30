// Menetapkan peran lewat custom claims Firebase Auth.
//   node functions/grant.cjs PROJECT_ID UID [asprak|aslab|praktikan]
// asprak  -> { asisten: true }  (pengelola sesi; nama claim lama dipertahankan)
// aslab   -> { aslab: true }    (pengelola laboratorium, distribusi, dashboard)
// praktikan -> menghapus kedua claim di atas.
const { initializeApp, applicationDefault } = require("firebase-admin/app");
const { getAuth } = require("firebase-admin/auth");
(async () => {
  const [projectId, uid, role = "asprak"] = process.argv.slice(2);
  if (!projectId || !uid || !["asprak", "aslab", "praktikan"].includes(role))
    throw Error(
      "Gunakan: node grant.cjs PROJECT_ID UID [asprak|aslab|praktikan]",
    );
  initializeApp({ projectId, credential: applicationDefault() });
  const auth = getAuth();
  const user = await auth.getUser(uid);
  const claims = { ...user.customClaims };
  delete claims.asisten;
  delete claims.aslab;
  if (role === "asprak") claims.asisten = true;
  if (role === "aslab") claims.aslab = true;
  await auth.setCustomUserClaims(uid, claims);
  console.log(`Peran ${role} ditetapkan. Keluar dan masuk kembali.`);
})().catch((e) => {
  console.error(e.message);
  process.exitCode = 1;
});
