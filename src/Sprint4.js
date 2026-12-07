// Sprint 4 — Aslab (manajemen laboratorium, bulk insert, dashboard) dan
// Praktikan (tagihan denda, pembayaran Tripay, riwayat pembayaran).
import React, { useEffect, useMemo, useState } from "react";
import {
  View,
  Pressable,
  Platform,
  Share,
  Linking,
  ScrollView,
  TextInput,
} from "react-native";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  onSnapshot,
  query,
  where,
  writeBatch,
  updateDoc,
} from "firebase/firestore";
import { db } from "../client";
import { callBackend } from "./backend";
import { locate } from "./location";
import {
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
  Fold,
  Note,
  act,
  confirm,
  fmt,
  rupiah,
} from "./ui";

/* ---------- utilitas ---------- */
export const DEFAULT_GRACE = 15,
  DEFAULT_FINE = 10000;
export function parseCsv(text) {
  const lines = String(text || "")
    .replace(/^﻿/, "")
    .split(/\r?\n/)
    .filter((l) => l.trim());
  if (!lines.length) return [];
  const delim =
    lines[0].split(";").length > lines[0].split(",").length ? ";" : ",";
  const split = (line) => {
    const out = [];
    let cur = "",
      q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (q) {
        if (ch === '"') {
          if (line[i + 1] === '"') {
            cur += '"';
            i++;
          } else q = false;
        } else cur += ch;
      } else if (ch === '"') q = true;
      else if (ch === delim) {
        out.push(cur);
        cur = "";
      } else cur += ch;
    }
    out.push(cur);
    return out.map((s) => s.trim());
  };
  const header = split(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((l) => {
    const cells = split(l);
    return Object.fromEntries(header.map((h, i) => [h, cells[i] ?? ""]));
  });
}
export const TEMPLATES = {
  laboratorium: {
    file: "template-bulk-laboratorium.csv",
    body:
      "nama_laboratorium,lokasi,latitude,longitude,radius_meter,toleransi_menit,denda_rupiah\n" +
      "Lab Pemrograman Mobile A,Gedung Informatika Lt.2 R.201,-7.047849,110.440836,100,15,10000\n" +
      "Lab Pemrograman Mobile B,Gedung Informatika Lt.2 R.202,-7.047900,110.440900,100,15,10000\n" +
      "Lab Pemrograman Mobile C,,,,,,\n",
  },
  praktikan: {
    file: "template-bulk-praktikan.csv",
    body:
      "email_atau_uid,laboratorium\n" +
      "praktikan1@contoh.ac.id,Lab Pemrograman Mobile A\n" +
      "praktikan2@contoh.ac.id,Lab Pemrograman Mobile B\n" +
      "praktikan3@contoh.ac.id,\n",
  },
  asprak: {
    file: "template-bulk-asprak.csv",
    body:
      "email_atau_uid,laboratorium\n" +
      "asprak1@contoh.ac.id,Lab Pemrograman Mobile A\n" +
      "asprak2@contoh.ac.id,\n",
  },
};
export async function downloadTemplate(kind) {
  const t = TEMPLATES[kind];
  if (Platform.OS === "web") {
    const url = URL.createObjectURL(
      new Blob(["﻿" + t.body], { type: "text/csv;charset=utf-8" }),
    );
    const a = document.createElement("a");
    a.href = url;
    a.download = t.file;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } else await Share.share({ title: t.file, message: t.body });
}
function openUrl(url) {
  if (Platform.OS === "web") window.open(url, "_blank", "noopener");
  else return Linking.openURL(url);
}
const toInt = (v, d) =>
  String(v ?? "").trim() === "" ? d : Number(String(v).trim());
function labErrors(r) {
  const e = [];
  if (!r.title.trim()) e.push("nama kosong");
  else if (r.title.trim().length > 100) e.push("nama > 100 karakter");
  if (r.location.length > 150) e.push("lokasi > 150 karakter");
  const lat = Number(r.latitude),
    lon = Number(r.longitude),
    rad = Number(r.radius),
    g = Number(r.grace),
    f = Number(r.fine);
  if (!String(r.latitude).trim() || !Number.isFinite(lat) || Math.abs(lat) > 90)
    e.push("latitude kosong/tidak valid");
  if (
    !String(r.longitude).trim() ||
    !Number.isFinite(lon) ||
    Math.abs(lon) > 180
  )
    e.push("longitude kosong/tidak valid");
  if (!Number.isFinite(rad) || rad < 10 || rad > 1000)
    e.push("radius 10–1000 m");
  if (!Number.isInteger(g) || g < 0 || g > 240) e.push("toleransi 0–240 menit");
  if (!Number.isInteger(f) || f < 0 || f > 1000000 || (f > 0 && f < 1000))
    e.push("denda 0 atau 1.000–1.000.000");
  return e;
}
function labDoc(r, course, uid) {
  return {
    title: r.title.trim(),
    course: course.trim(),
    location: r.location.trim(),
    latitude: Number(r.latitude),
    longitude: Number(r.longitude),
    radius: Number(r.radius),
    graceMinutes: Number(r.grace),
    fineAmount: Number(r.fine),
    owner: uid,
    members: [],
    aspraks: [],
    archived: false,
  };
}
function Pills({ value, options, onChange }) {
  return (
    <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
      {options.map(([v, label]) => (
        <Pressable
          key={v}
          accessibilityRole="radio"
          accessibilityState={{ checked: value === v }}
          onPress={() => onChange(v)}
          style={{
            paddingHorizontal: 14,
            paddingVertical: 9,
            borderRadius: 20,
            borderWidth: 1,
            borderColor: value === v ? teal : border,
            backgroundColor: value === v ? "#efedff" : "#fff",
          }}
        >
          <Text
            style={{
              color: value === v ? teal : ink,
              fontWeight: value === v ? "700" : "400",
              fontSize: 14,
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
export { Pills };
function Stat({ value, label, tone = "#efedff" }) {
  return (
    <View
      style={{
        flexGrow: 1,
        flexBasis: 140,
        padding: 16,
        borderRadius: 16,
        backgroundColor: tone,
        gap: 2,
      }}
    >
      <Text style={{ fontSize: 24, fontWeight: "800", color: ink }}>
        {value}
      </Text>
      <Text style={S.small}>{label}</Text>
    </View>
  );
}
function MiniInput({ label, value, onChangeText, width = 120, error }) {
  return (
    <View style={{ gap: 4, flexGrow: 1, flexBasis: width }}>
      <Text style={{ fontSize: 12, color: muted }}>{label}</Text>
      <TextInput
        accessibilityLabel={label}
        value={String(value ?? "")}
        onChangeText={onChangeText}
        autoCapitalize="none"
        style={[
          S.input,
          { minHeight: 40, paddingVertical: 8, fontSize: 14 },
          error && { borderColor: "#d0604f", backgroundColor: "#fff6f4" },
        ]}
      />
    </View>
  );
}
function FilePicker({ onText }) {
  if (Platform.OS !== "web") return null;
  return (
    <View style={{ gap: 6 }}>
      <Text style={{ fontSize: 14, fontWeight: "600" }}>
        Unggah file CSV (hasil isi template)
      </Text>
      <input
        type="file"
        accept=".csv,text/csv,text/plain"
        aria-label="Unggah file CSV"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (!f) return;
          const reader = new FileReader();
          reader.onload = () => onText(String(reader.result || ""));
          reader.readAsText(f);
          e.target.value = "";
        }}
      />
    </View>
  );
}
function CsvSource({ kind, onRows }) {
  const [text, T] = useState("");
  return (
    <View style={{ gap: 12 }}>
      <Btn
        tone="quiet"
        title={"⬇ Unduh template " + TEMPLATES[kind].file}
        onPress={act(() => downloadTemplate(kind))}
      />
      <FilePicker onText={(t) => onRows(parseCsv(t))} />
      <Input
        label="Atau tempel isi CSV di sini"
        multiline
        value={text}
        onChangeText={T}
        placeholder={TEMPLATES[kind].body.split("\n")[0]}
      />
      <Btn
        title="Baca data"
        onPress={act(async () => {
          const rows = parseCsv(text);
          if (!rows.length)
            throw Error("Data kosong. Sertakan baris header seperti template.");
          onRows(rows);
        })}
      />
    </View>
  );
}

/* ---------- data bersama ---------- */
// Mendengarkan sesi dari setiap laboratorium yang dikelola.
export function useLabSessions(labs) {
  const ids = labs.map((l) => l.id).join(",");
  const [map, M] = useState({});
  useEffect(() => {
    const offs = labs.map((l) =>
      onSnapshot(
        collection(db, "classes", l.id, "sessions"),
        (snap) =>
          M((m) => ({
            ...m,
            [l.id]: snap.docs.map((d) => ({
              ...d.data(),
              id: d.id,
              classId: l.id,
            })),
          })),
        () => M((m) => ({ ...m, [l.id]: [] })),
      ),
    );
    return () => offs.forEach((o) => o());
  }, [ids]);
  return map;
}
function useQueryRows(make, key) {
  const [state, S2] = useState({});
  useEffect(
    () =>
      onSnapshot(
        make(),
        (snap) =>
          S2({ key, rows: snap.docs.map((d) => ({ ...d.data(), id: d.id })) }),
        (e) => S2({ key, error: e.message }),
      ),
    [key],
  );
  return state.key === key ? state : {};
}
function useNames(uids) {
  const key = uids.join(",");
  const [names, N] = useState({});
  useEffect(() => {
    let alive = true;
    Promise.all(
      uids.map((u) =>
        getDoc(doc(db, "profiles", u))
          .then((d) => [u, d.data()?.name || "(profil belum diisi)"])
          .catch(() => [u, "(tidak dapat dibaca)"]),
      ),
    ).then((rows) => alive && N(Object.fromEntries(rows)));
    return () => {
      alive = false;
    };
  }, [key]);
  return names;
}

/* ---------- form laboratorium (single insert / edit) ---------- */
export function LabForm({ lab, u, course: defaultCourse = "", onDone }) {
  const [course, Co] = useState(lab?.course ?? defaultCourse),
    [r, R] = useState({
      title: lab?.title || "",
      location: lab?.location || "",
      latitude: String(lab?.latitude ?? ""),
      longitude: String(lab?.longitude ?? ""),
      radius: String(lab?.radius ?? 100),
      grace: String(lab?.graceMinutes ?? DEFAULT_GRACE),
      fine: String(lab?.fineAmount ?? DEFAULT_FINE),
    });
  const set = (k) => (v) => R((x) => ({ ...x, [k]: v }));
  return (
    <Card>
      <Text style={{ fontSize: 20, fontWeight: "700" }}>
        {lab ? "Kelola informasi laboratorium" : "Tambah laboratorium"}
      </Text>
      <Input label="Mata kuliah" value={course} onChangeText={Co} />
      <Input label="Nama laboratorium" value={r.title} onChangeText={set("title")} />
      <Input
        label="Lokasi (gedung/ruang)"
        value={r.location}
        onChangeText={set("location")}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <MiniInput label="Latitude" value={r.latitude} onChangeText={set("latitude")} />
        <MiniInput label="Longitude" value={r.longitude} onChangeText={set("longitude")} />
      </View>
      <Btn
        tone="quiet"
        title="Isi koordinat dari lokasi perangkat"
        onPress={act(async () => {
          const p = await locate();
          R((x) => ({
            ...x,
            latitude: String(p.latitude),
            longitude: String(p.longitude),
          }));
        })}
      />
      <Text style={S.brand}>CAKUPAN & KEBIJAKAN PRESENSI</Text>
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <MiniInput
          label="Radius presensi (m)"
          value={r.radius}
          onChangeText={set("radius")}
        />
        <MiniInput
          label="Toleransi terlambat (menit)"
          value={r.grace}
          onChangeText={set("grace")}
        />
        <MiniInput
          label="Denda per keterlambatan (Rp)"
          value={r.fine}
          onChangeText={set("fine")}
        />
      </View>
      <Note>
        Presensi tepat waktu bila dilakukan paling lambat waktu mulai sesi +
        toleransi. Lewat dari itu dinyatakan terlambat dan otomatis mendapat satu
        tagihan denda bernominal tetap.
      </Note>
      <Btn
        title="Simpan laboratorium"
        onPress={act(async () => {
          const errs = labErrors(r);
          if (!course.trim()) errs.unshift("mata kuliah kosong");
          if (errs.length) throw Error("Periksa: " + errs.join(", ") + ".");
          const d = labDoc(r, course, u.uid);
          if (lab) {
            const { members, aspraks, owner, archived, ...info } = d;
            await updateDoc(doc(db, "classes", lab.id), info);
          } else {
            const b = writeBatch(db);
            b.set(doc(collection(db, "classes")), d);
            await b.commit();
          }
          onDone?.();
        })}
      />
      {onDone && <Btn tone="quiet" title="Batal" onPress={onDone} />}
    </Card>
  );
}

/* ---------- bulk insert laboratorium ---------- */
function BulkLabs({ u, onDone }) {
  const [course, Co] = useState(""),
    [rows, R] = useState(null),
    [done, D] = useState("");
  const load = (data) =>
    R(
      data.map((x, i) => ({
        key: i + "-" + Date.now(),
        title: x.nama_laboratorium || x.nama || "",
        location: x.lokasi || "",
        latitude: x.latitude || "",
        longitude: x.longitude || "",
        radius: String(toInt(x.radius_meter || x.radius, 100)),
        grace: String(toInt(x.toleransi_menit, DEFAULT_GRACE)),
        fine: String(toInt(x.denda_rupiah, DEFAULT_FINE)),
        accept: true,
      })),
    );
  const patch = (key, d) =>
    R((list) => list.map((x) => (x.key === key ? { ...x, ...d } : x)));
  const accepted = (rows || []).filter((x) => x.accept);
  return (
    <Card>
      <Text style={{ fontSize: 20, fontWeight: "700" }}>
        Bulk insert laboratorium
      </Text>
      <Text style={S.small}>
        Membuat sejumlah laboratorium sekaligus untuk satu mata kuliah.
      </Text>
      <Input label="Mata kuliah" value={course} onChangeText={Co} />
      {!rows ? (
        <CsvSource kind="laboratorium" onRows={load} />
      ) : (
        <>
          <Text style={S.brand}>
            TINJAU {rows.length} BARIS · {accepted.length} DITERIMA
          </Text>
          <ScrollView
            nestedScrollEnabled
            style={{ maxHeight: 560 }}
            contentContainerStyle={{ gap: 10 }}
          >
            {rows.map((x, i) => {
              const errs = labErrors(x);
              return (
                <View
                  key={x.key}
                  style={{
                    borderWidth: 1,
                    borderColor: !x.accept
                      ? border
                      : errs.length
                        ? "#f0b8ae"
                        : "#bfe3cc",
                    backgroundColor: x.accept ? "#fff" : "#f4f5f9",
                    borderRadius: 14,
                    padding: 12,
                    gap: 8,
                    opacity: x.accept ? 1 : 0.65,
                  }}
                >
                  <View style={[S.row, { justifyContent: "space-between" }]}>
                    <Text style={{ fontWeight: "700" }}>Baris {i + 1}</Text>
                    <Pills
                      value={x.accept ? "y" : "n"}
                      options={[
                        ["y", "Terima"],
                        ["n", "Tolak"],
                      ]}
                      onChange={(v) => patch(x.key, { accept: v === "y" })}
                    />
                  </View>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                    <MiniInput
                      label="Nama"
                      width={200}
                      value={x.title}
                      error={!x.title.trim()}
                      onChangeText={(v) => patch(x.key, { title: v })}
                    />
                    <MiniInput
                      label="Lokasi"
                      width={200}
                      value={x.location}
                      onChangeText={(v) => patch(x.key, { location: v })}
                    />
                    <MiniInput
                      label="Latitude"
                      value={x.latitude}
                      error={errs.some((e) => e.startsWith("latitude"))}
                      onChangeText={(v) => patch(x.key, { latitude: v })}
                    />
                    <MiniInput
                      label="Longitude"
                      value={x.longitude}
                      error={errs.some((e) => e.startsWith("longitude"))}
                      onChangeText={(v) => patch(x.key, { longitude: v })}
                    />
                    <MiniInput
                      label="Radius m"
                      width={80}
                      value={x.radius}
                      error={errs.some((e) => e.startsWith("radius"))}
                      onChangeText={(v) => patch(x.key, { radius: v })}
                    />
                    <MiniInput
                      label="Toleransi mnt"
                      width={80}
                      value={x.grace}
                      error={errs.some((e) => e.startsWith("toleransi"))}
                      onChangeText={(v) => patch(x.key, { grace: v })}
                    />
                    <MiniInput
                      label="Denda Rp"
                      width={90}
                      value={x.fine}
                      error={errs.some((e) => e.startsWith("denda"))}
                      onChangeText={(v) => patch(x.key, { fine: v })}
                    />
                  </View>
                  {x.accept && !!errs.length && (
                    <Text style={{ color: "#a33a2f", fontSize: 13 }}>
                      Lengkapi: {errs.join(", ")}
                    </Text>
                  )}
                </View>
              );
            })}
          </ScrollView>
          <Btn
            title={`Simpan ${accepted.length} laboratorium`}
            onPress={act(async () => {
              if (!course.trim()) throw Error("Isi mata kuliah terlebih dahulu.");
              if (!accepted.length) throw Error("Tidak ada baris diterima.");
              const bad = accepted.findIndex((x) => labErrors(x).length);
              if (bad >= 0)
                throw Error(
                  "Masih ada baris diterima yang belum valid. Perbaiki atau tolak barisnya.",
                );
              const b = writeBatch(db);
              accepted.forEach((x) =>
                b.set(doc(collection(db, "classes")), labDoc(x, course, u.uid)),
              );
              await b.commit();
              D(`${accepted.length} laboratorium ${course} tersimpan.`);
              R(null);
            })}
          />
          <Btn tone="quiet" title="Ulangi dari file lain" onPress={() => R(null)} />
        </>
      )}
      {!!done && <Note>{done}</Note>}
      <Btn tone="quiet" title="Tutup" onPress={onDone} />
    </Card>
  );
}

/* ---------- bulk insert praktikan / asprak ---------- */
function findLab(labs, name) {
  const n = String(name || "")
    .trim()
    .toLowerCase();
  return n ? labs.find((l) => l.title.trim().toLowerCase() === n) : null;
}
function personState(row, labs, kind) {
  const lab = labs.find((l) => l.id === row.labId);
  if (row.checking) return { error: "memeriksa akun…" };
  if (!row.user) return { error: "belum diperiksa" };
  if (!row.user.found) return { error: "akun tidak ditemukan" };
  const wantRole = kind === "asprak" ? "asprak" : "praktikan";
  if (row.user.role !== wantRole)
    return { error: `akun berperan ${row.user.role}, bukan ${wantRole}` };
  if (!lab) return { error: "pilih laboratorium tujuan" };
  if (kind === "praktikan" && !row.user.hasProfile)
    return { error: "praktikan belum menyimpan profil nama" };
  const list = kind === "asprak" ? lab.aspraks || [] : lab.members;
  if (list.includes(row.user.uid))
    return { error: "sudah terdaftar di laboratorium ini" };
  if (kind === "praktikan") {
    const other = labs.find(
      (l) =>
        l.id !== lab.id &&
        (l.course || "") === (lab.course || "") &&
        l.members.includes(row.user.uid),
    );
    if (other) return { info: `akan dipindah dari ${other.title}` };
  }
  return { info: "siap ditambahkan" };
}
function BulkPeople({ kind, labs, target, onDone }) {
  const [rows, R] = useState(null),
    [defaultLab, DL] = useState(target || labs[0]?.id || ""),
    [done, D] = useState("");
  const label = kind === "asprak" ? "asprak" : "praktikan";
  async function lookup(list) {
    const ids = list.map((x) => x.input.trim()).filter(Boolean);
    if (!ids.length) return list;
    const res = await callBackend("lookupUsers", { identifiers: ids });
    return list.map((x) => {
      const user = res.users.find(
        (u) => u.input.toLowerCase() === x.input.trim().toLowerCase(),
      );
      return { ...x, user: user || { found: false }, checking: false };
    });
  }
  async function load(data) {
    const list = data
      .map((x, i) => ({
        key: i + "-" + Date.now(),
        input: x.email_atau_uid || x.email || x.uid || "",
        labId: findLab(labs, x.laboratorium)?.id || defaultLab,
        accept: true,
        checking: true,
      }))
      .filter((x) => x.input.trim());
    if (!list.length) throw Error("Kolom email_atau_uid kosong.");
    R(list);
    const checked = await lookup(list);
    R(
      checked.map((x) => ({
        ...x,
        accept: !personState(x, labs, kind).error,
      })),
    );
  }
  const patch = (key, d) =>
    R((list) => list.map((x) => (x.key === key ? { ...x, ...d } : x)));
  const accepted = (rows || []).filter(
    (x) => x.accept && !personState(x, labs, kind).error,
  );
  return (
    <Card>
      <Text style={{ fontSize: 20, fontWeight: "700" }}>
        Bulk insert {label} ke laboratorium
      </Text>
      <Text style={S.small}>
        Akun harus sudah terdaftar di aplikasi. Kolom laboratorium boleh kosong;
        baris kosong memakai laboratorium tujuan di bawah.
      </Text>
      <Text style={{ fontWeight: "600" }}>Laboratorium tujuan default</Text>
      <Pills
        value={defaultLab}
        options={labs.map((l) => [l.id, l.title])}
        onChange={DL}
      />
      {!rows ? (
        <CsvSource kind={kind} onRows={(r) => load(r).catch((e) => D(e.message))} />
      ) : (
        <>
          <Text style={S.brand}>
            TINJAU {rows.length} BARIS · {accepted.length} AKAN DISIMPAN
          </Text>
          <ScrollView
            nestedScrollEnabled
            style={{ maxHeight: 560 }}
            contentContainerStyle={{ gap: 10 }}
          >
            {rows.map((x, i) => {
              const st = personState(x, labs, kind);
              return (
                <View
                  key={x.key}
                  style={{
                    borderWidth: 1,
                    borderColor: !x.accept
                      ? border
                      : st.error
                        ? "#f0b8ae"
                        : "#bfe3cc",
                    backgroundColor: x.accept ? "#fff" : "#f4f5f9",
                    borderRadius: 14,
                    padding: 12,
                    gap: 8,
                  }}
                >
                  <View style={[S.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                    <Text style={{ fontWeight: "700" }}>
                      Baris {i + 1}
                      {x.user?.name ? " · " + x.user.name : ""}
                    </Text>
                    <Pills
                      value={x.accept ? "y" : "n"}
                      options={[
                        ["y", "Terima"],
                        ["n", "Tolak"],
                      ]}
                      onChange={(v) => patch(x.key, { accept: v === "y" })}
                    />
                  </View>
                  <View style={[S.row, { flexWrap: "wrap", alignItems: "flex-end" }]}>
                    <MiniInput
                      label="Email atau UID"
                      width={240}
                      value={x.input}
                      error={!!st.error}
                      onChangeText={(v) =>
                        patch(x.key, { input: v, user: null })
                      }
                    />
                    {!x.user && (
                      <Btn
                        tone="quiet"
                        title="Periksa ulang"
                        onPress={act(async () => {
                          patch(x.key, { checking: true });
                          const [y] = await lookup([x]);
                          patch(x.key, y);
                        })}
                      />
                    )}
                  </View>
                  <Pills
                    value={x.labId}
                    options={labs.map((l) => [l.id, l.title])}
                    onChange={(v) => patch(x.key, { labId: v })}
                  />
                  <Text
                    style={{
                      fontSize: 13,
                      color: st.error ? "#a33a2f" : "#24684a",
                    }}
                  >
                    {st.error ? "⚠ " + st.error : "✓ " + st.info}
                  </Text>
                </View>
              );
            })}
          </ScrollView>
          <Btn
            title={`Simpan ${accepted.length} ${label}`}
            onPress={act(async () => {
              if (!accepted.length)
                throw Error("Tidak ada baris valid yang diterima.");
              const simulated = new Map(
                labs.map((l) => [l.id, [...l.members]]),
              );
              const items = [];
              for (const x of accepted) {
                const lab = labs.find((l) => l.id === x.labId);
                if (kind === "asprak") {
                  items.push({
                    action: "addAsprak",
                    classId: x.labId,
                    uid: x.user.uid,
                  });
                } else {
                  const other = labs.find(
                    (l) =>
                      l.id !== x.labId &&
                      (l.course || "") === (lab.course || "") &&
                      (simulated.get(l.id) || []).includes(x.user.uid),
                  );
                  if (other) {
                    items.push({
                      action: "moveMember",
                      fromClassId: other.id,
                      toClassId: x.labId,
                      uid: x.user.uid,
                    });
                    simulated.set(
                      other.id,
                      simulated.get(other.id).filter((m) => m !== x.user.uid),
                    );
                  } else {
                    items.push({
                      action: "addMember",
                      classId: x.labId,
                      uid: x.user.uid,
                    });
                  }
                  const targetList = simulated.get(x.labId) || [];
                  if (!targetList.includes(x.user.uid))
                    targetList.push(x.user.uid);
                  simulated.set(x.labId, targetList);
                }
              }
              const res = await callBackend("updateRoster", {
                action: "batch",
                items,
              });
              D(
                `${accepted.length} ${label} tersimpan pada ${res.updatedClasses} laboratorium.`,
              );
              R(null);
            })}
          />
          <Btn tone="quiet" title="Ulangi dari file lain" onPress={() => R(null)} />
        </>
      )}
      {!!done && <Note>{done}</Note>}
      <Btn tone="quiet" title="Tutup" onPress={onDone} />
    </Card>
  );
}

/* ---------- anggota satu laboratorium (single insert, hapus, pindah) ---------- */
export function MembersPanel({ c, labs, manage }) {
  const names = useNames([...c.members, ...(c.aspraks || [])]);
  const [who, W] = useState(""),
    [kind, K] = useState("praktikan"),
    [moving, M] = useState(null),
    [movingAsprak, MA] = useState(null);
  const siblings = labs.filter(
    (l) => l.id !== c.id && (l.course || "") === (c.course || ""),
  );
  const others = siblings.length ? siblings : labs.filter((l) => l.id !== c.id);
  const allOtherLabs = labs.filter((l) => l.id !== c.id);
  async function move(uid, to) {
    await callBackend("updateRoster", {
      action: "moveMember",
      fromClassId: c.id,
      toClassId: to,
      uid,
    });
    M(null);
  }
  async function moveAsprak(uid, to) {
    await callBackend("updateRoster", {
      action: "moveAsprak",
      fromClassId: c.id,
      toClassId: to,
      uid,
    });
    MA(null);
  }
  return (
    <>
      <Fold title={`Praktikan (${c.members.length})`}>
        {!c.members.length && <Note>Belum ada praktikan.</Note>}
        {c.members.map((id) => (
          <View
            key={id}
            style={{ borderBottomWidth: 1, borderColor: border, paddingBottom: 10, gap: 6 }}
          >
            <Text style={{ fontWeight: "600" }}>{names[id] || "…"}</Text>
            <Text selectable style={[S.small, { fontSize: 12 }]}>
              {id}
            </Text>
            {manage && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Btn
                  tone="quiet"
                  title={moving === id ? "Batal pindah" : "Pindahkan ke lab lain"}
                  onPress={() => M(moving === id ? null : id)}
                />
                <Btn
                  tone="quiet"
                  title="Keluarkan"
                  onPress={() =>
                    confirm("Keluarkan praktikan dari laboratorium ini?", () =>
                      callBackend("updateRoster", {
                        action: "removeMember",
                        classId: c.id,
                        uid: id,
                      }),
                    )
                  }
                />
              </View>
            )}
            {manage && moving === id && (
              <View style={{ gap: 8 }}>
                <Text style={S.small}>Pilih laboratorium tujuan:</Text>
                {!others.length && <Note>Belum ada laboratorium lain.</Note>}
                <Pills
                  value=""
                  options={others.map((l) => [l.id, l.title])}
                  onChange={(to) =>
                    confirm(
                      `Pindahkan ${names[id] || "praktikan"} ke ${labs.find((l) => l.id === to)?.title}? Jadwal tidak ikut berubah.`,
                      () => move(id, to),
                    )
                  }
                />
              </View>
            )}
          </View>
        ))}
      </Fold>
      <Fold title={`Asprak (${(c.aspraks || []).length})`}>
        {!(c.aspraks || []).length && <Note>Belum ada asprak.</Note>}
        {(c.aspraks || []).map((id) => (
          <View
            key={id}
            style={{ borderBottomWidth: 1, borderColor: border, paddingBottom: 10, gap: 6 }}
          >
            <Text style={{ fontWeight: "600" }}>{names[id] || id}</Text>
            {manage && (
              <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 8 }}>
                <Btn
                  tone="quiet"
                  title={
                    movingAsprak === id ? "Batal pindah" : "Pindahkan ke lab lain"
                  }
                  onPress={() => MA(movingAsprak === id ? null : id)}
                />
                <Btn
                  tone="quiet"
                  title="Lepas"
                  onPress={() =>
                    confirm("Lepas asprak dari laboratorium ini?", () =>
                      callBackend("updateRoster", {
                        action: "removeAsprak",
                        classId: c.id,
                        uid: id,
                      }),
                    )
                  }
                />
              </View>
            )}
            {manage && movingAsprak === id && (
              <View style={{ gap: 8 }}>
                <Text style={S.small}>Pilih laboratorium tujuan:</Text>
                {!allOtherLabs.length && (
                  <Note>Belum ada laboratorium lain.</Note>
                )}
                <Pills
                  value=""
                  options={allOtherLabs.map((l) => [l.id, l.title])}
                  onChange={(to) =>
                    confirm(
                      `Pindahkan ${names[id] || "asprak"} ke ${labs.find((l) => l.id === to)?.title}? Jadwal tidak ikut dipindah.`,
                      () => moveAsprak(id, to),
                    )
                  }
                />
              </View>
            )}
          </View>
        ))}
      </Fold>
      {manage && (
        <Fold title="Single insert praktikan / asprak">
          <Pills
            value={kind}
            options={[
              ["praktikan", "Praktikan"],
              ["asprak", "Asprak"],
            ]}
            onChange={K}
          />
          <Input label="Email atau UID akun" value={who} onChangeText={W} />
          <Btn
            title={"Tambahkan " + kind}
            onPress={act(async () => {
              if (!who.trim()) throw Error("Isi email atau UID.");
              const [user] = (
                await callBackend("lookupUsers", { identifiers: [who.trim()] })
              ).users;
              const st = personState(
                { input: who, user, labId: c.id },
                labs,
                kind,
              );
              if (st.error) throw Error("Tidak dapat ditambahkan: " + st.error);
              if (kind === "asprak") {
                await callBackend("updateRoster", {
                  action: "addAsprak",
                  classId: c.id,
                  uid: user.uid,
                });
              } else {
                const other = labs.find(
                  (l) =>
                    l.id !== c.id &&
                    (l.course || "") === (c.course || "") &&
                    l.members.includes(user.uid),
                );
                await callBackend(
                  "updateRoster",
                  other
                    ? {
                        action: "moveMember",
                        fromClassId: other.id,
                        toClassId: c.id,
                        uid: user.uid,
                      }
                    : {
                        action: "addMember",
                        classId: c.id,
                        uid: user.uid,
                      },
                );
              }
              W("");
            })}
          />
        </Fold>
      )}
    </>
  );
}

/* ---------- daftar laboratorium Aslab ---------- */
export function LabsScreen({ u, labs, archived = [], open }) {
  const [mode, Mo] = useState(null),
    [course, Co] = useState("semua");
  const courses = [...new Set(labs.map((l) => l.course || "Tanpa mata kuliah"))];
  const shown = labs.filter(
    (l) => course === "semua" || (l.course || "Tanpa mata kuliah") === course,
  );
  if (mode === "single")
    return <LabForm u={u} course={course === "semua" ? "" : course} onDone={() => Mo(null)} />;
  if (mode === "bulk-lab") return <BulkLabs u={u} onDone={() => Mo(null)} />;
  if (mode === "bulk-praktikan" || mode === "bulk-asprak") {
    if (!labs.length)
      return (
        <Card>
          <Note>Buat laboratorium terlebih dahulu.</Note>
          <Btn tone="quiet" title="Kembali" onPress={() => Mo(null)} />
        </Card>
      );
    return (
      <BulkPeople
        kind={mode === "bulk-asprak" ? "asprak" : "praktikan"}
        labs={labs}
        onDone={() => Mo(null)}
      />
    );
  }
  return (
    <>
      <Banner
        tag="MANAJEMEN LABORATORIUM"
        title="Laboratorium saya"
        detail={`${labs.length} laboratorium · ${courses.length} mata kuliah`}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        {[
          ["single", "+ Tambah lab"],
          ["bulk-lab", "Bulk insert lab"],
          ["bulk-praktikan", "Bulk insert praktikan"],
          ["bulk-asprak", "Bulk insert asprak"],
        ].map(([m, t]) => (
          <View key={m} style={{ flexGrow: 1, flexBasis: 180 }}>
            <Btn title={t} tone={m === "single" ? "primary" : "quiet"} onPress={() => Mo(m)} />
          </View>
        ))}
      </View>
      {courses.length > 1 && (
        <Pills
          value={course}
          options={[["semua", "Semua"], ...courses.map((c) => [c, c])]}
          onChange={Co}
        />
      )}
      {!shown.length && (
        <Note>
          Belum ada laboratorium. Tambahkan satu per satu atau gunakan bulk insert
          berdasarkan mata kuliah.
        </Note>
      )}
      {shown.map((l) => (
        <Pressable
          key={l.id}
          accessibilityRole="button"
          onPress={() => open(l.id)}
          style={({ pressed }) => [
            S.card,
            { padding: 18, gap: 6, backgroundColor: pressed ? "#f2f0ff" : "#fff" },
          ]}
        >
          <Text style={S.brand}>{(l.course || "TANPA MATA KULIAH").toUpperCase()}</Text>
          <Text style={{ fontSize: 18, fontWeight: "700" }}>{l.title}</Text>
          <Text style={S.small}>
            {l.location || "Lokasi belum diisi"}
            {Number.isFinite(l.latitude)
              ? ` · ${l.latitude}, ${l.longitude} · radius ${l.radius} m`
              : " · koordinat belum diatur"}
          </Text>
          <Text style={S.small}>
            {l.members.length} praktikan · {(l.aspraks || []).length} asprak ·
            toleransi {l.graceMinutes ?? DEFAULT_GRACE} menit · denda{" "}
            {rupiah(l.fineAmount ?? DEFAULT_FINE)}
          </Text>
        </Pressable>
      ))}
      <Fold title={`Arsip laboratorium (${archived.length})`}>
        {!archived.length && <Note>Tidak ada laboratorium yang diarsipkan.</Note>}
        {archived.map((l) => (
          <View
            key={l.id}
            style={{ borderBottomWidth: 1, borderColor: border, paddingBottom: 10, gap: 4 }}
          >
            <Text style={S.brand}>{(l.course || "TANPA MATA KULIAH").toUpperCase()}</Text>
            <Text style={{ fontWeight: "700" }}>{l.title}</Text>
            <Text style={S.small}>
              {l.members.length} praktikan · {(l.aspraks || []).length} asprak ·
              jadwal, presensi, dan denda tetap tersimpan
            </Text>
            <Btn
              tone="quiet"
              title="Pulihkan laboratorium"
              onPress={() =>
                confirm(`Pulihkan ${l.title}? Lab kembali aktif beserta jadwalnya.`, () =>
                  updateDoc(doc(db, "classes", l.id), { archived: false }),
                )
              }
            />
          </View>
        ))}
      </Fold>
    </>
  );
}

/* ---------- dashboard keberlangsungan laboratorium ---------- */
function periodRange(kind) {
  const s = new Date();
  s.setHours(0, 0, 0, 0);
  if (kind === "minggu") s.setDate(s.getDate() - ((s.getDay() + 6) % 7));
  if (kind === "bulan") s.setDate(1);
  const e = new Date(s);
  if (kind === "hari") e.setDate(e.getDate() + 1);
  else if (kind === "minggu") e.setDate(e.getDate() + 7);
  else e.setMonth(e.getMonth() + 1);
  return [s.getTime(), e.getTime()];
}
const ms = (t) => t?.toMillis?.() ?? 0;
function HistoryRow({ s, lab }) {
  const [count, C] = useState(null);
  useEffect(() => {
    getDocs(collection(db, "classes", s.classId, "sessions", s.id, "records"))
      .then((snap) => {
        const r = snap.docs.map((d) => d.data());
        const hadir = r.filter((x) => x.kind === "hadir").length;
        const telat = r.filter((x) => x.late).length;
        const izin = r.filter(
          (x) => x.kind === "izin" && x.decision === "diterima",
        ).length;
        const izinDitolak = r.filter(
          (x) => x.kind === "izin" && x.decision === "ditolak",
        ).length;
        const menunggu = r.filter(
          (x) => x.kind === "izin" && x.decision === "menunggu",
        ).length;
        const alpa = Math.max(
          0,
          (lab?.members?.length || 0) - hadir - izin - izinDitolak - menunggu,
        );
        C({ hadir, telat, izin, izinDitolak, menunggu, alpa });
      })
      .catch(() => C(false));
  }, [s.id, lab?.members?.length]);
  return (
    <View style={{ borderBottomWidth: 1, borderColor: border, paddingVertical: 10, gap: 3 }}>
      <Text style={{ fontWeight: "700" }}>
        {s.title} · {lab?.title}
      </Text>
      <Text style={S.small}>{fmt(s.at)}</Text>
      <Text style={S.small}>
        {count === null
          ? "Menghitung kehadiran…"
          : count === false
            ? "Rekap tidak dapat dibaca."
            : `${count.hadir} hadir (${count.telat} terlambat) · ${count.izin} izin (tidak hadir) · ${count.izinDitolak} izin ditolak · ${count.alpa} alpa${count.menunggu ? ` · ${count.menunggu} menunggu` : ""}`}
      </Text>
    </View>
  );
}
export function Dashboard({ u, labs }) {
  const [period, P] = useState("minggu"),
    [now, N] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => N(Date.now()), 30000);
    return () => clearInterval(t);
  }, []);
  const sessionsMap = useLabSessions(labs);
  const fines = useQueryRows(
    () => query(collection(db, "fines"), where("manager", "==", u.uid)),
    "fines-" + u.uid,
  );
  const payments = useQueryRows(
    () => query(collection(db, "payments"), where("manager", "==", u.uid)),
    "payments-" + u.uid,
  );
  const [from, to] = periodRange(period);
  const all = Object.values(sessionsMap)
    .flat()
    .filter((s) => s.status !== "diarsipkan");
  const inPeriod = all.filter((s) => ms(s.at) >= from && ms(s.at) < to);
  const ongoing = inPeriod
    .filter((s) => s.status === "terbuka")
    .sort((a, b) => ms(a.at) - ms(b.at));
  const upcoming = inPeriod
    .filter((s) => s.status === "terjadwal" && ms(s.at) >= now)
    .sort((a, b) => ms(a.at) - ms(b.at));
  const history = inPeriod
    .filter((s) => s.status === "ditutup")
    .sort((a, b) => ms(b.at) - ms(a.at))
    .slice(0, 30);
  const students = new Set(labs.flatMap((l) => l.members));
  const finesIn = (fines.rows || []).filter(
    (f) => ms(f.created) >= from && ms(f.created) < to,
  );
  const paid = (payments.rows || [])
    .filter((p) => p.status === "success")
    .filter((p) => ms(p.updated) >= from && ms(p.updated) < to)
    .sort((a, b) => ms(b.updated) - ms(a.updated));
  const labOf = (id) => labs.find((l) => l.id === id);
  return (
    <>
      <Banner
        tag="DASHBOARD ASLAB"
        title="Keberlangsungan laboratorium"
        detail={`Periode: ${new Date(from).toLocaleDateString("id-ID")} – ${new Date(to - 1).toLocaleDateString("id-ID")}`}
      />
      <Pills
        value={period}
        options={[
          ["hari", "Hari ini"],
          ["minggu", "Minggu ini"],
          ["bulan", "Bulan ini"],
        ]}
        onChange={P}
      />
      <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
        <Stat value={labs.length} label="Laboratorium" />
        <Stat value={students.size} label="Praktikan" tone="#e7f4ef" />
        <Stat value={ongoing.length} label="Sesi berlangsung" tone="#fff1d3" />
        <Stat value={inPeriod.length} label="Sesi dalam periode" tone="#edf0f8" />
      </View>
      <Card>
        <Text style={S.brand}>STATUS SETIAP LABORATORIUM</Text>
        {!labs.length && <Note>Belum ada laboratorium.</Note>}
        {labs.map((l) => {

            // Hanya mengambil sesi dalam periode terpilih
            const ss = (sessionsMap[l.id] || []).filter(
              (s) => ms(s.at) >= from && ms(s.at) < to
            );

            const open = ss.find(
              (s) => s.status === "terbuka"
            );

            const next = ss
              .filter(
                (s) =>
                  s.status === "terjadwal" &&
                  ms(s.at) >= now
              )
              .sort((a, b) => ms(a.at) - ms(b.at))[0];
            return (
            <View
              key={l.id}
              style={{ borderBottomWidth: 1, borderColor: border, paddingBottom: 10, gap: 4 }}
            >
              <View style={[S.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
                <Text style={{ fontWeight: "700", flex: 1 }}>{l.title}</Text>
                <Badge
                  value={open ? "berlangsung" : next ? "terjadwal" : "ditutup"}
                />
              </View>
              <Text style={S.small}>
                📍 {l.location || "-"}
                {Number.isFinite(l.latitude)
                  ? ` (${l.latitude}, ${l.longitude}; radius ${l.radius} m)`
                  : ""}
              </Text>
              <Text style={S.small}>
                🕑{" "}
                {open
                  ? `Berlangsung: ${open.title} · mulai ${fmt(open.at)}`
                  : next
                    ? `Berikutnya: ${next.title} · ${fmt(next.at)}`
                    : "Tidak ada jadwal mendatang"}
              </Text>
            </View>
          );
        })}
      </Card>
      <Card>
        <Text style={S.brand}>JADWAL BERLANGSUNG & AKAN DATANG</Text>
        {!ongoing.length && !upcoming.length && (
          <Note>Tidak ada jadwal berlangsung atau akan datang pada periode ini.</Note>
        )}
        {[...ongoing, ...upcoming].map((s) => (
          <View key={s.classId + s.id} style={[S.row, { flexWrap: "wrap" }]}>
            <Badge value={s.status === "terbuka" ? "berlangsung" : "terjadwal"} />
            <Text style={{ flex: 1 }}>
              {s.title} · {labOf(s.classId)?.title} · {fmt(s.at)}
            </Text>
          </View>
        ))}
      </Card>
      <Card>
        <Text style={S.brand}>RIWAYAT KEGIATAN LABORATORIUM</Text>
        {!history.length && <Note>Belum ada sesi selesai pada periode ini.</Note>}
        {history.map((s) => (
          <HistoryRow key={s.classId + s.id} s={s} lab={labOf(s.classId)} />
        ))}
      </Card>
      <Card>
        <Text style={S.brand}>RIWAYAT KEUANGAN DENDA</Text>
        {(fines.error || payments.error) && (
          <Text accessibilityRole="alert">
            Gagal memuat: {fines.error || payments.error}
          </Text>
        )}
        <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 10 }}>
          <Stat
            value={rupiah(finesIn.reduce((a, f) => a + f.amount, 0))}
            label={`${finesIn.length} tagihan dibuat`}
          />
          <Stat
            value={rupiah(paid.reduce((a, p) => a + p.amount, 0))}
            label={`${paid.length} pembayaran berhasil`}
            tone="#e7f4ef"
          />
          <Stat
            value={rupiah(
              finesIn
                .filter((f) => f.status !== "lunas")
                .reduce((a, f) => a + f.amount, 0),
            )}
            label="Belum lunas"
            tone="#ffebe7"
          />
        </View>
        {!paid.length && !finesIn.length && (
          <Note>Belum ada transaksi denda pada periode ini.</Note>
        )}
        {finesIn
          .sort((a, b) => ms(b.created) - ms(a.created))
          .map((f) => (
            <View key={f.id} style={[S.row, { flexWrap: "wrap" }]}>
              <Badge value={f.status} />
              <Text style={{ flex: 1 }}>
                {f.name} · {f.sessionTitle} · {f.classTitle} · {rupiah(f.amount)} ·{" "}
                {fmt(f.created)}
              </Text>
            </View>
          ))}
      </Card>
    </>
  );
}

/* ---------- praktikan: tagihan & riwayat pembayaran ---------- */
export function FinesScreen({ u }) {
  const fines = useQueryRows(
    () => query(collection(db, "fines"), where("uid", "==", u.uid)),
    "my-fines-" + u.uid,
  );
  const payments = useQueryRows(
    () => query(collection(db, "payments"), where("uid", "==", u.uid)),
    "my-payments-" + u.uid,
  );
  const [msg, M] = useState(""),
    [paying, Pay] = useState(null),
    [channelsByFine, Ch] = useState({});
  async function choose(f) {
    if (paying === f.id) return Pay(null);
    Pay(f.id);
    if (!channelsByFine[f.id])
      try {
        const res = await callBackend("paymentChannels", { fineId: f.id });
        Ch((prev) => ({ ...prev, [f.id]: res.channels || [] }));
      } catch (e) {
        Pay(null);
        throw e;
      }
  }
  const list = (fines.rows || []).sort((a, b) => ms(b.created) - ms(a.created));
  const history = (payments.rows || []).sort(
    (a, b) => ms(b.created) - ms(a.created),
  );
  const outstanding = list
    .filter((f) => f.status !== "lunas")
    .reduce((a, f) => a + f.amount, 0);
  return (
    <>
      <Banner
        tag="DENDA KETERLAMBATAN"
        title="Tagihan & pembayaran"
        detail={`${list.length} tagihan · belum lunas ${rupiah(outstanding)}`}
      />
      <Note>
        Pembayaran memakai Tripay Sandbox (uang simulasi). Status lunas
        ditetapkan backend setelah verifikasi Tripay, dan tidak mengubah
        status kehadiran Anda.
      </Note>
      {!!msg && <Note>{msg}</Note>}
      <Text style={S.brand}>DAFTAR TAGIHAN</Text>
      {fines.error && <Text accessibilityRole="alert">Gagal memuat: {fines.error}</Text>}
      {!fines.rows && !fines.error && <Text>Memuat tagihan…</Text>}
      {fines.rows && !list.length && <Note>Tidak ada tagihan denda. 🎉</Note>}
      {list.map((f) => (
        <Card key={f.id}>
          <View style={[S.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
            <Text style={{ fontSize: 18, fontWeight: "700", flex: 1 }}>
              {f.sessionTitle}
            </Text>
            <Badge value={f.status} />
          </View>
          <Text style={S.small}>
            {f.classTitle} · sesi {fmt(f.sessionAt)}
          </Text>
          <View style={{ gap: 4 }}>
            <Text>Terlambat {f.lateMinutes} menit (toleransi {f.graceMinutes} menit)</Text>
            <Text>Nominal denda tetap: {rupiah(f.amount)}</Text>
            <Text style={S.small}>Tanggal tagihan: {fmt(f.created)}</Text>
          </View>
          {f.status !== "lunas" && (
            <Btn
              title={
                paying === f.id
                  ? "Batal pilih metode"
                  : f.status === "menunggu pembayaran"
                    ? "Lanjutkan / ganti metode pembayaran"
                    : "Bayar via Tripay"
              }
              onPress={act(() => choose(f))}
            />
          )}
          {paying === f.id && (
            <View style={{ gap: 8 }}>
              <Text style={{ fontWeight: "600" }}>Pilih metode pembayaran</Text>
              {!channelsByFine[f.id] && <Text>Memuat metode pembayaran…</Text>}
              {channelsByFine[f.id] && !channelsByFine[f.id].length && (
                <Note>
                  Tidak ada metode pembayaran Tripay yang sesuai dengan nominal{" "}
                  {rupiah(f.amount)}. Hubungi Aslab untuk penyesuaian nominal
                  atau bantuan pembayaran.
                </Note>
              )}
              {channelsByFine[f.id]?.map((ch) => (
                <Pressable
                  key={ch.code}
                  accessibilityRole="button"
                  onPress={act(async () => {
                    const r = await callBackend("createPayment", {
                      fineId: f.id,
                      method: ch.code,
                    });
                    Pay(null);
                    M(
                      "Halaman pembayaran Tripay dibuka. Setelah membayar, status diperbarui otomatis lewat callback, atau tekan Periksa status.",
                    );
                    await openUrl(r.redirectUrl);
                  })}
                  style={({ pressed }) => ({
                    borderWidth: 1,
                    borderColor: border,
                    borderRadius: 12,
                    padding: 12,
                    backgroundColor: pressed ? "#f2f0ff" : "#fff",
                  })}
                >
                  <Text style={{ fontWeight: "700" }}>{ch.name}</Text>
                  <Text style={S.small}>
                    {ch.group}
                    {ch.fee ? " · biaya layanan " + rupiah(ch.fee) : ""}
                  </Text>
                </Pressable>
              ))}
            </View>
          )}
          {f.lastOrderId && f.status !== "lunas" && (
            <Btn
              tone="quiet"
              title="Periksa status pembayaran"
              onPress={act(async () => {
                const r = await callBackend("checkPayment", {
                  orderId: f.lastOrderId,
                });
                M(r.message || "Status terbaru: " + r.status);
              })}
            />
          )}
        </Card>
      ))}
      <Text style={S.brand}>RIWAYAT PEMBAYARAN</Text>
      {payments.error && (
        <Text accessibilityRole="alert">Gagal memuat: {payments.error}</Text>
      )}
      {payments.rows && !history.length && <Note>Belum ada transaksi.</Note>}
      {history.map((p) => (
        <Card key={p.id}>
          <View style={[S.row, { justifyContent: "space-between", flexWrap: "wrap" }]}>
            <Text style={{ fontWeight: "700", flex: 1 }}>{p.sessionTitle}</Text>
            <Badge value={p.status} />
          </View>
          <Text style={S.small}>{p.classTitle}</Text>
          <Text>
            Nominal: {rupiah(p.amount)}
            {p.totalCharged && p.totalCharged !== p.amount
              ? ` (dibayar ${rupiah(p.totalCharged)} termasuk biaya layanan)`
              : ""}
          </Text>
          {p.payCode && p.status === "pending" && (
            <Text selectable>Kode bayar: {p.payCode}</Text>
          )}
          {p.status === "pending" && p.checkoutUrl && (
            <Btn
              tone="quiet"
              title="Buka halaman pembayaran"
              onPress={() => openUrl(p.checkoutUrl)}
            />
          )}
          <Text style={S.small}>Tanggal tagihan: {fmt(p.fineCreated)}</Text>
          <Text style={S.small}>
            Waktu transaksi: {p.transactionTime || fmt(p.created)}
            {p.paymentType ? " · " + p.paymentType : ""}
          </Text>
          <Text style={[S.small, { fontSize: 12 }]}>Order ID: {p.id}</Text>
        </Card>
      ))}
    </>
  );
}
