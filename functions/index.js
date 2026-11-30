const { initializeApp } = require("firebase-admin/app");
initializeApp();
const payments = require("./payments.cjs");
Object.assign(
  exports,
  require("./attendance.cjs"),
  require("./ai.cjs"),
  require("./push.cjs"),
  require("./users.cjs"),
  {
    paymentChannels: payments.paymentChannels,
    createPayment: payments.createPayment,
    checkPayment: payments.checkPayment,
    tripayCallback: payments.tripayCallback,
  },
);
