import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import { CameraView, useCameraPermissions } from "expo-camera";
import { Btn, Input, Note, Text } from "./ui";

export default function QrScanner({ disabled, onSubmit }) {
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [manualToken, setManualToken] = useState("");
  const [error, setError] = useState("");
  const [, requestPermission] = useCameraPermissions();
  const scanLock = useRef(false);

  useEffect(() => {
    if (disabled && scanning) {
      setScanning(false);
    }
  }, [disabled, scanning]);

  async function startScan() {
    setError("");
    if (disabled) {
      setError("Sesi presensi belum dibuka atau sudah ditutup.");
      return;
    }
    let available = true;
    try {
      if (typeof CameraView.isAvailableAsync === "function") {
        available = await CameraView.isAvailableAsync();
      }
    } catch {
      available = false;
    }
    if (!available) {
      setError(
        "Kamera tidak tersedia pada perangkat atau browser ini. Gunakan kolom tempel kode QR manual di bawah.",
      );
      return;
    }
    try {
      const perm = await requestPermission();
      if (!perm?.granted) {
        setError(
          "Izin kamera ditolak. Aktifkan izin kamera pada perangkat/browser, atau tempel kode QR manual di bawah.",
        );
        return;
      }
    } catch {
      setError(
        "Tidak dapat meminta izin kamera. Gunakan kolom tempel kode QR manual di bawah.",
      );
      return;
    }
    scanLock.current = false;
    setScanning(true);
  }

  async function submitCode(raw) {
    setError("");
    try {
      await onSubmit(raw);
    } catch (e) {
      setError(
        e.message ||
          "Presensi QR gagal. Periksa kode QR, status sesi, dan lokasi lalu coba lagi.",
      );
    }
  }

  return (
    <View style={{ gap: 12 }}>
      <Note>
        Sesi ini mewajibkan kode QR dari Asprak/Aslab selain validasi lokasi
        perangkat.
      </Note>
      {scanning ? (
        <View style={{ gap: 10 }}>
          <View
            style={{
              height: 280,
              borderRadius: 14,
              overflow: "hidden",
              backgroundColor: "#141625",
            }}
          >
            <CameraView
              style={{ flex: 1 }}
              facing="back"
              barcodeScannerSettings={{ barcodeTypes: ["qr"] }}
              onMountError={(e) => {
                setScanning(false);
                setError(
                  `Kamera tidak dapat digunakan (${e?.message || "perangkat tidak mendukung"}). Gunakan kolom tempel kode QR manual di bawah.`,
                );
              }}
              onBarcodeScanned={async (result) => {
                if (scanLock.current) return;
                const code = String(result?.data || "").trim();
                if (!code) return;
                scanLock.current = true;
                setScanning(false);
                setManualToken(code);
                setBusy(true);
                try {
                  await submitCode(code);
                } finally {
                  setBusy(false);
                  scanLock.current = false;
                }
              }}
            />
          </View>
          <Btn
            tone="quiet"
            title="Tutup kamera"
            onPress={() => setScanning(false)}
          />
        </View>
      ) : (
        <Btn title="Pindai QR" onPress={startScan} />
      )}
      {busy && <Text>Memeriksa lokasi dan mencatat presensi…</Text>}
      <Input
        label="Kode QR (tempel manual jika kamera tidak tersedia)"
        placeholder="Tempel kode QR dari Asprak/Aslab"
        value={manualToken}
        onChangeText={(v) => {
          setManualToken(v);
          if (error) setError("");
        }}
      />
      <Btn
        title="Catat presensi dengan kode QR"
        onPress={() => submitCode(manualToken)}
      />
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: "#a72e43" }}>
          {error}
        </Text>
      )}
    </View>
  );
}
