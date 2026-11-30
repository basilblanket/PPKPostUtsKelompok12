const { getFirestore, FieldValue } = require("firebase-admin/firestore");
// Membuat notifikasi inbox (sekali per event per pengguna). Pengiriman push
// dilakukan oleh sendNotification ketika dokumen dibuat.
async function enqueue(event, users, title, body, classId, sessionId) {
  const db = getFirestore();
  await Promise.all(
    [...new Set(users)].map(async (uid) => {
      const id = require("node:crypto")
        .createHash("sha256")
        .update(event.id + uid)
        .digest("hex");
      try {
        await db.doc(`profiles/${uid}/notifications/${id}`).create({
          title,
          body,
          classId,
          sessionId,
          created: FieldValue.serverTimestamp(),
          read: false,
          pushStatus: "menunggu",
        });
      } catch (e) {
        if (e.code !== 6) throw e;
      }
    }),
  );
}
module.exports = { enqueue };
