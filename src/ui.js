// Komponen UI bersama (Sprint 4: finalisasi tampilan yang konsisten).
import React, { useEffect, useState, useRef } from "react";
import {
  Alert,
  useWindowDimensions,
  View,
  Text as NativeText,
  TextInput,
  Pressable,
  StatusBar,
  StyleSheet,
} from "react-native";
import { onSnapshot } from "firebase/firestore";
import { confirmAction } from "./Confirm";
function Text({ style, ...props }) {
  const flat = StyleSheet.flatten(style) || {};
  const weight =
    Number(flat.fontWeight) || (flat.fontWeight === "bold" ? 700 : 400);
  const fontFamily =
    weight >= 700
      ? "DMSans_700Bold"
      : weight >= 500
        ? "DMSans_600SemiBold"
        : "DMSans_400Regular";
  return (
    <NativeText
      {...props}
      style={[
        { color: "#24324c" },
        style,
        { fontFamily, fontWeight: "normal" },
      ]}
    />
  );
}
const ink = "#24324c",
  teal = "#5146c8",
  muted = "#68758c",
  border = "#e3e7f0";
const S = StyleSheet.create({
  page: {
    flex: 1,
    backgroundColor: "#f5f6fb",
    paddingTop: StatusBar.currentHeight || 0,
  },
  body: {
    paddingHorizontal: 20,
    paddingVertical: 28,
    gap: 16,
    width: "100%",
    maxWidth: 1020,
    alignSelf: "center",
    paddingBottom: 64,
  },
  brand: { fontWeight: "700", fontSize: 12, letterSpacing: 1.5, color: teal },
  title: { fontWeight: "800", fontSize: 30, color: ink, letterSpacing: -1 },
  card: {
    padding: 24,
    borderRadius: 20,
    backgroundColor: "#fff",
    gap: 16,
    borderWidth: 1,
    borderColor: border,
    shadowColor: "#313650",
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.035,
    shadowRadius: 16,
    elevation: 1,
  },
  row: { flexDirection: "row", alignItems: "center", gap: 12 },
  small: { color: muted, fontSize: 14, lineHeight: 21 },
  input: {
    borderWidth: 1,
    borderColor: "#d7ddea",
    borderRadius: 14,
    minHeight: 52,
    fontFamily: "DMSans_400Regular",
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 16,
    color: ink,
    backgroundColor: "#fafbfe",
  },
  hero: {
    overflow: "hidden",
    padding: 28,
    borderRadius: 24,
    backgroundColor: "#292650",
    gap: 10,
  },
  heroTitle: {
    fontWeight: "800",
    fontSize: 29,
    color: "#fff",
    letterSpacing: -0.6,
    lineHeight: 37,
  },
  heroSub: { color: "#dcdef4", fontSize: 15, lineHeight: 23 },
});
function Btn({ title, onPress, tone = "primary" }) {
  const [busy, setBusy] = useState(false);
  const submitting = useRef(false);
  async function handlePress() {
    if (submitting.current) return;
    submitting.current = true;
    setBusy(true);
    try {
      await onPress();
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  }
  const quiet = tone === "quiet",
    danger = tone === "danger";
  return (
    <Pressable
      accessibilityRole="button"
      onPress={handlePress}
      disabled={busy}
      accessibilityState={{ disabled: busy, busy }}
      style={({ pressed }) => ({
        backgroundColor: quiet ? "transparent" : danger ? "#fff2ee" : teal,
        borderRadius: 14,
        minHeight: 52,
        borderWidth: quiet ? 0 : 1,
        borderColor: danger ? "#f3dcd5" : "#5146c8",
        transform: [{ scale: pressed ? 0.985 : 1 }],
        paddingHorizontal: quiet ? 4 : 17,
        paddingVertical: 10,
        alignSelf: quiet ? "flex-start" : "stretch",
        justifyContent: "center",
        alignItems: "center",
        opacity: busy || pressed ? 0.72 : 1,
      })}
    >
      <Text
        style={{
          fontWeight: "700",
          fontSize: 15,
          color: quiet ? teal : danger ? "#963b31" : "white",
        }}
      >
        {busy ? "Memproses…" : title}
      </Text>
    </Pressable>
  );
}
function Input({ label, ...props }) {
  const [focused, setFocus] = useState(false);
  return (
    <View style={{ gap: 7 }}>
      <Text style={{ fontSize: 14, fontWeight: "600", color: ink }}>
        {label}
      </Text>
      <TextInput
        accessibilityLabel={label}
        autoCapitalize="none"
        placeholderTextColor="#718482"
        onFocus={() => setFocus(true)}
        onBlur={() => setFocus(false)}
        style={[
          S.input,
          focused && { borderColor: teal },
          props.multiline && { minHeight: 96, textAlignVertical: "top" },
        ]}
        {...props}
      />
    </View>
  );
}
function Card({ children }) {
  const compact = useWindowDimensions().width < 600;
  return (
    <View
      style={[S.card, compact && { padding: 20, borderRadius: 20, gap: 16 }]}
    >
      {children}
    </View>
  );
}
function Badge({ value }) {
  const colors = {
    terbuka: ["#d6f1df", "#195a39"],
    diterima: ["#d6f1df", "#195a39"],
    menunggu: ["#fff2ca", "#77570a"],
    ditolak: ["#ffebe7", "#873c35"],
    terjadwal: ["#eeebff", "#5146aa"],
    ditutup: ["#edf0f6", "#58657b"],
    "Sesi selesai": ["#edf0f6", "#58657b"],
    "Tidak hadir (alpa)": ["#ffebe7", "#873c35"],
    "Tidak hadir (izin ditolak)": ["#ffebe7", "#873c35"],
    Asisten: ["#eeebff", "#5146aa"],
    Asprak: ["#eeebff", "#5146aa"],
    Aslab: ["#fde8f3", "#8a2b62"],
    Praktikan: ["#e5f3ef", "#25654f"],
    "tepat waktu": ["#d6f1df", "#195a39"],
    terlambat: ["#ffebe7", "#873c35"],
    hadir: ["#d6f1df", "#195a39"],
    "izin (tidak hadir)": ["#fff2ca", "#77570a"],
    lunas: ["#d6f1df", "#195a39"],
    success: ["#d6f1df", "#195a39"],
    pending: ["#fff2ca", "#77570a"],
    "menunggu pembayaran": ["#fff2ca", "#77570a"],
    failed: ["#ffebe7", "#873c35"],
    "belum dibayar": ["#ffebe7", "#873c35"],
    berlangsung: ["#d6f1df", "#195a39"],
    diterima_row: ["#d6f1df", "#195a39"],
  };
  const [bg, fg] = colors[value] || ["#e8eeed", "#405955"];
  return (
    <View
      style={{
        alignSelf: "flex-start",
        backgroundColor: bg,
        borderRadius: 20,
        paddingHorizontal: 11,
        paddingVertical: 5,
      }}
    >
      <Text style={{ color: fg, fontSize: 12, fontWeight: "700" }}>
        {value.charAt(0).toUpperCase() + value.slice(1)}
      </Text>
    </View>
  );
}
function Banner({ title, detail, tag, status }) {
  return (
    <View style={S.hero}>
      <View
        pointerEvents="none"
        accessibilityElementsHidden
        style={{
          position: "absolute",
          right: -35,
          top: -65,
          width: 190,
          height: 190,
          borderRadius: 100,
          borderWidth: 32,
          borderColor: "#3a3568",
        }}
      />
      {tag && (
        <Text
          style={{
            color: "#c6c0ff",
            fontWeight: "700",
            letterSpacing: 1.3,
            fontSize: 12,
          }}
        >
          {tag}
        </Text>
      )}
      <Text accessibilityRole="header" style={S.heroTitle}>
        {title}
      </Text>
      {detail && <Text style={S.heroSub}>{detail}</Text>}
      {status && <Badge value={status} />}
    </View>
  );
}
function Entry({ title, detail, status, onPress }) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [
        S.card,
        S.row,
        { padding: 18, backgroundColor: pressed ? "#f2f0ff" : "white" },
      ]}
    >
      <View
        style={{ backgroundColor: "#efedff", borderRadius: 16, padding: 14 }}
      >
        <Text style={{ color: teal, fontSize: 20, fontWeight: "700" }}>
          {status ? "◷" : "▦"}
        </Text>
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 7 }}>
        <Text style={{ fontSize: 18, color: ink, fontWeight: "700" }}>
          {title}
        </Text>
        <Text style={S.small}>{detail}</Text>
        {status && <Badge value={status} />}
      </View>
      <Text style={{ color: teal, fontSize: 24 }}>›</Text>
    </Pressable>
  );
}
function Fold({ title, children }) {
  const [open, set] = useState(false);
  return (
    <Card>
      <Pressable
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        style={[S.row, { minHeight: 40 }]}
        onPress={() => set(!open)}
      >
        <Text style={{ flex: 1, fontWeight: "700", color: ink, fontSize: 17 }}>
          {title}
        </Text>
        <Text style={{ color: teal, fontSize: 21 }}>{open ? "−" : "+"}</Text>
      </Pressable>
      {open && children}
    </Card>
  );
}
function Note({ children }) {
  return (
    <View style={{ backgroundColor: "#edf0f8", borderRadius: 12, padding: 14 }}>
      <Text style={S.small}>{children}</Text>
    </View>
  );
}
function act(fn) {
  return async () => {
    try {
      await fn();
    } catch (e) {
      const codes = {
        "auth/invalid-credential": "Email atau kata sandi salah.",
        "auth/email-already-in-use": "Email sudah terdaftar.",
        "permission-denied": "Akses ditolak atau status data sudah berubah.",
        "auth/network-request-failed": "Gagal terhubung. Periksa koneksi.",
      };
      if (typeof document !== "undefined")
        return window.alert(codes[e.code] || e.message);
      Alert.alert("Tidak dapat menyimpan", codes[e.code] || e.message);
    }
  };
}
const confirm = confirmAction;
function required(v, n) {
  if (!v.trim() || v.trim().length > n)
    throw Error("Isi teks 1–" + n + " karakter.");
  return v.trim();
}
function useLive(ref, key, single = false) {
  const [state, put] = useState({});
  useEffect(() => {
    let active = true;
    const off = onSnapshot(
      ref(),
      { includeMetadataChanges: true },
      (snap) => {
        if (active)
          put({
            key,
            data: single
              ? snap.exists()
                ? { ...snap.data(), id: snap.id }
                : null
              : snap.docs.map((d) => ({ ...d.data(), id: d.id })),
            cache: snap.metadata.fromCache,
            pending: snap.metadata.hasPendingWrites,
          });
      },
      (e) => active && put({ key, error: e.message }),
    );
    return () => {
      active = false;
      off();
    };
  }, [key]);
  return state.key === key ? state : {};
}
function Live({ v, children }) {
  if (v.error)
    return <Text accessibilityRole="alert">Gagal memuat: {v.error}</Text>;
  if (v.data === undefined) return <Text>Memuat data…</Text>;
  return (
    <>
      {v.pending ? (
        <Text>Mengirim perubahan…</Text>
      ) : v.cache ? (
        <Text>Menunggu koneksi ke server…</Text>
      ) : null}
      {children}
    </>
  );
}

const fmt = (t) =>
  t?.toDate?.().toLocaleString("id-ID", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }) || "Menunggu server";
const rupiah = (n) => "Rp" + Number(n || 0).toLocaleString("id-ID");
export {
  Text,
  ink,
  teal,
  muted,
  border,
  S,
  Btn,
  Input,
  Card,
  Badge,
  Banner,
  Entry,
  Fold,
  Note,
  act,
  confirm,
  required,
  useLive,
  Live,
  fmt,
  rupiah,
};