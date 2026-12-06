import React, { useEffect, useRef, useState } from "react";
import { View } from "react-native";
import QRCode from "react-native-qrcode-svg";
import { callBackend } from "./backend";
import { Btn, Card, Note, S, Text, act, ink } from "./ui";

const REFRESH_LEAD_MS = 5000;

export default function QrPanel({ classId, session }) {
  const [visible, setVisible] = useState(false);
  const [qr, setQr] = useState(null);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);
  const mounted = useRef(true);
  const visibleRef = useRef(false);
  const refreshing = useRef(false);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(() => {
    visibleRef.current = visible;
  }, [visible]);

  useEffect(() => {
    if (session.status !== "terbuka" && visible) {
      setVisible(false);
      setQr(null);
      setError("");
    }
  }, [session.status, visible]);

  async function fetchToken() {
    if (refreshing.current) return;
    refreshing.current = true;
    try {
      const next = await callBackend("issueQrToken", {
        classId,
        sessionId: session.id,
      });
      if (!mounted.current || !visibleRef.current) return;
      setQr(next);
      setNow(Date.now());
      setError("");
      setCopied(false);
    } catch (e) {
      if (!mounted.current || !visibleRef.current) return;
      setError(e.message || "Gagal memperbarui kode QR.");
    } finally {
      refreshing.current = false;
    }
  }

  useEffect(() => {
    if (!visible || session.status !== "terbuka") return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [visible, session.status]);

  useEffect(() => {
    if (!visible || session.status !== "terbuka" || !qr) return;
    if (qr.expiresAt - now <= REFRESH_LEAD_MS) {
      fetchToken();
    }
  }, [visible, session.status, qr, now]);

  if (session.status !== "terbuka") return null;

  async function showQr() {
    setError("");
    await callBackend("setQrMode", {
      classId,
      sessionId: session.id,
      enabled: true,
    });
    const first = await callBackend("issueQrToken", {
      classId,
      sessionId: session.id,
    });
    if (!mounted.current) return;
    setQr(first);
    setNow(Date.now());
    setCopied(false);
    setVisible(true);
  }

  async function hideQr() {
    setVisible(false);
    setQr(null);
    setError("");
    await callBackend("setQrMode", {
      classId,
      sessionId: session.id,
      enabled: false,
    });
  }

  if (!visible) {
    return (
      <Card>
        <Text style={S.brand}>PRESENSI QR CODE</Text>
        {session.qrRequired ? (
          <Note>
            Mode QR presensi sedang aktif. Praktikan wajib memindai atau
            menempel kode QR selain validasi lokasi.
          </Note>
        ) : (
          <Note>
            Opsional: wajibkan praktikan memindai kode QR dinamis selain
            validasi lokasi perangkat.
          </Note>
        )}
        <Btn title="Tampilkan QR presensi" onPress={act(showQr)} />
        {session.qrRequired && (
          <Btn
            tone="danger"
            title="Matikan mode QR"
            onPress={act(() =>
              callBackend("setQrMode", {
                classId,
                sessionId: session.id,
                enabled: false,
              }),
            )}
          />
        )}
      </Card>
    );
  }

  const remaining = qr ? Math.max(0, Math.ceil((qr.expiresAt - now) / 1000)) : 0;

  return (
    <Card>
      <Text style={S.brand}>QR PRESENSI AKTIF</Text>
      <Text style={S.small}>
        Minta praktikan memindai kode QR ini di halaman presensi. Lokasi
        perangkat tetap divalidasi oleh server.
      </Text>
      {qr && (
        <View
          style={{
            alignSelf: "center",
            backgroundColor: "#ffffff",
            padding: 16,
            borderRadius: 16,
            borderWidth: 1,
            borderColor: "#e3e7f0",
          }}
        >
          <QRCode value={qr.token} size={220} color={ink} backgroundColor="#ffffff" />
        </View>
      )}
      <Text style={{ textAlign: "center", fontWeight: "700", color: ink }}>
        {remaining > 0
          ? `Berlaku ${remaining} detik (diperbarui otomatis)`
          : "Memperbarui kode QR…"}
      </Text>
      {!!error && (
        <Text accessibilityRole="alert" style={{ color: "#963b31" }}>
          {error}
        </Text>
      )}
      {qr && (
        <Note>
          Kode cadangan untuk tempel manual:{"\n"}
          <Text selectable style={{ fontWeight: "600", color: ink }}>
            {qr.token}
          </Text>
        </Note>
      )}
      {qr &&
        typeof navigator !== "undefined" &&
        typeof navigator.clipboard?.writeText === "function" && (
          <Btn
            tone="quiet"
            title={copied ? "Kode disalin" : "Salin kode cadangan"}
            onPress={act(async () => {
              await navigator.clipboard.writeText(qr.token);
              setCopied(true);
            })}
          />
        )}
      <Btn tone="danger" title="Sembunyikan QR" onPress={act(hideQr)} />
    </Card>
  );
}
