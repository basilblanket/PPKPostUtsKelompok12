const { db } = require("../functions/admin.cjs");
const { getAuth } = require("node:module").createRequire(
  require("node:path").resolve(__dirname, "../functions/package.json"),
)("firebase-admin/auth");

(async () => {
  const args = process.argv.slice(2);
  const apply = args.includes("--apply");
  const aslabUid = args.find((a) => !a.startsWith("--"));
  if (!aslabUid) {
    throw Error(
      "Gunakan: node scripts/migrate-legacy-classes.cjs ASLAB_UID [--apply]",
    );
  }
  const auth = getAuth();
  const target = await auth.getUser(aslabUid);
  if (!target.customClaims?.aslab) {
    throw Error("ASLAB_UID harus memiliki custom claim aslab: true.");
  }

  const classesSnap = await db.collection("classes").get();
  const ownerCache = new Map();
  let migratedClasses = 0;
  let migratedFines = 0;
  let migratedPayments = 0;

  for (const docSnap of classesSnap.docs) {
    const cls = docSnap.data();
    if (!cls.owner || cls.owner === aslabUid) continue;
    let ownerUser = ownerCache.get(cls.owner);
    if (ownerUser === undefined) {
      ownerUser = await auth.getUser(cls.owner).catch(() => null);
      ownerCache.set(cls.owner, ownerUser);
    }
    if (!ownerUser?.customClaims?.asisten) continue;

    const nextAspraks = [...new Set([...(cls.aspraks || []), cls.owner])];
    const [finesSnap, paymentsSnap] = await Promise.all([
      db.collection("fines").where("classId", "==", docSnap.id).get(),
      db.collection("payments").where("classId", "==", docSnap.id).get(),
    ]);
    const finesToUpdate = finesSnap.docs.filter(
      (f) => f.data().manager !== aslabUid,
    );
    const paymentsToUpdate = paymentsSnap.docs.filter(
      (p) => p.data().manager !== aslabUid,
    );

    console.log(
      `${apply ? "[APPLY]" : "[DRY-RUN]"} class ${docSnap.id} (${cls.title || "-"}): owner ${cls.owner} -> ${aslabUid}, aspraks=${nextAspraks.length}, fines=${finesToUpdate.length}, payments=${paymentsToUpdate.length}`,
    );

    if (apply) {
      await docSnap.ref.update({
        owner: aslabUid,
        aspraks: nextAspraks,
      });
      for (const f of finesToUpdate) {
        await f.ref.update({ manager: aslabUid });
      }
      for (const p of paymentsToUpdate) {
        await p.ref.update({ manager: aslabUid });
      }
    }

    migratedClasses++;
    migratedFines += finesToUpdate.length;
    migratedPayments += paymentsToUpdate.length;
  }

  console.log(
    `${apply ? "Selesai" : "Simulasi (dry-run)"}: ${migratedClasses} kelas, ${migratedFines} tagihan denda, ${migratedPayments} pembayaran.`,
  );
  process.exit(0);
})().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
