import * as Location from "expo-location";
export function point(result) {
  return {
    ...result.coords,
    timestamp: result.timestamp,
    mocked: result.mocked === true,
  };
}
// Opsi lokasi presisi. enableHighAccuracy & maximumAge dipakai oleh versi web
// (navigator.geolocation): tanpa ini browser boleh memberi posisi cache lama
// atau posisi kasar dari Wi-Fi/IP. Di iOS/Android diabaikan dengan aman.
const PRECISE = {
  accuracy: Location.Accuracy.BestForNavigation,
  enableHighAccuracy: true,
  maximumAge: 0,
};
// Berhenti lebih awal bila akurasi sudah sebaik ini (meter).
const GOOD_ENOUGH = 10;
// Lama maksimum mengumpulkan sampel sebelum memakai sampel terbaik.
const SAMPLE_MS = 8000;
const TIMEOUT_MS = 20000;

export async function permission() {
  const p = await Location.requestForegroundPermissionsAsync();
  if (p.status !== "granted")
    throw Error(
      "Izin lokasi ditolak. Aktifkan izin lokasi melalui pengaturan perangkat/browser.",
    );
  if (p.android?.accuracy === "coarse")
    throw Error(
      "Izin lokasi masih perkiraan. Pilih \"Lokasi akurat\" pada izin lokasi aplikasi.",
    );
  if (!(await Location.hasServicesEnabledAsync()))
    throw Error("Layanan lokasi tidak aktif. Aktifkan GPS/lokasi perangkat.");
}

// Mengambil beberapa sampel GPS dan mengembalikan yang paling akurat.
// Bacaan pertama GPS sering masih kasar; menunggu beberapa detik membuat
// akurasi turun ke beberapa meter.
export async function locate() {
  await permission();
  return new Promise((resolve, reject) => {
    let best = null,
      sub = null,
      done = false;
    const finish = (error) => {
      if (done) return;
      done = true;
      clearTimeout(sampleTimer);
      clearTimeout(failTimer);
      sub?.remove();
      if (best) resolve(point(best));
      else reject(error);
    };
    const consider = (p) => {
      if (done || !p?.coords) return;
      const acc = p.coords.accuracy ?? Infinity;
      if (!best || acc < (best.coords.accuracy ?? Infinity)) best = p;
      if (acc <= GOOD_ENOUGH) finish();
    };
    const sampleTimer = setTimeout(() => best && finish(), SAMPLE_MS);
    const failTimer = setTimeout(
      () => finish(Error("Lokasi belum diperoleh. Periksa GPS dan coba lagi.")),
      TIMEOUT_MS,
    );
    Location.watchPositionAsync(
      { ...PRECISE, distanceInterval: 0, timeInterval: 1000 },
      consider,
      (message) => finish(Error(String(message || "Gagal membaca lokasi."))),
    )
      .then((s) => (done ? s.remove() : (sub = s)))
      .catch((e) => finish(e));
  });
}
export function distance(a, b) {
  const r = Math.PI / 180,
    h =
      Math.sin(((b.latitude - a.latitude) * r) / 2) ** 2 +
      Math.cos(a.latitude * r) *
        Math.cos(b.latitude * r) *
        Math.sin(((b.longitude - a.longitude) * r) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(Math.min(1, h)));
}
export async function watch(next, error) {
  await permission();
  return Location.watchPositionAsync(
    {
      ...PRECISE,
      distanceInterval: 1,
      timeInterval: 2000,
    },
    (p) => next(point(p)),
    error,
  );
}
