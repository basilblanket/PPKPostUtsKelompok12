# Ruang Praktikum — PPKPostUtsKelompok12

Aplikasi React Native / Expo SDK 54 untuk Sprint 1–4. Firebase Authentication menjadi sumber identitas dan Cloud Firestore menjadi penyimpanan bersama. UI web, Android, dan iOS berasal dari proyek yang sama.

## Jalankan Firebase online tanpa Blaze

Node.js 22 diperlukan. Proyek dapat tetap di paket Spark: backend Node.js di laptop menjalankan validasi presensi, AI, dan pengiriman push. Akun dan data tetap tersimpan di **Firebase online**, bukan emulator. Biarkan backend tetap menyala selama demo.

```sh
npm ci
npm ci --prefix functions
# Isi konfigurasi Web Firebase pada .env dari .env.example jika belum ada.
npx firebase login
node scripts/setup-server.cjs
npm run backend
```

Terminal kedua:

```sh
npx expo start --web --localhost --port 8082
```

Buka http://localhost:8082. `EXPO_PUBLIC_BACKEND_URL` mengarah ke http://localhost:8787. Backend hanya mendengarkan loopback secara default. `GET /health` memperlihatkan proyek dan mode koneksinya. Kredensial Firebase CLI yang sudah diizinkan digunakan hanya oleh backend; salinan ADC di `.firebase/local-adc.json` memiliki izin file 0600 dan diabaikan Git. Alternatif: set `GOOGLE_APPLICATION_CREDENTIALS` ke kredensial server sendiri. Jangan membagikan `.firebase`, `.env`, `.env.server`, token, atau service-account JSON.

Pasang aturan Firestore dengan `npx firebase deploy --only firestore:rules`. Jangan memakai aturan lama: presensi harus melalui backend. Daftarkan akun praktikan melalui aplikasi. Akun asisten menggunakan custom claim `asisten: true`, ditetapkan administrator dengan `functions/grant.cjs`. Password akun Firebase online tidak sama dengan password emulator.

Lokasi awal yang diberikan pengguna: **Laboratorium Informatika**, latitude **-7.047849**, longitude **110.440836**, radius awal **100 m**. Radius/nama dapat diubah lewat Peta & Laboratorium oleh pemilik laboratorium. `node scripts/init-lab.cjs` membuat lokasi awal dan menghubungkan sesi tanpa lokasi milik akun asisten yang ditentukan `ASSISTANT_EMAIL` (default akun demo asisten). Script tidak mengubah password atau menghapus presensi.

## Demo lokal Sprint 1

Atur `EXPO_PUBLIC_SHOW_SPRINT1=1` di `.env` (contoh tersedia di `.env.example`) bila ingin menampilkan tombol **Demo lokal Sprint 1**, termasuk di layar login. Pilih peran asisten/praktikan dan identitas dummy, buka sesi melalui Modal, lakukan presensi, lalu ganti ke asisten untuk melihat rekap dan menutup sesi. Data hanya di state dan direset saat keluar dari mode ini. Mode ini tidak memanggil Firebase untuk menyimpan data.

## Demo emulator Sprint 2–3

Untuk pengujian tanpa menyentuh data cloud, perlu Java 21:

```sh
npm run demo
```

Buka http://localhost:8083. Akun emulator `asisten@demo.test` dan `praktikan@demo.test`, password keduanya `Praktikum123`. Port: Auth 19099, Firestore 18180, Functions 15001. Data disimpan di `.demo-data` saat proses dihentikan secara normal dengan Ctrl+C. Konfigurasi AI emulator default sengaja tidak tersedia, sehingga izin tetap menunggu keputusan asisten. `functions/.env.local` dan `.secret.local` dibuat untuk emulator, tidak dikirim ke Git.

## Alur Sprint 2–3

1. Aslab membuat laboratorium (`classes`) atau lokasi fisik lama (`labs`), Aslab mendistribusikan praktikan & asprak lewat backend (`updateRoster`), dan Asprak/Aslab membuat sesi dengan jadwal.
2. Asprak/Aslab membuka sesi (`terjadwal → terbuka`). Status sesi berjalan satu arah (`terjadwal → terbuka → ditutup`, dan `diarsipkan` boleh dari status mana pun); setelah ditutup, tombol buka sesi disembunyikan dan tampil badge **Sesi selesai**.
3. Praktikan membuka detail → **Buka halaman presensi** → periksa lokasi → catat presensi (serta pindai/tempel QR bila sesi mengaktifkan QR). Posisi diambil ulang ketika tombol simpan ditekan.
4. Backend memverifikasi ID token, keanggotaan, peran, status sesi, laboratorium aktif, usia lokasi ≤60 detik, akurasi ≤min(radius,100 m), dan jarak Haversine ≤radius. Radius selalu mengikuti konfigurasi laboratorium/kelas (tidak ada override radius per sesi). Lokasi simulasi yang ditandai perangkat ditolak. Transaksi membuat dokumen UID hanya sekali; perubahan sesi/lab bersamaan memicu pengulangan validasi transaksi.
5. Rekap asisten dan catatan praktikan diperbarui oleh listener Firestore. Anggota tanpa catatan setelah sesi ditutup ditampilkan **Tidak hadir (alpa)**, izin ditolak tampil **Tidak hadir (izin ditolak)**, dan izin diterima tetap **Izin (tidak hadir)** (dihitung saat tampil tanpa ditulis ke Firestore).
6. Untuk izin, praktikan mengisi alasan; backend mengklasifikasikan lewat API. Asisten membaca alasan/kategori dan memutuskan menerima/menolak. AI **tidak** mengubah keputusan. Setelah izin dibuat, peserta tidak dapat menggantinya dengan presensi.
7. Peta membaca direktori publik `labDirectory` (ditulis otomatis oleh backend saat `classes` atau `sessions` berubah) ditambah `labs` lama. **Tampilkan lokasi saya** meminta izin dan mengikuti posisi selama halaman digunakan. Klik marker/daftar lab untuk melihat lokasi serta sesi berlangsung dan sesi terjadwal berikutnya dari semua laboratorium tanpa membaca dokumen `classes` milik lab lain. Pembuatan/perubahan lokasi `labs` hanya boleh dilakukan oleh Aslab.
8. Buka **Notifikasi** dan aktifkan pada perangkat. Event pembukaan sesi, perubahan judul/waktu/laboratorium sesi, dan keputusan izin membuat pemberitahuan bagi peserta terkait. Status “dikirim ke layanan push” bukan bukti perangkat telah menampilkannya. Jika tidak ada perangkat/izin atau layanan gagal, inbox tetap tersedia dan menampilkan statusnya.

Backend lokal mengamati perubahan Firestore dan menyimpan checkpoint untuk melanjutkan pengamatan setelah restart. Ini untuk demo dengan backend tetap menyala; perubahan bolak-balik saat backend mati dapat tidak teramati. Untuk deployment yang harus menangkap setiap event, gunakan Cloud Functions atau backend hosted dengan antrean event. GPS berasal dari perangkat dan bukan jaminan anti-pemalsuan mutlak.

## Sprint 4 — Aslab, Asprak, denda & Tripay

### Peran

| Peran | Custom claim | Kewenangan |
|---|---|---|
| Aslab | `aslab: true` | Membuat & mengelola laboratorium (`classes` dan `labs`), bulk/single insert lab, mendistribusikan & memindahkan praktikan maupun asprak melalui backend (`updateRoster`), dashboard, riwayat keuangan. |
| Asprak | `asisten: true` | Melihat lab/kelas yang menugaskannya, membuat/mengubah jadwal sesi, membuka/menutup sesi (satu arah), memantau rekap, mencatat hadir manual, memutuskan izin. Tidak dapat mengubah distribusi maupun konfigurasi lab/`labs`. |
| Praktikan | — | Presensi (lokasi + QR opsional), izin, tagihan denda, pembayaran, riwayat pembayaran, melihat peta laboratorium via `labDirectory`, ubah nama & ganti kata sandi di **Pengaturan akun**. |

Tetapkan peran: `node functions/grant.cjs ppkpostutskelompok12 UID aslab` (atau `asprak` / `praktikan`), lalu keluar-masuk aplikasi. Untuk memindahkan kelas lama yang sebelumnya dimiliki Asprak ke Aslab (serta memperbarui `manager` di `fines`/`payments`), jalankan `node scripts/migrate-legacy-classes.cjs ASLAB_UID` (dry-run) lalu tambahkan `--apply` bila hasil dry-run sudah sesuai.

### Manajemen laboratorium (Aslab)

Tab **Laboratorium**:

- **+ Tambah lab**: single insert, termasuk cakupan lokasi (radius), batas keterlambatan (toleransi menit), dan nominal denda tetap (`0` untuk tanpa denda, atau minimal `Rp1.000` hingga `Rp1.000.000`).
- **Bulk insert lab**: isi satu mata kuliah, unduh `template-bulk-laboratorium.csv`, unggah atau tempel CSV. Setiap baris menjadi kartu di daftar scroll yang dapat **Terima/Tolak**, diubah, dan dilengkapi (kolom kosong/invalid ditandai merah) sebelum disimpan.
- **Bulk insert praktikan** dan **Bulk insert asprak**: dua fitur terpisah dengan template sendiri (`email_atau_uid,laboratorium`). Akun diperiksa ke Firebase Auth lewat backend (`lookupUsers`) lalu disimpan secara transaksional melalui endpoint `updateRoster` (`action: "batch"`). Setiap baris menampilkan status: tidak ditemukan, peran salah, profil kosong, sudah terdaftar, atau "akan dipindah". Praktikan hanya berada di satu lab per mata kuliah.
- Di detail lab: **Kelola informasi** (nama, lokasi, koordinat, radius, toleransi, denda), daftar praktikan/asprak, single insert, keluarkan, dan **Pindahkan ke lab lain** (untuk praktikan maupun asprak; jadwal tidak ikut dipindah), seluruhnya diproses melalui backend `updateRoster`.

Tab **Dashboard**: filter Hari ini / Minggu ini / Bulan ini; jumlah lab & praktikan; status setiap lab (berlangsung/terjadwal) dengan lokasi dan waktu; jadwal berlangsung dan akan datang; riwayat sesi selesai dengan rekap hadir/terlambat/izin (tidak hadir)/izin ditolak/alpa; riwayat keuangan denda (tagihan dibuat, pembayaran berhasil, belum lunas). Semua data berasal dari Firestore secara real-time.

**Keterbatasan privasi**: dokumen `classes/{classId}` menyimpan array `members` agar Firestore Rules dapat memeriksa keanggotaan (`uid() in resource.data.members`). Oleh karena itu, praktikan yang mengakses dokumen kelasnya langsung lewat SDK secara teknis dapat melihat daftar UID pada kelas tersebut; di antarmuka aplikasi, daftar anggota dan profil anggota lain tidak ditampilkan kepada praktikan dan `profiles/{uid}` diblokir oleh rules untuk praktikan lain.

### Keterlambatan & denda

- Backend menghitung `waktu presensi − (mulai sesi + toleransi)`. Presensi **sebelum atau tepat** pada akhir toleransi = tepat waktu; setelahnya = terlambat.
- Keterlambatan membuat tepat satu dokumen `fines/{classId}_{sessionId}_{uid}` di transaksi yang sama dengan catatan presensi (`tx.create`, sehingga tidak bisa ganda). Tagihan menyimpan UID, sesi, dan path catatan presensi.
- Pembayaran hanya mengubah `fines`/`payments`, tidak pernah mengubah catatan kehadiran.
- Izin yang diterima tetap `kind: "izin"` dan ditampilkan "izin (tidak hadir)". Karena satu sesi hanya boleh punya satu catatan, praktikan berizin tidak bisa presensi atau didenda. Rules melarang keputusan izin mengubah jenis catatan.
- Asprak dapat **Tandai hadir manual** (misalnya GPS rusak). Keterlambatan dan denda tetap dihitung.

### Tripay Sandbox

1. Di akun Tripay, buka mode **Sandbox/Simulator** → Merchant → API & Callback. Salin ke `.env.server`:
   `TRIPAY_MERCHANT_CODE=T....`, `TRIPAY_API_KEY=DEV-...`, `TRIPAY_PRIVATE_KEY=...`. Biarkan `TRIPAY_IS_PRODUCTION=false`. Key tidak pernah masuk aplikasi.
2. Jalankan backend (`npm run backend`). Agar callback dapat dijangkau Tripay, buka tunnel HTTPS, misalnya `npx cloudflared tunnel --url http://localhost:8787` atau `ngrok http 8787`.
3. Isi **URL Callback** di merchant Sandbox Tripay, atau isi `TRIPAY_CALLBACK_URL` di `.env.server`, dengan `https://<alamat-tunnel>/tripay/callback`. Setelah mengubah `.env.server`, mulai ulang backend.
4. Praktikan membuka tab **Tagihan** → **Bayar via Tripay**, lalu memilih metode pembayaran. Daftarnya diambil backend dari Tripay (`paymentChannels`) dengan menyaring channel aktif sesuai batas minimal/maksimal nominal denda. Backend membuat transaksi closed payment (`createPayment`, signature HMAC-SHA256 `merchant_code + merchant_ref + amount`), lalu membuka `checkout_url` Tripay. Di Sandbox, selesaikan pembayaran lewat menu **Simulator** pada dashboard Tripay.
5. Callback diverifikasi dengan header `X-Callback-Signature` (HMAC-SHA256 raw body dengan private key). Setelah itu backend **memeriksa ulang ke API detail transaksi Tripay** sebelum mengubah status `pending`/`success`/`failed`, menandai tagihan `lunas`, dan mengirim notifikasi. Tombol **Periksa status pembayaran** juga memanggil backend (`checkPayment`) yang bertanya langsung ke Tripay, misalnya saat tunnel belum aktif.
6. Notifikasi dikirim saat tagihan dibuat, transaksi menunggu pembayaran, pembayaran berhasil, dan pembayaran kedaluwarsa atau gagal. Riwayat pembayaran tersimpan di `payments`.

Alternatif Blaze: deploy function `tripayCallback`, lalu set secret `TRIPAY_API_KEY` dan `TRIPAY_PRIVATE_KEY`.

## AI pengajar

Isi **hanya** `.env.server` untuk backend laptop, lalu mulai ulang backend:

```dotenv
AI_PROTOCOL=category
AI_URL=https://alamat-endpoint-pengajar
AI_TOKEN=token_pengajar
AI_MODEL=
```

`category`: POST JSON `{"reason":"..."}`, respons `{"category":"Kesehatan"}`.

`openai`: base URL seperti `https://api.clevecode.com/v1`, ditambahkan `/chat/completions`; isi `AI_MODEL` dengan ID model yang benar dan `AI_TOKEN` dengan key. API harus kompatibel dengan Chat Completions. Model diminta mengembalikan JSON `{"category":"..."}`. Nama model dan key aktif belum dikonfigurasi pada pengerjaan ini; klasifikasi nyata masih perlu diverifikasi dengan layanan pengajar. Hanya alasan yang dikirim. Timeout 15 detik, HTTP error, konfigurasi kosong, atau format tidak valid menghasilkan “tidak tersedia”. Asisten dapat mencoba klasifikasi ulang. AI tidak menerima UID, password, atau koordinat.

## Push dan Maps perangkat

Web menggunakan Web Push/VAPID dan service worker, Maps menggunakan Leaflet/OpenStreetMap. `setup-server.cjs` menghasilkan kunci VAPID lokal; hanya public key yang masuk `.env` klien. Browser memerlukan HTTPS atau localhost, izin notifikasi, dan layanan push yang didukung. Satu profil browser menerima push untuk satu akun; gunakan profil/browser berbeda untuk dua akun. Logout melepaskan registrasi perangkat.

Native menggunakan `expo-location`, `react-native-maps`, dan Expo Push. Konfigurasikan `EAS_PROJECT_ID` serta kredensial FCM/APNs pada EAS dan `GOOGLE_MAPS_ANDROID_API_KEY` sebelum membuat development build. `app.config.js` membaca konfigurasi tersebut; `eas.json` tersedia. Push Android tidak tersedia di Expo Go SDK 54. Build export tidak sama dengan pengujian APK/iPhone fisik.

Untuk HP, `localhost` menunjuk HP itu sendiri. Backend harus tersedia melalui alamat HTTPS yang dapat dijangkau HP dan dimasukkan ke `EXPO_PUBLIC_BACKEND_URL`; jalankan Expo sesuai jaringan perangkat. Jangan mengekspos kredensial admin ke aplikasi.

## Alternatif Cloud Functions

Opsional jika memilih Blaze: isi parameter AI dan VAPID di `functions/.env.PROJECT_ID`; simpan `AI_TOKEN` dan `VAPID_PRIVATE_KEY` dengan Firebase Secret Manager. Deploy Functions dan rules, hapus `EXPO_PUBLIC_BACKEND_URL`, lalu restart Expo. Region callable: `asia-southeast2`. Paket Spark tidak mendukung deployment Cloud Functions; backend laptop disediakan agar tidak perlu upgrade untuk demo.

## Struktur Firestore

- `profiles/{uid}`: nama (dapat diperbarui oleh pemilik akun); peran berasal dari custom claims Auth.
- `labs/{labId}`: nama, koordinat, radius, pemilik, status arsip (hanya Aslab yang dapat membuat/mengubah).
- `classes/{classId}`: laboratorium praktikum. Berisi judul, mata kuliah, pemilik (Aslab), `members` (praktikan, hanya diubah backend `updateRoster`), `aspraks` (hanya diubah backend `updateRoster`), lokasi, koordinat, radius, `graceMinutes`, `fineAmount` (`0` atau `1.000–1.000.000`), dan arsip.
- `labDirectory/{classId}`: direktori publik laboratorium untuk peta (judul, mata kuliah, lokasi, koordinat, radius, arsip, `currentSession`, `nextSession`), hanya ditulis backend dan dapat dibaca pengguna yang masuk.
- `fines/{classId_sessionId_uid}`: tagihan denda keterlambatan (hanya ditulis backend).
- `payments/{orderId}`: transaksi Tripay dan status `pending/success/failed` (hanya ditulis backend).
- `classes/{classId}/sessions/{sessionId}`: judul, Timestamp jadwal, status (`terjadwal → terbuka → ditutup`, atau `diarsipkan`), `labId`, `qrRequired` (hanya diubah backend).
- `…/records/{uid}`: presensi dengan lokasi/jarak atau izin dengan alasan/klasifikasi/keputusan.
- `profiles/{uid}/devices/{id}`: registrasi push perangkat, hanya pemilik yang mengakses.
- `profiles/{uid}/notifications/{id}`: inbox buatan backend, pemilik hanya boleh menandai dibaca.
- `_backendState/{id}`: checkpoint internal backend, tidak bisa diakses klien.

Rules menolak presensi langsung dari SDK, perubahan peran oleh pengguna, perubahan `members`/`aspraks` langsung oleh klien, penambahan `radius` pada sesi, pembalikan status sesi dari `ditutup`, pembacaan catatan orang lain, dan keputusan izin oleh praktikan. Kelas/sesi dihapus dari daftar dengan arsip agar riwayat dipertahankan. Validasi tanggal server mengikuti hari Asia/Jakarta.

## Konfigurasi sebelum demo

1. **AI pengajar** (`.env.server`): isi `AI_URL` dan `AI_TOKEN` dari pengajar (serta `AI_PROTOCOL` dan `AI_MODEL` jika menggunakan endpoint kompatibel OpenAI).
2. **Tripay Sandbox** (`.env.server`): isi `TRIPAY_MERCHANT_CODE`, `TRIPAY_API_KEY`, `TRIPAY_PRIVATE_KEY`, dan jalankan tunnel HTTPS (misalnya `cloudflared` atau `ngrok`) untuk mengisi `TRIPAY_CALLBACK_URL` agar callback pembayaran bisa diterima backend lokal.
3. **EAS Project ID** (`.env`): isi `EAS_PROJECT_ID` untuk push notification native (dan `GOOGLE_MAPS_ANDROID_API_KEY` bila membangun APK Android native).
4. **HP fisik** (`.env` & `.env.server`): atur `BACKEND_HOST` / alamat HTTPS publik pada `EXPO_PUBLIC_BACKEND_URL` agar HP fisik dapat menjangkau backend laptop (karena `localhost` di HP menunjuk ke HP itu sendiri).
5. **Keamanan berkas rahasia**: JANGAN ikut mengumpulkan, membagikan, atau meng-commit `.env`, `.env.server`, `functions/.env.local`, `functions/.secret.local`, dan folder `.firebase/` (dan jangan mengubah nilai kredensial/project ID yang sudah terhubung).

## Pengujian

```sh
npm test                 # Firestore Rules / isolasi pengguna / listener
npm run test:domain      # radius, akurasi, waktu, status, peran, QR token
npm run test:password    # validasi ganti kata sandi & pesan error
npm run test:integration # Auth + Firestore + callable + event pada emulator
npm run test:backend     # jalur HTTP backend laptop dengan emulator
npx expo export --platform all --output-dir dist
```

Test tidak mengirim push ke perangkat sungguhan dan tidak memanggil model pengajar dengan key asli. Deployment rules, login Firebase online, pembacaan koordinat online, dan penolakan akses backend untuk nonanggota telah diverifikasi. Uji lokasi nyata dan push end-to-end perlu perangkat serta izin pengguna.

Pemeriksaan API Clevecode `GET /v1/models` pada pengerjaan ini mendapat HTTP 403 dengan key yang sebelumnya diberikan. Respons tersebut belum membuktikan model/kontrak yang tersedia; konfigurasi AI nyata tetap perlu akses API yang diterima penyedia.

Proyek Firebase aktif: `ppkpostutskelompok12` (Web App Kel12). Data existing Informatika D / Lab D dipertahankan. Akun demo online dari proyek `ppkpostutskelompok12-5862a` tidak otomatis tersedia di proyek ini. Gunakan akun yang terdaftar di Authentication proyek aktif.
