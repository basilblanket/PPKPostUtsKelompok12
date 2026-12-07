import {
  EmailAuthProvider,
  reauthenticateWithCredential,
  updatePassword,
} from "firebase/auth";

export function hasPasswordLogin(user) {
  return Boolean(
    user?.providerData?.some((item) => item?.providerId === "password"),
  );
}

export function validateNewPassword(password, confirm) {
  if (typeof password !== "string" || password.length < 6) {
    throw Error("Kata sandi minimal 6 karakter.");
  }
  if (password.length > 128) {
    throw Error("Kata sandi maksimal 128 karakter.");
  }
  if (password !== confirm) {
    throw Error("Konfirmasi kata sandi tidak sama.");
  }
}

export function validatePasswordChange(current, next, confirm) {
  if (typeof current !== "string" || !current) {
    throw Error("Masukkan kata sandi saat ini.");
  }
  validateNewPassword(next, confirm);
  if (next === current) {
    throw Error("Kata sandi baru harus berbeda dari kata sandi saat ini.");
  }
}

const PASSWORD_ERRORS = {
  "auth/weak-password":
    "Kata sandi terlalu lemah. Gunakan minimal 6 karakter yang lebih kuat.",
  "auth/requires-recent-login":
    "Sesi masuk sudah terlalu lama. Masuk ulang lalu coba lagi.",
  "auth/network-request-failed":
    "Gagal terhubung ke server. Periksa koneksi internet.",
  "auth/too-many-requests":
    "Terlalu banyak percobaan. Tunggu beberapa saat lalu coba lagi.",
  "auth/wrong-password": "Kata sandi saat ini salah.",
  "auth/invalid-credential": "Kata sandi saat ini salah.",
};

export function passwordErrorMessage(error) {
  const code = error?.code;
  if (code && PASSWORD_ERRORS[code]) {
    return PASSWORD_ERRORS[code];
  }
  return error?.message || "Gagal memproses kata sandi.";
}

export async function changePasswordForCurrentUser(
  user,
  current,
  next,
  confirm,
) {
  if (!user?.email) {
    throw Error("Akun ini tidak memiliki alamat email.");
  }
  if (!hasPasswordLogin(user)) {
    throw Error("Akun ini tidak menggunakan login kata sandi.");
  }
  validatePasswordChange(current, next, confirm);
  const credential = EmailAuthProvider.credential(user.email, current);
  try {
    await reauthenticateWithCredential(user, credential);
    await updatePassword(user, next);
  } catch (e) {
    throw Error(passwordErrorMessage(e));
  }
}
