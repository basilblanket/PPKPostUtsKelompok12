import React, { useEffect, useState, useRef } from "react";
import {
  Alert,
  Platform,
  useWindowDimensions,
  View,
  Text as NativeText,
  TextInput,
  Pressable,
  ScrollView,
  SafeAreaView,
  StatusBar,
  StyleSheet,
} from "react-native";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import {
  collection,
  doc,
  query,
  where,
  onSnapshot,
  addDoc,
  setDoc,
  updateDoc,
  arrayUnion,
  arrayRemove,
  serverTimestamp,
  Timestamp,
  getDoc,
  deleteField,
} from "firebase/firestore";
import { auth, db, configured } from "./client";
import SchedulePicker from "./SchedulePicker";
import ConfirmHost, { confirmAction } from "./src/Confirm";
import {
  MapsScreen,
  AttendanceScreen,
  LabPicker,
  NotificationsPanel,
} from "./src/Sprint3";
import {
  Dashboard,
  LabsScreen,
  LabForm,
  MembersPanel,
  FinesScreen,
  DEFAULT_GRACE,
  DEFAULT_FINE,
} from "./src/Sprint4";
import LocalDemo from "./src/LocalDemo";
import QrPanel from "./src/QrPanel";
import AccountSettings from "./src/AccountSettings";
import { disablePush } from "./src/notifications";
import { callBackend } from "./src/backend";

import {
  useFonts,
  DMSans_400Regular,
  DMSans_600SemiBold,
  DMSans_700Bold,
} from "@expo-google-fonts/dm-sans";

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
} from "./src/ui";
function LoginArt() {
  return (
    <View
      accessible={false}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={{
        height: 114,
        overflow: "hidden",
        justifyContent: "center",
        alignItems: "center",
        flexDirection: "row",
        gap: 6,
      }}
    >
      {[26, 48, 72, 96, 110, 96, 72, 48, 26].map((h, i) => (
        <View
          key={i}
          style={{
            width: 19,
            height: h,
            borderRadius: 10,
            backgroundColor: ["#9286d8", "#c2b7f3", "#eee7ff"][i % 3],
            transform: [{ rotate: "24deg" }],
          }}
        />
      ))}
    </View>
  );
}
function Login() {
  const [reg, R] = useState(false),
    [email, E] = useState(""),
    [pass, P] = useState("");
  const wide = useWindowDimensions().width >= 740;
  return (
    <View
      style={{
        flexDirection: wide ? "row" : "column",
        gap: 16,
        marginTop: wide ? 36 : 0,
      }}
    >
      <View
        style={[
          S.hero,
          {
            flex: wide ? 1 : undefined,
            justifyContent: "space-between",
            gap: 18,
          },
        ]}
      >
        <View style={{ gap: 10 }}>
          <Text style={S.heroTitle}>
            {wide ? "Ruang Praktikum" : "Portal praktikum"}
          </Text>
          <Text style={S.heroSub}>
            Jadwal, presensi, dan izin praktikum dalam satu ruang.
          </Text>
        </View>
        {wide && <LoginArt />}
      </View>
      <View style={{ flex: wide ? 1 : undefined }}>
        <Card>
          <Text style={S.title}>{reg ? "Buat akun" : "Masuk"}</Text>
          <Input
            label="Email"
            keyboardType="email-address"
            value={email}
            onChangeText={E}
          />
          <Input
            label="Kata sandi"
            secureTextEntry
            value={pass}
            onChangeText={P}
          />
          <Btn
            title={reg ? "Daftar" : "Masuk"}
            onPress={act(async () => {
              if (!email.trim().includes("@") || pass.length < 6)
                throw Error(
                  "Masukkan email dan kata sandi minimal 6 karakter.",
                );
              await (
                reg
                  ? createUserWithEmailAndPassword
                  : signInWithEmailAndPassword
              )(auth, email.trim(), pass);
            })}
          />
          <Btn
            tone="quiet"
            title={reg ? "Sudah punya akun" : "Daftar sebagai praktikan"}
            onPress={() => R(!reg)}
          />
        </Card>
      </View>
    </View>
  );
}
// Peran dari custom claims: aslab (pengelola lab), asisten (asprak), praktikan.
const ROLE_LABEL = { aslab: "Aslab", asprak: "Asprak", praktikan: "Praktikan" };
function Account({ u }) {
  const profile = useLive(() => doc(db, "profiles", u.uid), u.uid, true),
    [name, N] = useState(""),
    [role, R] = useState(null),
    [error, E] = useState("");
  useEffect(() => {
    u.getIdTokenResult(true)
      .then((r) =>
        R(
          r.claims.aslab === true
            ? "aslab"
            : r.claims.asisten === true
              ? "asprak"
              : "praktikan",
        ),
      )
      .catch((e) => E(e.message));
  }, [u]);
  return (
    <>
      <View
        style={[
          S.row,
          {
            flexWrap: "wrap",
            justifyContent: "space-between",
            backgroundColor: "#fff",
            borderWidth: 1,
            borderColor: border,
            borderRadius: 18,
            padding: 14,
          },
        ]}
      >
        <View style={{ flex: 1, gap: 4 }}>
          <Badge value={role === null ? "Memuat peran" : ROLE_LABEL[role]} />
          <Text style={S.small}>
            {profile.data?.name ? profile.data.name + " · " : ""}
            {u.email}
          </Text>
        </View>
        <Btn
          tone="quiet"
          title="Keluar"
          onPress={act(async () => {
            await disablePush(u.uid);
            await signOut(auth);
          })}
        />
      </View>
      {error ? <Text>{error}</Text> : null}
      {u.email && profile.data ? (
        <AccountSettings u={u} name={profile.data.name} />
      ) : null}
      <Live v={profile}>
        {profile.data ? (
          role !== null && <Home u={u} role={role} name={profile.data.name} />
        ) : (
          <Card>
            <Input label="Nama lengkap" value={name} onChangeText={N} />
            <Btn
              title="Simpan profil"
              onPress={act(() =>
                setDoc(doc(db, "profiles", u.uid), {
                  name: required(name, 80),
                }),
              )}
            />
          </Card>
        )}
      </Live>
    </>
  );
}
// Daftar laboratorium/kelas sesuai peran. Asprak melihat lab yang
// menugaskannya serta kelas lama yang ia buat sebelum Sprint 4.
function useClasses(u, role) {
  const [state, put] = useState({});
  const key = u.uid + role;
  useEffect(() => {
    const col = collection(db, "classes");
    const queries =
      role === "aslab"
        ? [query(col, where("owner", "==", u.uid))]
        : role === "asprak"
          ? [
              query(col, where("aspraks", "array-contains", u.uid)),
              query(col, where("owner", "==", u.uid)),
            ]
          : [query(col, where("members", "array-contains", u.uid))];
    const parts = queries.map(() => null);
    let failed = null;
    const emit = () =>
      put(
        failed
          ? { key, error: failed }
          : parts.every(Boolean)
            ? {
                key,
                data: [
                  ...new Map(
                    parts.flat().map((c) => [c.id, c]),
                  ).values(),
                ],
                cache: false,
              }
            : { key },
      );
    const offs = queries.map((q, i) =>
      onSnapshot(
        q,
        (snap) => {
          parts[i] = snap.docs.map((d) => ({ ...d.data(), id: d.id }));
          emit();
        },
        (e) => {
          failed = e.message;
          emit();
        },
      ),
    );
    return () => offs.forEach((o) => o());
  }, [key]);
  return state.key === key ? state : {};
}
function Tabs({ value, onChange, items }) {
  return (
    <View
      accessibilityRole="tablist"
      style={{
        flexDirection: "row",
        flexWrap: "wrap",
        gap: 6,
        backgroundColor: "#eceef7",
        borderRadius: 16,
        padding: 5,
      }}
    >
      {items.map(([v, label]) => (
        <Pressable
          key={v}
          accessibilityRole="tab"
          accessibilityState={{ selected: value === v }}
          onPress={() => onChange(v)}
          style={{
            flexGrow: 1,
            paddingVertical: 10,
            paddingHorizontal: 12,
            borderRadius: 12,
            alignItems: "center",
            backgroundColor: value === v ? "#fff" : "transparent",
          }}
        >
          <Text
            style={{
              fontSize: 14,
              fontWeight: value === v ? "700" : "400",
              color: value === v ? teal : muted,
            }}
          >
            {label}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
function Home({ u, role, name }) {
  const staff = role !== "praktikan";
  const [page, Page] = useState(role === "aslab" ? "dashboard" : "classes");
  const [cid, C] = useState(null);
  const list = useClasses(u, role);
  const rows = (list.data || []).filter((c) => !c.archived),
    selected = rows.find((c) => c.id === cid);
  const tabs =
    role === "aslab"
      ? [
          ["dashboard", "Dashboard"],
          ["classes", "Laboratorium"],
          ["maps", "Peta"],
          ["notifications", "Notifikasi"],
        ]
      : role === "asprak"
        ? [
            ["classes", "Kelas & sesi"],
            ["maps", "Peta"],
            ["notifications", "Notifikasi"],
          ]
        : [
            ["classes", "Kelas"],
            ["fines", "Tagihan"],
            ["maps", "Peta"],
            ["notifications", "Notifikasi"],
          ];
  const go = (p) => {
    C(null);
    Page(p);
  };
  let content;
  if (page === "maps")
    content = (
      <MapsScreen
        {...{ u, staff, role }}
        classes={rows}
        back={() => go("classes")}
      />
    );
  else if (page === "notifications") content = <NotificationsPanel u={u} />;
  else if (page === "fines") content = <FinesScreen u={u} />;
  else if (page === "dashboard")
    content = (
      <Live v={list}>
        <Dashboard u={u} labs={rows} />
      </Live>
    );
  else
    content = (
      <Live v={list}>
        {selected ? (
          <ClassView
            key={cid}
            c={selected}
            labs={rows}
            {...{ u, role, name }}
            back={() => C(null)}
          />
        ) : role === "aslab" ? (
          <LabsScreen
            u={u}
            labs={rows}
            archived={(list.data || []).filter((c) => c.archived)}
            open={C}
          />
        ) : (
          <>
            <Banner
              title={role === "asprak" ? "Kelas yang saya ampu" : "Kelas saya"}
              detail={name + "  ·  " + rows.length + " kelas aktif"}
            />
            {!staff && (
              <Fold title="UID untuk didaftarkan Aslab">
                <Text selectable style={S.small}>
                  {u.uid}
                </Text>
                <Text style={S.small}>
                  Aslab dapat menambahkan Anda memakai email akun atau UID ini.
                </Text>
              </Fold>
            )}
            {rows.map((c) => (
              <Entry
                key={c.id}
                detail={
                  (c.course ? c.course + " · " : "") +
                  c.members.length +
                  " peserta" +
                  (c.location ? " · " + c.location : "")
                }
                title={c.title}
                onPress={() => C(c.id)}
              />
            ))}
            {!rows.length && (
              <Note>
                {role === "asprak"
                  ? "Belum ada laboratorium yang menugaskan Anda. Hubungi Aslab."
                  : "Belum terdaftar di laboratorium mana pun."}
              </Note>
            )}
          </>
        )}
      </Live>
    );
  return (
    <>
      <Tabs value={page} onChange={go} items={tabs} />
      {content}
    </>
  );
}
function ClassView({ c, labs, u, role, name, back }) {
  const staff = role !== "praktikan",
    manager = role === "aslab" && c.owner === u.uid;
  const [sid, I] = useState(null),
    [editing, Ed] = useState(false);
  const path = ["classes", c.id],
    ref = doc(db, ...path),
    list = useLive(() => collection(db, ...path, "sessions"), c.id);
  const rows = (list.data || [])
      .filter((s) => s.status !== "diarsipkan")
      .sort((a, b) => a.at - b.at),
    s = rows.find((x) => x.id === sid);
  if (s)
    return (
      <Session
        key={s.id}
        {...{ c, s, u, staff, name }}
        back={() => I(null)}
      />
    );
  if (editing)
    return <LabForm lab={c} u={u} onDone={() => Ed(false)} />;
  const coords = Number.isFinite(c.latitude);
  return (
    <>
      <Btn
        tone="quiet"
        title={role === "aslab" ? "‹ Semua laboratorium" : "‹ Semua kelas"}
        onPress={back}
      />
      <Banner
        title={c.title}
        tag={(c.course || "KELAS PRAKTIKUM").toUpperCase()}
        detail={
          c.members.length +
          " praktikan · " +
          (c.aspraks || []).length +
          " asprak" +
          (c.location ? " · " + c.location : "")
        }
      />
      <Card>
        <Text style={S.brand}>KETENTUAN PRESENSI & DENDA</Text>
        <Text style={S.small}>
          📍{" "}
          {coords
            ? `${c.latitude}, ${c.longitude} · radius ${c.radius} m`
            : "Memakai lokasi fisik yang dipilih pada setiap sesi"}
        </Text>
        <Text style={S.small}>
          ⏱ Toleransi keterlambatan {c.graceMinutes ?? DEFAULT_GRACE} menit ·
          denda tetap {rupiah(c.fineAmount ?? DEFAULT_FINE)} per keterlambatan
          {c.graceMinutes === undefined && c.fineAmount === undefined
            ? " (nilai bawaan)"
            : ""}
        </Text>
        {manager ? (
          <Btn
            tone="quiet"
            title="Kelola informasi, lokasi, radius, toleransi & denda"
            onPress={() => Ed(true)}
          />
        ) : (
          staff && (
            <Text style={[S.small, { fontSize: 12 }]}>
              Toleransi dan nominal denda berlaku untuk semua sesi di
              laboratorium ini dan diatur oleh Aslab.
            </Text>
          )
        )}
      </Card>
      <Text style={S.brand}>JADWAL PRAKTIKUM</Text>
      <Live v={list}>
        {rows.map((x) => (
          <Entry
            key={x.id}
            title={x.title}
            status={x.status}
            detail={fmt(x.at)}
            onPress={() => I(x.id)}
          />
        ))}
        {!rows.length && <Note>Belum ada sesi terjadwal.</Note>}
      </Live>
      {staff && (
        <>
          <Editor
            c={c}
            save={(d) =>
              addDoc(collection(db, ...path, "sessions"), {
                ...d,
                status: "terjadwal",
              })
            }
          />
          <MembersPanel c={c} labs={labs} manage={manager} />
          {manager && (
            <Fold title="Arsipkan laboratorium">
              <Note>
                Laboratorium beserta jadwalnya disembunyikan; riwayat presensi dan
                denda tetap tersimpan.
              </Note>
              <Btn
                tone="danger"
                title="Arsipkan laboratorium"
                onPress={() =>
                  confirm("Arsipkan laboratorium beserta jadwal?", () =>
                    updateDoc(ref, { archived: true }),
                  )
                }
              />
            </Fold>
          )}
        </>
      )}
    </>
  );
}
function local(t) {
  const d = t.toDate();
  return new Date(+d - d.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16)
    .replace("T", " ");
}
function Editor({ c, s, save }) {
  const [title, T] = useState(s?.title || ""),
    [time, D] = useState(s ? local(s.at) : ""),
    [labId, Lab] = useState(s?.labId || "");
  const ownPlace = Number.isFinite(c?.latitude);
  return (
    <Fold title={s ? "Edit jadwal sesi" : "Tambah sesi"}>
      <Input label="Nama praktikum" value={title} onChangeText={T} />
      {ownPlace && (
        <Note>
          Presensi memakai lokasi & radius laboratorium ini. Pilih lokasi fisik
          lain hanya bila sesi diadakan di tempat berbeda.
        </Note>
      )}
      <LabPicker value={labId} onChange={Lab} />
      {ownPlace && !!labId && (
        <Btn tone="quiet" title="Pakai lokasi laboratorium ini" onPress={() => Lab("")} />
      )}
      <SchedulePicker
        value={time}
        onChange={D}
        minimumDate={local(Timestamp.now()).slice(0, 10)}
      />
      <Text style={S.small}>
        Jam ini adalah waktu mulai sesi. Presensi setelah{" "}
        {c?.graceMinutes ?? DEFAULT_GRACE} menit dari jam mulai dihitung
        terlambat dan dikenai denda {rupiah(c?.fineAmount ?? DEFAULT_FINE)}{" "}
        (diatur Aslab di pengaturan laboratorium).
      </Text>
      <Btn
        title="Simpan jadwal"
        onPress={act(async () => {
          const dt = new Date(time.replace(" ", "T"));
          if (
            !/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(time) ||
            !Number.isFinite(+dt) ||
            local(Timestamp.fromDate(dt)) !== time
          )
            throw Error("Tanggal atau waktu tidak valid.");
          const today = new Date();
          today.setHours(0, 0, 0, 0);
          if (dt < today && (!s || time !== local(s.at)))
            throw Error("Tanggal praktikum tidak boleh sebelum hari ini.");
          if (!labId && !ownPlace)
            throw Error("Pilih laboratorium untuk sesi ini.");
          await save({
            ...(labId ? { labId } : s?.labId ? { labId: deleteField() } : {}),
            title: required(title, 100),
            at: Timestamp.fromDate(dt),
          });
          if (!s) {
            T("");
            D("");
          }
        })}
      />
    </Fold>
  );
}
// Label kehadiran: izin yang disetujui tetap "izin (tidak hadir)";
// izin ditolak tampil "Tidak hadir (izin ditolak)".
function recordLabel(r) {
  if (r.kind === "hadir") return r.attendance || "hadir";
  if (r.decision === "diterima") return "izin (tidak hadir)";
  if (r.decision === "ditolak") return "Tidak hadir (izin ditolak)";
  return r.decision;
}
function Session({ c, s, u, staff, name, back }) {
  const path = ["classes", c.id, "sessions", s.id],
    ref = doc(db, ...path),
    [reason, R] = useState(""),
    [attendance, Attend] = useState(false);
  const rec = useLive(
    () =>
      staff
        ? collection(db, ...path, "records")
        : doc(db, ...path, "records", u.uid),
    c.id + "/" + s.id + "/" + u.uid + "/" + staff,
    !staff,
  );
  const rows = staff ? rec.data || [] : rec.data ? [rec.data] : [];
  const names = useMemberNames(staff ? c.members : []);
  const missing = staff
    ? c.members.filter((m) => !rows.some((r) => r.id === m))
    : [];
  const submit = (kind) =>
    setDoc(doc(db, ...path, "records", u.uid), {
      kind,
      name,
      created: serverTimestamp(),
      ...(kind === "izin"
        ? {
            reason: required(reason, 1500),
            decision: "menunggu",
            ai: "diproses",
          }
        : {}),
    });
  if (attendance)
    return <AttendanceScreen {...{ c, s, u }} back={() => Attend(false)} />;
  const grace = c.graceMinutes ?? DEFAULT_GRACE;
  return (
    <>
      <Btn tone="quiet" title={"‹ " + c.title} onPress={back} />
      <Banner
        title={s.title}
        tag={c.title}
        detail={fmt(s.at) + " · toleransi " + grace + " menit"}
        status={s.status}
      />
      {staff && (
        <>
          {s.status === "ditutup" ? (
            <Badge value="Sesi selesai" />
          ) : (
            <Btn
              title={s.status === "terbuka" ? "Tutup sesi" : "Buka sesi"}
              onPress={() =>
                confirm(
                  s.status === "terbuka"
                    ? "Tutup sesi? Praktikan tidak dapat presensi lagi."
                    : "Buka sesi? Praktikan terkait akan diberi notifikasi.",
                  () =>
                    updateDoc(ref, {
                      status: s.status === "terbuka" ? "ditutup" : "terbuka",
                    }),
                )
              }
            />
          )}
          <QrPanel classId={c.id} session={s} />
          <Text style={S.brand}>REKAP KEHADIRAN</Text>
        </>
      )}
      <Live v={rec}>
        {staff && (
          <View style={[S.row, { flexWrap: "wrap" }]}>
            {[
              ["#e7f4ef", rows.filter((r) => r.kind === "hadir" && !r.late).length, "Tepat waktu"],
              ["#ffebe7", rows.filter((r) => r.late).length, "Terlambat"],
              ["#fff1d3", rows.filter((r) => r.kind === "izin").length, "Pengajuan izin"],
              [
                s.status === "ditutup" ? "#ffebe7" : "#edf0f8",
                missing.length,
                s.status === "ditutup" ? "Tidak hadir (alpa)" : "Belum presensi",
              ],
            ].map(([bg, n, label]) => (
              <View
                key={label}
                style={{
                  flexGrow: 1,
                  flexBasis: 120,
                  padding: 15,
                  borderRadius: 14,
                  backgroundColor: bg,
                }}
              >
                <Text style={{ fontSize: 24, fontWeight: "800", color: ink }}>
                  {n}
                </Text>
                <Text style={S.small}>{label}</Text>
              </View>
            ))}
          </View>
        )}
        {!rows.length && (staff || s.status !== "ditutup") && (
          <Note>Belum ada catatan kehadiran untuk sesi ini.</Note>
        )}
        {rows.map((r) => (
          <Card key={r.id}>
            <View style={[S.row, { flexWrap: "wrap", justifyContent: "space-between" }]}>
              <Text style={[S.brand, { flex: 1 }]}>
                {r.name} · {r.kind}
              </Text>
              <Badge value={recordLabel(r)} />
            </View>
            <Text>{fmt(r.created)}</Text>
            {r.kind === "hadir" && r.late && (
              <Text style={S.small}>
                Terlambat {r.lateMinutes} menit setelah toleransi {r.graceMinutes}{" "}
                menit · tagihan denda dibuat otomatis
              </Text>
            )}
            {r.manual && <Text style={S.small}>Dicatat manual oleh asprak.</Text>}
            {r.kind === "izin" && (
              <>
                <Text>Alasan: {r.reason}</Text>
                <Text>Kategori AI: {r.category || r.ai}</Text>
                <Text style={S.small}>
                  AI hanya membantu klasifikasi; keputusan tetap oleh asprak.
                  Izin yang diterima dicatat sebagai tidak hadir dengan izin dan
                  bebas denda.
                </Text>
                {staff && r.ai !== "selesai" && (
                  <Btn
                    tone="quiet"
                    title="Coba klasifikasi AI"
                    onPress={act(() =>
                      callBackend("retryClassification", {
                        classId: c.id,
                        sessionId: s.id,
                        uid: r.id,
                      }),
                    )}
                  />
                )}
                <Text style={S.small}>Keputusan asprak</Text>
                <Badge value={r.decision} />
                {staff &&
                  r.decision === "menunggu" &&
                  ["diterima", "ditolak"].map((decision) => (
                    <Btn
                      key={decision}
                      tone={decision === "ditolak" ? "danger" : "primary"}
                      title={
                        decision === "diterima" ? "Terima izin" : "Tolak izin"
                      }
                      onPress={() =>
                        confirm("Tandai izin " + decision + "?", () =>
                          updateDoc(doc(db, ...path, "records", r.id), {
                            decision,
                            reviewer: u.uid,
                            reviewed: serverTimestamp(),
                          }),
                        )
                      }
                    />
                  ))}
              </>
            )}
          </Card>
        ))}
        {staff && !!missing.length && (
          <Fold
            title={`${
              s.status === "ditutup" ? "Tidak hadir (alpa)" : "Belum presensi"
            } (${missing.length})`}
          >
            {missing.map((m) => (
              <View
                key={m}
                style={[S.row, { justifyContent: "space-between", flexWrap: "wrap" }]}
              >
                <Text style={{ flex: 1 }}>{names[m] || m}</Text>
                {s.status === "ditutup" && (
                  <Badge value="Tidak hadir (alpa)" />
                )}
                {s.status === "terbuka" && (
                  <Btn
                    tone="quiet"
                    title="Tandai hadir manual"
                    onPress={() =>
                      confirm(
                        `Catat ${names[m] || "praktikan"} hadir sekarang? Keterlambatan dihitung dari waktu saat ini.`,
                        () =>
                          callBackend("manualAttendance", {
                            classId: c.id,
                            sessionId: s.id,
                            uid: m,
                          }),
                      )
                    }
                  />
                )}
              </View>
            ))}
          </Fold>
        )}
        {!staff && !rows.length && (
          <>
            {s.status === "terbuka" ? (
              <Btn title="Buka halaman presensi" onPress={() => Attend(true)} />
            ) : s.status === "ditutup" ? (
              <Card>
                <Badge value="Tidak hadir (alpa)" />
                <Text style={S.small}>
                  Sesi telah ditutup dan Anda tidak mencatat kehadiran pada sesi
                  ini.
                </Text>
              </Card>
            ) : (
              <Note>Presensi belum dibuka.</Note>
            )}
            {s.status !== "ditutup" && (
              <Card>
                <Input
                  label="Alasan izin"
                  multiline
                  maxLength={1500}
                  value={reason}
                  onChangeText={R}
                />
                <Btn title="Ajukan izin" onPress={act(() => submit("izin"))} />
              </Card>
            )}
          </>
        )}
      </Live>
      {staff && (
        <>
          <Editor c={c} s={s} save={(d) => updateDoc(ref, d)} />
          <Btn
            tone="danger"
            title="Hapus sesi dari jadwal"
            onPress={() =>
              confirm("Arsipkan sesi ini?", () =>
                updateDoc(ref, { status: "diarsipkan" }),
              )
            }
          />
        </>
      )}
    </>
  );
}
function useMemberNames(uids) {
  const key = uids.join(",");
  const [names, N] = useState({});
  useEffect(() => {
    let alive = true;
    Promise.all(
      uids.map((m) =>
        getDoc(doc(db, "profiles", m))
          .then((d) => [m, d.data()?.name])
          .catch(() => [m, null]),
      ),
    ).then((r) => alive && N(Object.fromEntries(r.filter(([, n]) => n))));
    return () => {
      alive = false;
    };
  }, [key]);
  return names;
}
export default function App() {
  const [fontsLoaded, fontError] = useFonts({
    DMSans_400Regular,
    DMSans_600SemiBold,
    DMSans_700Bold,
  });
  const compact = useWindowDimensions().width < 600;
  const [localDemo, Demo] = useState(false);
  const [u, U] = useState(undefined),
    [err, E] = useState("");
  useEffect(
    () =>
      configured ? onAuthStateChanged(auth, U, (e) => E(e.message)) : undefined,
    [],
  );
  if (!fontsLoaded && !fontError)
    return (
      <SafeAreaView style={S.page}>
        <NativeText style={{ padding: 24 }}>Memuat tampilan…</NativeText>
      </SafeAreaView>
    );
  return (
    <SafeAreaView style={S.page}>
      <StatusBar barStyle="dark-content" backgroundColor="#f5f6fb" />
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={[
          S.body,
          compact && { paddingHorizontal: 14, paddingTop: 12, gap: 12 },
        ]}
      >
        <View
          style={[
            S.row,
            {
              borderBottomWidth: 1,
              borderBottomColor: border,
              paddingBottom: 16,
            },
          ]}
        >
          <View style={{ backgroundColor: teal, borderRadius: 10, padding: 8 }}>
            <Text style={{ color: "#ffffff", fontWeight: "800", fontSize: 17 }}>
              Rp
            </Text>
          </View>
          <Text style={{ color: ink, fontSize: 19, fontWeight: "700" }}>
            Ruang Praktikum
          </Text>
        </View>
        {process.env.EXPO_PUBLIC_DEMO === "1" && (
          <Note>
            Mode emulator lokal — data ini terpisah dari Firebase online.
          </Note>
        )}
        {(process.env.EXPO_PUBLIC_SHOW_SPRINT1 === "1" || localDemo) && (
          <Btn
            tone="quiet"
            title={localDemo ? "Kembali ke Firebase" : "Demo lokal Sprint 1"}
            onPress={() => Demo(!localDemo)}
          />
        )}
        {localDemo ? (
          <LocalDemo back={() => Demo(false)} />
        ) : !configured ? (
          <Text>
            Lengkapi konfigurasi Firebase di .env lalu mulai ulang Expo.
          </Text>
        ) : err ? (
          <Text>{err}</Text>
        ) : u === undefined ? (
          <Text>Memuat akun…</Text>
        ) : u ? (
          <Account key={u.uid} u={u} />
        ) : (
          <Login />
        )}
      </ScrollView>
      <ConfirmHost />
    </SafeAreaView>
  );
}
