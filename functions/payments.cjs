// Sprint 4 — pembayaran denda melalui Tripay (Sandbox).
// Alur client -> backend -> Tripay. API key & private key hanya di backend.
// Status tagihan hanya berubah setelah backend memverifikasi callback
// (X-Callback-Signature HMAC-SHA256) dan mengonfirmasi ke API detail Tripay.
const { onCall, onRequest, HttpsError } = require("firebase-functions/v2/https");
const { defineSecret, defineString } = require("firebase-functions/params");
const { getFirestore, FieldValue } = require("firebase-admin/firestore");
const {
  validId,
  tripaySignature,
  safeEqual,
  paymentStatus,
} = require("./domain.cjs");
const { enqueue } = require("./notify.cjs");
const apiKey = defineSecret("TRIPAY_API_KEY");
const privateKey = defineSecret("TRIPAY_PRIVATE_KEY");
const merchantCode = defineString("TRIPAY_MERCHANT_CODE", { default: "" });
const callbackUrl = defineString("TRIPAY_CALLBACK_URL", { default: "" });
const returnUrl = defineString("TRIPAY_RETURN_URL", { default: "" });
const production = defineString("TRIPAY_IS_PRODUCTION", { default: "false" });
const region = "asia-southeast2",
  secrets = [apiKey, privateKey];
const BASE = "https://tripay.co.id/api-sandbox/";

function config() {
  const k = apiKey.value(),
    p = privateKey.value(),
    m = merchantCode.value();
  if (!k || k === "NONE" || !p || p === "NONE" || !m)
    throw new HttpsError(
      "failed-precondition",
      "Tripay belum dikonfigurasi di backend (TRIPAY_API_KEY, TRIPAY_PRIVATE_KEY, TRIPAY_MERCHANT_CODE).",
    );
  if (production.value() === "true")
    throw new HttpsError(
      "failed-precondition",
      "Aplikasi ini hanya memakai Tripay Sandbox.",
    );
  return { key: k, priv: p, merchant: m };
}
async function tripay(path, init = {}) {
  const res = await fetch(BASE + path, {
    ...init,
    headers: {
      Accept: "application/json",
      Authorization: "Bearer " + config().key,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(15000),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success !== true)
    throw new HttpsError(
      "unavailable",
      "Tripay: " + (data.message || "layanan tidak merespons (" + res.status + ")"),
    );
  return data.data;
}
async function tripayDetail(reference) {
  return tripay(
    "transaction/detail?reference=" + encodeURIComponent(reference),
  );
}
const label = {
  success: "Pembayaran denda berhasil",
  failed: "Pembayaran denda gagal",
  pending: "Selesaikan pembayaran denda",
};
// Terapkan status hasil verifikasi server ke payments/{orderId} dan fines/{id}.
async function applyVerified(orderId, detail) {
  const db = getFirestore(),
    pr = db.doc(`payments/${orderId}`);
  const status = paymentStatus(detail.status);
  const change = await db.runTransaction(async (tx) => {
    const pay = await tx.get(pr);
    if (!pay.exists) return null;
    const p = pay.data(),
      fr = db.doc(`fines/${p.fineId}`),
      fine = (await tx.get(fr)).data();
    if (detail.reference !== p.reference || detail.merchant_ref !== orderId)
      throw new HttpsError("failed-precondition", "Referensi transaksi berbeda.");
    const items = (detail.order_items || []).reduce(
      (a, i) => a + Number(i.price) * Number(i.quantity),
      0,
    );
    if (items && items !== p.amount)
      throw new HttpsError("failed-precondition", "Nominal transaksi berbeda.");
    if (p.status === status && p.providerStatus === detail.status) return null;
    // Transaksi yang sudah lunas tidak dibalik oleh callback lama.
    if (p.status === "success" && status !== "success") return null;
    tx.update(pr, {
      status,
      providerStatus: detail.status,
      paymentType: detail.payment_name || detail.payment_method || p.paymentType,
      transactionTime: detail.paid_at
        ? new Date(detail.paid_at * 1000).toLocaleString("id-ID", {
            timeZone: "Asia/Jakarta",
          })
        : p.transactionTime || null,
      verifiedAt: FieldValue.serverTimestamp(),
      updated: FieldValue.serverTimestamp(),
    });
    if (fine && fine.status !== "lunas") {
      if (status === "success")
        tx.update(fr, {
          status: "lunas",
          paidAt: FieldValue.serverTimestamp(),
          paidOrderId: orderId,
          lastPaymentStatus: "success",
        });
      else if (fine.lastOrderId === orderId)
        tx.update(fr, {
          status:
            status === "pending" ? "menunggu pembayaran" : "belum dibayar",
          lastPaymentStatus: status,
        });
    }
    return { status, p };
  });
  if (change)
    await enqueue(
      { id: `payment:${orderId}:${detail.status}` },
      [change.p.uid],
      label[change.status],
      `${change.p.sessionTitle} · Rp${change.p.amount.toLocaleString("id-ID")} · ${
        change.status === "success"
          ? "tagihan lunas. Status kehadiran tidak berubah."
          : change.status === "failed"
            ? "transaksi " +
              detail.status.toLowerCase() +
              ". Silakan buat pembayaran baru."
            : "menunggu penyelesaian (" +
              (detail.payment_name || "metode pembayaran") +
              ")."
      }`,
      null,
      change.p.sessionId,
    ).catch((e) => console.error("Notifikasi pembayaran gagal:", e.message));
  return { status };
}

// Daftar metode pembayaran aktif di merchant Tripay.
exports.paymentChannels = onCall({ region, secrets }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Silakan masuk.");
  let amount = null;
  if (req.data?.fineId !== undefined && req.data?.fineId !== null && req.data?.fineId !== "") {
    const id = validId(req.data.fineId);
    const fine = (await getFirestore().doc(`fines/${id}`).get()).data();
    if (!fine || fine.uid !== req.auth.uid)
      throw new HttpsError("permission-denied", "Tagihan tidak ditemukan.");
    amount = fine.amount;
  }
  const list = await tripay("merchant/payment-channel");
  return {
    channels: list
      .filter((c) => {
        if (!c.active) return false;
        if (amount === null) return true;
        const min = c.minimum_amount != null ? Number(c.minimum_amount) : null;
        const max = c.maximum_amount != null ? Number(c.maximum_amount) : null;
        if (Number.isFinite(min) && min > 0 && amount < min) return false;
        if (Number.isFinite(max) && max > 0 && amount > max) return false;
        return true;
      })
      .map((c) => ({
        code: c.code,
        name: c.name,
        group: c.group,
        fee: c.total_fee?.flat ?? c.fee_customer?.flat ?? 0,
      })),
  };
});

exports.createPayment = onCall({ region, secrets }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Silakan masuk.");
  const id = validId(req.data?.fineId),
    method = req.data?.method,
    { priv, merchant } = config(),
    db = getFirestore(),
    fr = db.doc(`fines/${id}`);
  if (typeof method !== "string" || !/^[A-Z0-9_]{2,30}$/.test(method))
    throw new HttpsError("invalid-argument", "Pilih metode pembayaran.");
  const fine = (await fr.get()).data();
  if (!fine || fine.uid !== req.auth.uid)
    throw new HttpsError("permission-denied", "Tagihan tidak ditemukan.");
  if (fine.status === "lunas")
    throw new HttpsError("failed-precondition", "Tagihan sudah lunas.");
  if (fine.lastOrderId && fine.status === "menunggu pembayaran") {
    const last = (await db.doc(`payments/${fine.lastOrderId}`).get()).data();
    if (
      last?.status === "pending" &&
      last.method === method &&
      last.checkoutUrl &&
      last.expiresAt > Date.now() / 1000 + 300
    )
      return { orderId: fine.lastOrderId, redirectUrl: last.checkoutUrl };
  }
  const orderId =
    "DENDA-" +
    require("node:crypto").randomBytes(6).toString("hex") +
    "-" +
    Date.now().toString(36);
  const expiresAt = Math.floor(Date.now() / 1000) + 24 * 3600;
  const trx = await tripay("transaction/create", {
    method: "POST",
    body: JSON.stringify({
      method,
      merchant_ref: orderId,
      amount: fine.amount,
      customer_name: String(fine.name).slice(0, 50),
      customer_email: req.auth.token.email || "praktikan@example.com",
      order_items: [
        {
          sku: "DENDA",
          name: ("Denda " + fine.sessionTitle).slice(0, 50),
          price: fine.amount,
          quantity: 1,
        },
      ],
      ...(callbackUrl.value() ? { callback_url: callbackUrl.value() } : {}),
      ...(returnUrl.value() ? { return_url: returnUrl.value() } : {}),
      expired_time: expiresAt,
      signature: tripaySignature(merchant + orderId + fine.amount, priv),
    }),
  });
  if (!trx?.checkout_url)
    throw new HttpsError("unavailable", "Tripay tidak mengembalikan halaman pembayaran.");
  await db.runTransaction(async (tx) => {
    const now = (await tx.get(fr)).data();
    if (now.status === "lunas")
      throw new HttpsError("failed-precondition", "Tagihan sudah lunas.");
    tx.create(db.doc(`payments/${orderId}`), {
      uid: fine.uid,
      name: fine.name,
      manager: fine.manager,
      fineId: id,
      classId: fine.classId,
      classTitle: fine.classTitle,
      sessionId: fine.sessionId,
      sessionTitle: fine.sessionTitle,
      sessionAt: fine.sessionAt,
      fineCreated: fine.created,
      amount: fine.amount,
      totalCharged: trx.amount ?? fine.amount,
      provider: "tripay",
      reference: trx.reference,
      method,
      paymentType: trx.payment_name || method,
      payCode: trx.pay_code || null,
      status: "pending",
      providerStatus: trx.status || "UNPAID",
      checkoutUrl: trx.checkout_url,
      expiresAt,
      created: FieldValue.serverTimestamp(),
      updated: FieldValue.serverTimestamp(),
    });
    tx.update(fr, {
      status: "menunggu pembayaran",
      lastOrderId: orderId,
      lastPaymentStatus: "pending",
    });
  });
  await enqueue(
    { id: `payment:${orderId}:created` },
    [fine.uid],
    label.pending,
    `${fine.sessionTitle} · Rp${fine.amount.toLocaleString("id-ID")} via ${trx.payment_name || method}${trx.pay_code ? " · kode bayar " + trx.pay_code : ""}. Selesaikan sebelum kedaluwarsa.`,
    null,
    fine.sessionId,
  ).catch(() => {});
  return { orderId, redirectUrl: trx.checkout_url };
});

// Pemeriksaan manual: backend bertanya langsung ke Tripay, bukan percaya client.
exports.checkPayment = onCall({ region, secrets }, async (req) => {
  if (!req.auth) throw new HttpsError("unauthenticated", "Silakan masuk.");
  const orderId = validId(req.data?.orderId),
    p = (await getFirestore().doc(`payments/${orderId}`).get()).data();
  if (!p || p.uid !== req.auth.uid)
    throw new HttpsError("permission-denied", "Transaksi tidak ditemukan.");
  return applyVerified(orderId, await tripayDetail(p.reference));
});

// Callback Tripay. rawBody wajib persis seperti yang dikirim untuk signature.
async function handleCallback(rawBody, headers) {
  const { priv } = config();
  const sig = headers["x-callback-signature"],
    event = headers["x-callback-event"];
  if (!sig || !safeEqual(tripaySignature(rawBody, priv), sig))
    return { code: 403, body: { success: false, message: "Signature tidak valid." } };
  if (event !== "payment_status")
    return { code: 200, body: { success: true, ignored: true } };
  let body;
  try {
    body = JSON.parse(rawBody);
    validId(body.merchant_ref);
    validId(body.reference);
  } catch {
    return { code: 400, body: { success: false, message: "Data tidak valid." } };
  }
  // Verifikasi ulang ke Tripay agar status tidak hanya dari isi callback.
  const detail = await tripayDetail(body.reference);
  const result = await applyVerified(body.merchant_ref, detail);
  return { code: 200, body: { success: true, ...result } };
}
exports.handleCallback = handleCallback;
exports.tripayCallback = onRequest({ region, secrets }, async (req, res) => {
  if (req.method !== "POST") return res.status(405).end();
  try {
    const out = await handleCallback(
      req.rawBody.toString("utf8"),
      req.headers,
    );
    res.status(out.code).json(out.body);
  } catch (e) {
    console.error("Callback Tripay gagal:", e.message);
    res.status(500).json({ success: false, message: "Gagal memproses callback." });
  }
});
