import React, { useEffect, useRef, useState } from "react";
import { Alert, View } from "react-native";
import { doc, updateDoc } from "firebase/firestore";
import { db } from "../client";
import { changePasswordForCurrentUser } from "./password";
import { Btn, Fold, Input, S, Text, act, ink, required } from "./ui";

function notifySuccess(message) {
  if (typeof document !== "undefined") {
    window.alert(message);
    return;
  }
  Alert.alert("Berhasil", message);
}

export default function AccountSettings({ u, name }) {
  const [fullName, setFullName] = useState(name || "");
  const [currentPass, setCurrentPass] = useState("");
  const [nextPass, setNextPass] = useState("");
  const [confirmPass, setConfirmPass] = useState("");
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(false);

  useEffect(() => {
    setFullName(name || "");
  }, [name]);

  if (!u?.email) return null;

  async function runExclusive(task) {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    try {
      await task();
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  }

  return (
    <Fold title="Pengaturan akun">
      <View style={{ gap: 12 }}>
        <Text style={S.brand}>PROFIL</Text>
        <Input
          label="Nama lengkap"
          autoCapitalize="words"
          editable={!busy}
          value={fullName}
          onChangeText={setFullName}
        />
        <Input
          label="Email"
          value={u.email}
          editable={false}
          selectTextOnFocus={false}
        />
        <Btn
          title="Simpan nama"
          onPress={act(() =>
            runExclusive(async () => {
              const clean = required(fullName, 80);
              if (clean === (name || "").trim()) {
                throw Error("Nama lengkap belum berubah.");
              }
              await updateDoc(doc(db, "profiles", u.uid), { name: clean });
              notifySuccess("Nama profil berhasil diperbarui.");
            }),
          )}
        />
      </View>

      <View
        style={{
          borderTopWidth: 1,
          borderTopColor: "#e3e7f0",
          paddingTop: 14,
          gap: 12,
        }}
      >
        <Text style={[S.brand, { color: ink }]}>Ganti kata sandi</Text>
        <Input
          label="Kata sandi saat ini"
          secureTextEntry
          editable={!busy}
          value={currentPass}
          onChangeText={setCurrentPass}
        />
        <Input
          label="Kata sandi baru"
          secureTextEntry
          editable={!busy}
          value={nextPass}
          onChangeText={setNextPass}
        />
        <Input
          label="Ulangi kata sandi baru"
          secureTextEntry
          editable={!busy}
          value={confirmPass}
          onChangeText={setConfirmPass}
        />
        <Btn
          title="Ganti kata sandi"
          onPress={act(() =>
            runExclusive(async () => {
              await changePasswordForCurrentUser(
                u,
                currentPass,
                nextPass,
                confirmPass,
              );
              setCurrentPass("");
              setNextPass("");
              setConfirmPass("");
              notifySuccess("Kata sandi berhasil diganti.");
            }),
          )}
        />
      </View>
    </Fold>
  );
}
