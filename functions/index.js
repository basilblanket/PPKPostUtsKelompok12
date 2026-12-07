const { initializeApp } = require("firebase-admin/app");
initializeApp();
const payments = require("./payments.cjs");
const qr = require("./qr.cjs");
Object.assign(
  exports,
  require("./attendance.cjs"),
  require("./ai.cjs"),
  require("./push.cjs"),
  require("./users.cjs"),
  require("./roster.cjs"),
  {
    labDirectoryOnClass: require("./directory.cjs").labDirectoryOnClass,
    labDirectoryOnSession: require("./directory.cjs").labDirectoryOnSession,
    issueQrToken: qr.issueQrToken,
    setQrMode: qr.setQrMode,
    paymentChannels: payments.paymentChannels,
    createPayment: payments.createPayment,
    checkPayment: payments.checkPayment,
    tripayCallback: payments.tripayCallback,
  },
);
