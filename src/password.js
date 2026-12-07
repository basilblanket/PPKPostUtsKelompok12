import {
  EmailAuthProvider,
  GoogleAuthProvider,
  linkWithCredential,
  reauthenticateWithCredential,
  reauthenticateWithPopup,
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
  "auth/operation-not-allowed":
    "Login Email/Password belum aktif. Aktifkan di Firebase Console → Authentication → Sign-in method.",
  "auth/weak-password":
    "Kata sandi terlalu lemah. Gunakan minimal 6 karakter yang lebih kuat.",
  "auth/provider-already-linked":
    "Akun ini sudah memiliki metode login kata sandi.",
  "auth/email-already-in-use": "Email sudah digunakan oleh akun lain.",
  "auth/credential-already-in-use":
    "Kredensial ini sudah terhubung ke akun lain.",
  "auth/requires-recent-login":
    "Sesi masuk sudah terlalu lama. Masuk ulang lalu coba lagi.",
  "auth/popup-blocked":
    "Pop-up masuk diblokir browser. Izinkan pop-up lalu coba lagi.",
  "auth/popup-closed-by-user":
    "Jendela verifikasi ditutup sebelum proses selesai.",
  "auth/cancelled-popup-request":
    "Permintaan verifikasi dibatalkan. Silakan coba lagi.",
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

export async function reauthenticateWithGoogle(user) {
  try {
    return await reauthenticateWithPopup(user, new GoogleAuthProvider());
  } catch (e) {
    throw Error(passwordErrorMessage(e));
  }
}

export async function setPasswordForCurrentUser(
  user,
  password,
  confirm,
  reauthenticate,
) {
  if (!user?.email) {
    throw Error("Akun ini tidak memiliki alamat email.");
  }
  if (hasPasswordLogin(user)) {
    throw Error("Akun ini sudah memiliki kata sandi.");
  }
  validateNewPassword(password, confirm);
  const credential = EmailAuthProvider.credential(user.email, password);
  try {
    await linkWithCredential(user, credential);
  } catch (e) {
    if (
      e?.code === "auth/requires-recent-login" &&
      typeof reauthenticate === "function"
    ) {
      try {
        await reauthenticate(user);
        await linkWithCredential(user, credential);
      } catch (err) {
        throw Error(passwordErrorMessage(err));
      }
    } else {
      throw Error(passwordErrorMessage(e));
    }
  }
  try {
    await user.reload();
  } catch (e) {
    throw Error(passwordErrorMessage(e));
  }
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
    throw Error("Akun ini belum memiliki kata sandi.");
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
