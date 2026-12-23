# Catatan Pedoman Sistem & Pembaruan — SIGURU (Absensi Murid & Jurnal KBM)

> **PERINGATAN WAJIB SEBELUM UPDATE:**
> Setiap pengembang atau agen AI **WAJIB membaca file `Catatan.md` ini terlebih dahulu sebelum mengubah kode apa pun**. Perubahan tanpa memeriksa kontrak API, skema kolom spreadsheet, hak akses (RBAC), cache key, dan alur deployment di dokumen ini berisiko memutus sinkronisasi frontend eksternal dengan backend Google Apps Script.

---

## 1. Identitas Proyek & Resource Terhubung

| Komponen | Nilai / Konfigurasi Aktif |
| :--- | :--- |
| **Nama Aplikasi** | **SIGURU** — Sistem Informasi Guru Terpadu (Presensi Murid & Jurnal KBM) |
| **Versi Frontend (`assets/config.js`)** | `v3.8.5` (`APP_VERSION`) |
| **Versi Skema Backend (`backend/Code.gs`)** | `3.8.1` (`CONFIG.SCHEMA_VERSION`) |
| **Spreadsheet Database ID** | `1C-6d3S4-iuwvQnUP2zJ84uovi2oQ-caTr7jO0itdrpE` |
| **Folder Upload Google Drive ID** | `1VHNMGtrx9ajVd_uEYnXyiNHvRu5GqOae` |
| **Default Logo Sekolah ID** | `1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI` |
| **Default Kop Surat ID** | `1Z80pVGJv9v-GFwjE1_kBi_G9uRlR2gN7` |
| **Default TTD Kepala Sekolah URL** | `https://drive.google.com/thumbnail?id=1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI` |
| **Google Apps Script ID (`backend/.clasp.json`)** | `1wI93GR2S0LOBWHubhIUBFrCW8XBmvmYtWDz0gkpbM452yca7115CBSx7` |
| **Deployment ID Web App** | `AKfycby0s3FZpqj4KAcm6FT-mUygo4ykbb4pgO_A3YnFAOCGKziKJC-a7lDQg7_co3U4xQZT` |
| **Default URL `/exec` Web App** | `https://script.google.com/macros/s/AKfycby0s3FZpqj4KAcm6FT-mUygo4ykbb4pgO_A3YnFAOCGKziKJC-a7lDQg7_co3U4xQZT/exec` |
| **Repositori GitHub Target** | `https://github.com/01dell18-gif/1.2.-Absen-Jurnal-Wali-Kelas-Script-Github.git` |
| **Zona Waktu Backend** | `Asia/Makassar` (`WITA`) |

---

## 2. Arsitektur Dual-Host & Teknologi yang Sudah Diterapkan

Web ini menerapkan arsitektur **Dual-Host** sesuai pedoman `Teknik Pembuatan.md`:

1. **Frontend Statis Modular (Root HTML + `assets/`)**:
   - Siap di-host di **GitHub Pages** (dilengkapi `.nojekyll`), **Google Sites**, atau domain luar mana pun tanpa build tool.
   - Menggunakan **`assets/config.js`** (*Zero-HTML-Edit*) untuk menampung `DEFAULT_WEB_APP_URL`, ID resource Google, navigasi sidebar (`ADMIN_MENU_GROUPS`), dan navigasi tombol bawah mobile (`MOBILE_NAV_BY_ROLE`).
   - Komunikasi lintas-origin ke Apps Script menggunakan **`POST` dengan `Content-Type: text/plain;charset=utf-8`** (Simple Request bebas preflight CORS) serta **`GET` dengan parameter anti-cache `&_t=<timestamp>`**. Juga mendukung mode internal `google.script.run` (`rpcCall`) jika dijalankan langsung di Apps Script.
2. **Backend REST/RPC Google Apps Script (`backend/Code.gs`)**:
   - Endpoint tunggal melalui `doGet(e)`, `doPost(e)`, dan `rpcCall(action, payload)`.
   - Menangani otentikasi, validasi RBAC, manajemen sesi token server, `LockService`, caching berlapis, kompresi/penyembuhan skema sheet otomatis (`autoSyncSchemaAndHeal_`), serta manajemen file Google Drive.
3. **Pengambilan Data Database Cepat & Fleksibel**:
   - **L1 Request Memo (`_REQ_MEMO`) & Memoisasi Spreadsheet (`_SS_MEMO`)**: mencegah pemanggilan `SpreadsheetApp.openById()` atau parsing ulang JSON berkali-kali dalam satu eksekusi API.
   - **L2 Chunked Server Cache (`CacheService`)**: data >80 KB otomatis dipecah ke multi-key chunk (`__C0 .. __C9`, hingga ~800 KB) sehingga tabel besar (`HasilAbsen` / `DataJurnalGlobal`) tetap ter-cache cepat tanpa terbuang oleh limit 100 KB per key.
   - **Fast-Path `readSheetRows_()`**: melewati overhead `ensureSheet_` bila `SCHEMA_VERSION` di `PropertiesService` sudah sinkron.
   - **Filter Server Fleksibel & Payload Slimming**: endpoint `getRekapAbsen` dan `getHasilJurnal` mendukung filter parameter (`semester`, `tahunAjaran`, `kelas`, `mapel`, `namaGuru`, `nama`, `dateFrom`, `dateTo`, `q`, `sortDir`, `limit`, `offset`), sedangkan `getBootstrap` mendukung mode `lite: true`. `getHasilJurnal` mengganti duplikasi string base64 `TtdDataUrl` dengan penanda `@profile` bila cocok dengan `teacherSignatures`.
   - **Klien Paralel & SWR (`assets/app-core.js`)**: menggunakan **In-Flight Request Deduplication** (`inflightRequests`), **SWR Cache (`localStorage` + `sessionStorage`)** yang merender instan (`0 ms`) sebelum sinkronisasi latar belakang, `Promise.all` pada halaman rekap & pengguna, serta pilihan **Mode Cepat (Periode Dipilih)** vs **Semua Riwayat DB** pada Rekap Absen dan Hasil Jurnal.
4. **UI/UX Minimalist Flat Design + Animasi Morph & Mode Mobile**:
   - **`assets/app-theme.css`**: desain datar bersih (*Minimalist Flat Design*) dengan border tegas tanpa shadow berat, efek animasi morph (`morphIn`, `morphPop`, `.morph-tile`, `.morph-stagger`, `.morph-collapse`, `.morph-switch-track`, `.morph-seg-track`, `.morph-backdrop`), tabel responsif `overflow-x-auto`, serta skema pil kehadiran ramah buta warna (`att-pill-H/S/I/A/D`).
   - **Mode Mobile (Responsive `< 1024px`)**: sidebar menjadi slide-over drawer, input otomatis berukuran `16px` (cegah zoom iOS), padding bawah aman untuk iPhone/Android (`env(safe-area-inset-bottom)`), dan **Bottom Navigation Bar** khusus di tiap hak akses (`Admin`, `Guru`, `Guru Mapel`, `Murid`, `Guest`) termasuk pada `index.html` dan `login.html`, serta tombol simpan *sticky* di `form-absen.html`.
5. **Mesin PDF Vektor (`assets/pdf-engine.js`) & Mesin DOCX (`assets/docx-engine.js`)**:
   - **PDF (`jsPDF 2.5.1` + `autoTable 3.8.2`)**: proxy aset Drive bebas CORS (`getAssetDataUrl`), Kop Surat proporsional, tautan aktif penuh (`doc.link`), blok bukti foto, dan dual signature resmi (**Kiri: Kepala Sekolah beserta NIP**, **Kanan: Guru + NIP**), plus fallback modal PDF inline (`showInlinePdfModal`) bila `window.open` diblokir di dalam iframe (mis. Google Sites).
   - **DOCX (`docx@9.18.0` via `assets/docx-engine.js`)**: menghasilkan dokumen Microsoft Word (`.docx`) asli di sisi klien untuk `Rekap Absen Murid`, `Rekap Kehadiran`, dan `Hasil Jurnal Guru` dengan Kop Surat, orientasi Portrait/Landscape, tabel fixed-width, tautan Drive klik-aktif (`ExternalHyperlink`), kolom & lampiran foto/TTD Guru tersemat (`ImageRun` dengan konversi PNG/JPEG aman), serta dual signature resmi Kepala Sekolah & Guru + NIP persis versi PDF.

---

## 3. Daftar Lengkap File Proyek

### Root & Frontend Halaman
- [index.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/index.html) — Portal beranda publik & KPI sekolah (akses Guest/Semua) + navigasi bawah mobile.
- [login.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/login.html) — Halaman masuk akun, pengaturan override URL `/exec` & **Uji Koneksi**, plus navigasi bawah mobile.
- [dashboard.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/dashboard.html) — Dashboard ringkasan harian, progres presensi kelas hari ini (`todayClassStatus`), deteksi akumulasi Alpa >= 2 (`highAlpa`), dan pintasan cepat.
- [form-absen.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/form-absen.html) — Form input presensi kelas dengan sinkronisasi otomatis pedoman presensi harian murid/guru, pencarian siswa instan, pil status ramah buta warna, dan tombol submit sticky di mobile.
- [form-jurnal.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/form-jurnal.html) — Form input jurnal KBM harian, auto `pertemuanKe`, penarik checklist siswa tidak hadir otomatis, multi-evidence (URL & upload terkompresi ke Drive), dan kanvas TTD digital guru.
- [jurnal-murid.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/jurnal-murid.html) — **Jurnal Murid** (*Input Jurnal Keseharian*): form jurnal kegiatan harian siswa (`Tahun Ajaran`, `Semester`, `Pilih Kelas`, `Tanggal`, `Nama Pembuat Jurnal` otomatis dari Perangkat Kelas, `Deskripsi Jurnal`, checklist `Ketidakhadiran` tersinkron presensi harian, serta `Bukti Kegiatan` Link Teks / Upload Drive).
- [rekap-absen.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/rekap-absen.html) — **Menu Filter Dropdown** collapsible (klik untuk buka/tutup) + mode ambil data fleksibel (Mode Cepat Periode vs Semua Riwayat DB), persentase H/S/I/A/D, edit/hapus sesuai RBAC, **Ekspor DOCX** & cetak PDF (pilihan lengkap atau ringkasan saja bila >250 baris).
- [rekap-kehadiran.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/rekap-kehadiran.html) — **Rekap Kehadiran** (khusus `Admin`, `Guru`, `Guru Mapel` — disembunyikan dari Web Publik): otomatis menampilkan peringkat murid dengan **Alpa, Sakit, Izin, dan Dispen terbanyak**.
- [hasil-jurnal.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/hasil-jurnal.html) — **Menu Filter Dropdown** collapsible (klik untuk buka/tutup) + mode ambil data fleksibel (Mode Cepat Periode vs Semua Riwayat DB), kalkulator persentase ketercapaian pertemuan efektif, pratinjau bukti Drive & **kolom TTD Guru**, hapus rekursif Drive, **Ekspor DOCX** & PDF Landscape lengkap kolom TTD Guru + lampiran foto.
- [hasil-jurnal-murid.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/hasil-jurnal-murid.html) — **Hasil Jurnal Murid** di grup *Laporan & Rekap* (tampil juga pada Web Publik) lengkap tombol popup **+ Input Jurnal Murid**, *Menu Filter Dropdown*, pratinjau bukti Drive, Edit/Hapus (non-Guest), serta **Ekspor DOCX** & cetak PDF Landscape.
- [master-data.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/master-data.html) — CRUD Murid & Dewan Guru, download `Template Excel`, ekspor backup Excel, & impor massal Excel (Admin only).
- [master-perangkat.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/master-perangkat.html) — **Master Perangkat Kelas** di grup *Master Data* (Admin only): mengambil data siswa dari Data Induk Murid (satuan maupun pilih banyak sekaligus) beserta jabatan perangkat kelasnya.
- [user-management.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/user-management.html) — Manajemen akun pengguna & RBAC, enkripsi SHA-256 + vault preview admin, invalidasi sesi otomatis saat diubah, template & impor/ekspor Excel non-Admin (Admin only).
- [pengaturan-sistem.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/pengaturan-sistem.html) — Konfigurasi Identitas Sekolah, Logo, Kop Surat, **Menu Khusus TTD Kepala Sekolah (`#sec-ttd-kepsek`)**, Drive Folder ID, Tautan Sumber Data, override `/exec` + Uji API, Kurikulum/Mapel/Kelas/TA/`Semester Aktif` otomatis, **5. Pengaturan Mode Publik**, **6. Menu Reset / Hapus Data Database & Drive** ber-ceklis + konfirmasi `HAPUS`, dan Sinkronkan Sheet DB.
- [profil.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/profil.html) — Pembaruan profil pribadi, NIP/NISN, ganti password, dan kanvas TTD digital pribadi guru/pengguna.

### Aset Bersama (`assets/`)
- `assets/config.js` — Sumber tunggal URL `/exec` default, ID Spreadsheet/Drive/Logo/Kop/TTD Kepsek, versi aplikasi, daftar menu sidebar, dan `MOBILE_NAV_BY_ROLE`.
- `assets/app-theme.css` — Token warna Minimalist Flat Design, animasi morph, komponen kartu/input/pil/modal, serta layout desktop & bottom bar mobile.
- `assets/app-core.js` — API client Dual-Mode + Request Deduplication + SWR cache, auth & guard RBAC, app shell (sidebar akordeon, topbar, mobile bottom nav), Toast/Confirm dialog, ComboBox pencarian, `createEvidenceManager`, `createSignaturePad`, kompresi gambar, & ekspor Excel.
- `assets/pdf-engine.js` — Generator PDF `generateRekapAbsenPdf`, `generateRekapKehadiranPdf`, & `generateRekapJurnalPdf` + modal pratinjau inline aman iframe + helper `_shared`.
- `assets/docx-engine.js` — Generator Word (`.docx`) `generateRekapAbsenDocx`, `generateRekapKehadiranDocx`, & `generateRekapJurnalDocx` (`docx@9.18.0`) yang tata letak, gambar, hyperlink, dan tanda tangannya identik dengan PDF.

### Backend Apps Script (`backend/`) & Utilitas Root
- `backend/Code.gs` — Seluruh logika backend Apps Script, routing API, cache chunked, lock concurrency, otentikasi & DB sheet engine.
- `backend/appsscript.json` — Manifest V8 (`Asia/Makassar`, scope `spreadsheets`, `drive`, `script.external_request`, akses `ANYONE_ANONYMOUS`, eksekusi `USER_DEPLOYING`).
- `backend/.clasp.json` — Penaut Project Script ID GAS untuk push/deploy CLI.
- `- `.nojekyll`, `.gitignore`, `push-otomatis.cmd`, `Teknik Pembuatan.md`, `Catatan.md`, `Readme.md`.

---

## 4. Skema Database Google Spreadsheet (8 Sheet)

Seluruh tulis-baca memakai **Header-Mapped Row Builder** (tidak bergantung pada urutan kolom statis) dan kolom sensitif angka nol di depan (`TEXT_COLUMNS`) diprefiks tanda petik `'` agar tidak terpotong menjadi integer.

1. **`Pengaturan`**: `Nama Sekolah`, `URL Logo Sekolah`, `Mata Pelajaran`, `Kelas`, `Tahun Ajaran`, `Kop Surat`, `Tahun Ajaran Aktif`, `Semester Aktif`, `Link Hasil Absen`, `Link Hasil Jurnal`, `Link Hasil Jurnal Murid`, `Folder ID Drive`, `Kepala Sekolah`, `NIP Kepala Sekolah`, `TTD Kepala Sekolah` (nilai `-`/`NONE` menonaktifkan TTD; kosong otomatis memakai default URL `https://drive.google.com/thumbnail?id=1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI`), `Alamat Sekolah`, `Kontak Sekolah`, `Kelas Mode Publik` (mengunci kelas tampil & input pada Mode Publik; kosong = bebas pilih semua kelas).
2. **`DataMuridGuru`**: `NISN`, `Nama Murid`, `Jenis Kelamin`, `Kelas`, `` *(pemisah)*, `Nama Guru`, `NIP`, `MuridID`, `GuruID`.
3. **`DataPerangkatKelas`**: `PerangkatID`, `MuridID`, `NISN`, `Nama Murid`, `Jenis Kelamin`, `Kelas`, `Jabatan`, `UpdatedAt`.
4. **`HasilAbsen`**: `NISN` *(10 digit `padNisn10_`)*, `Nama Murid`, `Jenis Kelamin`, `Kelas`, `Tanggal`, `Keterangan` (`Hadir`/`Sakit`/`Izin`/`Alpa`/`Dispen`), `Mata Pelajaran`, `Semester`, `Tahun Ajaran`, `Nama Guru`, `AbsensiID`, `SesiKey`, `DiinputOleh`, `UpdatedAt`.
5. **`DataJurnalGlobal`**: `Tanggal`, `Nama Guru`, `Semester`, `Tahun Ajaran`, `Mata Pelajaran`, `Jam Ke`, `Kelas`, `Pertemuan Ke`, `Model Pembelajaran`, `Materi Pembelajaran`, `Murid Tidak Hadir`, `Ketuntasan Materi`, `Bukti Kegiatan`, `Timestamp`, `JurnalID`, `BuktiMode`, `BuktiJson`, `TtdDataUrl`, `DiinputOleh`, `UpdatedAt`.
6. **`JurnalMurid`**: `JurnalMuridID`, `Tanggal`, `Tahun Ajaran`, `Semester`, `Kelas`, `Nama Pembuat Jurnal`, `Ketidakhadiran`, `Deskripsi Jurnal`, `Bukti Kegiatan`, `BuktiMode`, `BuktiJson`, `DiinputOleh`, `Timestamp`, `UpdatedAt`.
7. **`DataUser`**: `No`, `Username`, `Password`, `Roll`, `Nama Guru`, `NIP`, `Foto Guru`, `UserID`, `Kelas`, `PasswordHash`, `Salt`, `PasswordEnc`, `Status`, `TtdDataUrl`, `CreatedAt`, `LastLogin`. *(Fallback otomatis `admin` / `Admin@2026` hanya dibuat saat migrasi bila tidak ada kredensial Admin valid).*
8. **`Sessions`**: `Token`, `UserID`, `Username`, `NamaLengkap`, `Role`, `Kelas`, `ExpiresAt`, `CreatedAt`.

---

## 5. Matriks Hak Akses (RBAC) & Menu Bawah Mobile

| Role | Akses Halaman & Operasi | Tombol Bawah Mobile (`MOBILE_NAV_BY_ROLE`) |
| :--- | :--- | :--- |
| **`Admin`** | Penuh semua halaman, Master Data, Manajemen User, Pengaturan & TTD Kepsek, Edit/Hapus seluruh Absen & Jurnal. | `Dashboard`, `Absen`, `Jurnal`, `Rekap`, `Menu` |
| **`Guru`** | Dashboard, Absen & Jurnal *(nama guru terkunci ke profil sendiri; jika `Kelas Khusus` diisi maka kelas otomatis terkunci)*, Edit/Hapus rekap miliknya sendiri, Profil/TTD. | `Dashboard`, `Absen`, `Jurnal`, `Rekap`, `Menu` |
| **`Guru Mapel`** | Sama seperti Guru namun bebas memilih `Nama Guru` saat input/edit Absen & Jurnal *(jika `Kelas Khusus` diisi maka kelas otomatis terkunci; kosong = bebas pilih kelas)*. | `Dashboard`, `Absen`, `Jurnal`, `Hasil`, `Menu` |
| **`Murid`** | Terbatas ke `form-absen.html` *(presensi harian kelas)*, `jurnal-murid.html` *(jurnal keseharian kelas)*, & `profil.html`. Diblokir dari menu Rekap & Hasil. | `Absen Kelas`, `Jurnal Murid`, `Profil`, `Menu` |
| **`Guest` (Publik)** | `index.html`, `login.html`, `rekap-absen.html`, `hasil-jurnal.html`, `hasil-jurnal-murid.html` *(baca-saja + popup Input, `Rekap Kehadiran` disembunyikan di Web Publik)*. | `Beranda`, `Rekap Absen`, `Jurnal Guru`, `Jurnal Murid`, `Login` |

---

## 6. Checklist Wajib Sebelum & Sesudah Melakukan Update

1. **Baca `Catatan.md` terlebih dahulu** sebelum menyentuh file backend atau frontend.
2. **Jangan hardcode URL `/exec` di file HTML**: selalu taruh di `assets/config.js` (`DEFAULT_WEB_APP_URL`).
3. **Bump versi saat ada perubahan skema/kontrak API**:
   - Ubah `APP_VERSION` & `VERSION_NOTES` di `assets/config.js` agar klien otomatis membersihkan SWR cache lama (`purgeStaleCacheOnDeploy`).
   - Ubah `CONFIG.SCHEMA_VERSION` di `backend/Code.gs` bila menambah kolom/sheet baru agar `autoSyncSchemaAndHeal_` menyinkronkan sheet otomatis.
4. **Hormati kontrak `CacheService` & `LockService`**:
   - Setiap operasi tulis (`append`/`update`/`delete`) wajib berada dalam `withScriptLock_()` dan menutup dengan `bumpDataVersion_()`.
   - Operasi baca (`read`) harus melewati `readSheetCached_(sheetName, bypass)` tanpa membombardir `bumpDataVersion_()` secara global.
5. **Uji sintaks sebelum push**:
   - Jalankan validasi sintaks JS/GS (`Code.gs`, `assets/*.js`, dan script inline semua `*.html`).
6. **Deploy dua arah setelah update**:
   - Backend: `cd backend && npx @google/clasp push --force && npx @google/clasp deploy -i AKfycby0s3FZpqj4KAcm6FT-mUygo4ykbb4pgO_A3YnFAOCGKziKJC-a7lDQg7_co3U4xQZT -d "SIGURU <versi>"` (catatan: otorisasi browser diperlukan 1 kali apabila scope OAuth berubah).
   - Frontend/Repo: `git add -A && git commit -m "..." && git push origin main` ke GitHub (atau gunakan `push-otomatis.cmd`).
7. **Perbarui `Catatan.md` ini** setiap kali menambah fitur, endpoint, halaman HTML, kolom sheet, atau deployment ID baru.

---

## 7. Log Pembaruan Terakhir
- **`v3.2.0`** *(Origin Apps Script)*: Versi monolith awal `HtmlService` berbasis `google.script.run`. *(Folder `cloned_origin/` sudah dihapus karena tidak lagi digunakan).*
- **`v3.3.0`** *(Migrasi Dual-Host & Audit Skeptis)*: Pemecahan menjadi HTML statis modular + API JSON `Code.gs`, integrasi Spreadsheet ID baru, keamanan SHA-256 + Session Token + RBAC, mesin PDF vector + Kop Surat + `doc.link()`, perbaikan fallback `admin`, proteksi `safeGetItem` iframe, & fitur analitik Dashboard (`todayClassStatus`, `highAlpa`).
- **`v3.4.0`** *(Rilis Saat Ini)*:
  - Optimasi DB cepat & fleksibel: `_SS_MEMO`, `_REQ_MEMO`, chunked `CacheService` >95 KB, filter & pagination server pada `getRekapAbsen` & `getHasilJurnal`, deduplikasi payload TTD `@profile`, Request In-Flight Deduplication, dan pemuatan paralel `Promise.all` + SWR + opsi Mode Cepat Periode vs Semua Riwayat DB.
  - Penambahan **Menu TTD Kepala Sekolah** di sidebar & halaman `pengaturan-sistem.html` (`#sec-ttd-kepsek`) dengan mode URL/Upload/Kanvas langsung serta default URL `https://drive.google.com/thumbnail?id=1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI`.
  - Penyempurnaan UI Minimalist Flat Design (tanpa shadow berat, animasi morph segmen/pil/stagger), **Menu Filter Dropdown** collapsible di `rekap-absen.html` & `hasil-jurnal.html`, serta tombol bawah mobile untuk seluruh role termasuk `login.html` + sticky submit pada `form-absen.html`.
  - Konfigurasi default `/exec` URL di `assets/config.js`, penghapusan `cloned_origin/`, pembuatan `.gitignore`, penulisan `Catatan.md`, dan `Readme.md` (panduan ganti database & push ke GitHub Pages).
  - Penambahan tombol mata di seluruh input password (`login.html`, `user-management.html`, `profil.html`), perbaikan dropdown filter tidak terpotong (`.morph-collapse.open > div { overflow: visible }`), fitur **Kelas Khusus** opsional & auto-lock untuk role `Guru` dan `Guru Mapel`, serta tata letak grid lampiran PDF yang padat (`drawEvidenceImagesGrid` berkesinambungan tanpa ruang kosong berlebih).
  - Pembaruan UI optimistik & invalidasi cache tertarget untuk mempercepat Simpan/Edit/Hapus, pemisahan penuh `DataUser` agar tidak masuk ke Master Murid & Guru, penambahan menu **5. Pengaturan Mode Publik** di `pengaturan-sistem.html`, serta tombol & popup **Input Absen** (`rekap-absen.html`) dan **Input Jurnal KBM** (`hasil-jurnal.html`) pada Mode Publik.
- **`v3.5.0`** *(Rilis Saat Ini)*:
  - Sinkronisasi penuh `Semester Aktif` mode **`Otomatis`** (Juli–Desember = `Ganjil`, Januari–Juni = `Genap`) atau manual di Pengaturan Sistem, serta penyelarasan seluruh badge header, form, dan filter agar seragam mengikuti Pengaturan Sistem (`semesterAktif` & `tahunAjaranAktif`).
  - Penyempurnaan tampilan popup **Input Absen** & **Input Jurnal KBM** Mode Publik (grid 2–3 kolom lega, auto-pertemuan, bottom-sheet modal & tombol sentuh penuh untuk mode mobile).
  - Penambahan **Menu 6. Reset & Hapus Data Database / Drive** ber-ceklis dengan konfirmasi `HAPUS` di `pengaturan-sistem.html` & `resetSystemDataEndpoint` di `Code.gs`, penampilan kolom **TTD Guru** pada tabel dan PDF **Hasil Jurnal Guru** (termasuk saat Mode Publik), serta input *searchable ComboBox* pada **Kelas Khusus** dan **Ambil dari Master Guru** di `user-management.html`.
- **`v3.6.0`** *(Rilis Saat Ini)*:
  - Penambahan menu **`Rekap Kehadiran`** ([rekap-kehadiran.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/rekap-kehadiran.html)) pada grup **Laporan & Rekap** untuk memantau otomatis murid dengan akumulasi **Alpa, Sakit, Izin, dan Dispen terbanyak**.
  - Dilengkapi 4 kartu ringkasan murid teratas per kategori, filter cepat pilihan kategori (`Semua (A/S/I/D)`, `Alpa`, `Sakit`, `Izin`, `Dispen`) + *Menu Filter Dropdown* (`Kelas`, `Guru`, `Mapel`, `Semester`, `TA`, `Tanggal`, `Cari Cepat`, `Mode Cepat / Semua Riwayat`), tabel `NISN, Nama Siswa, Jenis Kelamin, Jumlah Alpa, Jumlah Sakit, Jumlah Izin, Jumlah Dispen`, popup rincian tanggal ketidakhadiran siswa, serta ekspor Excel dan PDF (`PdfEngine.generateRekapKehadiranPdf`).
- **`v3.7.0`** *(Rilis Sebelumnya)*:
  - Penggantian **Ekspor Excel** menjadi **Ekspor DOCX** (`assets/docx-engine.js` berbasis `docx@9.18.0`) pada seluruh menu **Laporan & Rekap** (`rekap-absen.html`, `rekap-kehadiran.html`, `hasil-jurnal.html`) dengan layout, Kop Surat, Sumber Data klik-aktif, kolom tabel (`FIXED` layout), orientasi Portrait/Landscape, lampiran bukti foto & tautan Drive, serta dual signature Kepala Sekolah + TTD Guru & NIP persis seperti Ekspor PDF-nya. *(Menu `Master Data` & `Manajemen Pengguna` tetap mempertahankan `Template/Impor/Ekspor Excel` untuk alur impor massal `.xlsx`)*.
- **`v3.7.1`** *(Rilis Saat Ini)*:
  - Perbaikan *word-wrapping* ketat untuk URL panjang pada **Sumber Data** (PDF & DOCX di ketiga laporan: Rekap Absen, Rekap Kehadiran, Hasil Jurnal) serta tautan lampiran **Bukti** agar tetap berada di dalam margin kertas dan setiap baris terhubung ke URL utuhnya (`doc.link` / `ExternalHyperlink`).
  - Penambahan tanda wajib `*` dan validasi ketat seluruh field **Formulir Log Kegiatan Mengajar (KBM)** (`form-jurnal.html`, popup Mode Publik di `hasil-jurnal.html`, serta `submitJurnalEndpoint` di `backend/Code.gs`), serta penguncian otomatis tombol Simpan dan verifikasi `fileId`/`url` di `createEvidenceManager` selama proses upload bukti ke Drive masih berlangsung.
- **`v3.8.0`** *(Rilis Sebelumnya)*:
  - Penambahan **Master Perangkat Kelas** ([master-perangkat.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/master-perangkat.html) & sheet `DataPerangkatKelas`), **Jurnal Murid** ([jurnal-murid.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/jurnal-murid.html) & sheet `JurnalMurid`), **Hasil Jurnal Murid** ([hasil-jurnal-murid.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/hasil-jurnal-murid.html)) pada grup Laporan & Rekap serta Web Publik dengan tombol popup `+ Input Jurnal Murid`, dan pembatasan `Rekap Kehadiran` agar tidak tampil di Web Publik.
- **`v3.8.1`** *(Rilis Sebelumnya)*:
  - Pemisahan kolom & pengaturan URL Sumber Data antara **Jurnal Mengajar** (`Link Hasil Jurnal` / `linkHasilJurnal`) dan **Jurnal Murid** (`Link Hasil Jurnal Murid` / `linkHasilJurnalMurid`) pada `Pengaturan` database, menu Pengaturan Sistem (`#sec-drive-api`), serta generator PDF & DOCX (`generateRekapJurnalMuridPdf` / `generateRekapJurnalMuridDocx`).
  - Penambahan tombol **Buka Web Publik &rarr;** pada [dashboard.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/dashboard.html) khusus akun `Admin`.
- **`v3.8.2`** *(Rilis Sebelumnya)*:
  - Penambahan tombol pintasan **Buka Web Publik** pada **Sidebar** (tepat di atas tombol `Keluar`) dan **Web Publik** pada **Topbar** ([app-core.js](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/app-core.js)) yang tampil eksklusif untuk akun dengan role `Admin`, melengkapi tombol `Buka Web Publik →` pada Hero Banner `dashboard.html`.
- **`v3.8.3`** *(Rilis Sebelumnya)*:
  - Perbaikan tata letak Sidebar mode mobile (`@media (max-width: 1023px)` di [app-theme.css](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/app-theme.css) & [app-core.js](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/app-core.js)): teks nama pengguna di atas tombol `Buka Web Publik` disembunyikan pada layar mobile (`hidden lg:block`) dan batas bawah `.app-sidebar` berhenti tepat di atas `.mobile-bottom-nav` sehingga tombol `Keluar` tidak terhalang navigasi bawah.
- **`v3.8.4`** *(Rilis Sebelumnya)*:
  - Penyelarasan tombol navigasi bawah mode mobile di [login.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/login.html) agar sama dengan `MOBILE_NAV_BY_ROLE['Guest']` (`Beranda`, `Rekap Absen`, `Jurnal Guru`, `Jurnal Murid`, `Login`), perapian label `Hasil Jurnal` untuk role `Guru Mapel` di [config.js](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/config.js), serta perataan teks `.mobile-nav-item` di [app-theme.css](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/app-theme.css).
- **`v3.8.5`** *(Rilis Saat Ini)*:
  - Penambahan menu dropdown pada ikon profil di header (`#header-profile-dd` pada [app-core.js](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/assets/app-core.js)) untuk akses cepat **Profil & TTD Saya**, **Keamanan Password** (`#sec-keamanan-password` pada [profil.html](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/profil.html)), dan **Keluar Akun**.
