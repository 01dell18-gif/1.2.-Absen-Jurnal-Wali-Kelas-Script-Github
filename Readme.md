# SIGURU — Sistem Informasi Guru Terpadu (Absensi Murid & Jurnal KBM)

**SIGURU (`v3.8.0`)** adalah aplikasi web **Dual-Host** untuk pencatatan **Presensi Kehadiran Siswa** dan **Jurnal Kegiatan Belajar Mengajar (KBM)** yang memisahkan:
- **Frontend Statis Modular** (HTML + Tailwind CSS + Vanilla JS di folder root & `assets/`) → dapat di-host di **GitHub Pages**, **Google Sites**, Vercel, Netlify, atau hosting statis apa pun.
- **Backend API & Database** (`backend/Code.gs` di **Google Apps Script** + **Google Spreadsheet** + **Google Drive**) → mengontrol database, autentikasi sesi server, enkripsi password, cache cepat, upload bukti, dan proxy aset PDF.

---

## Fitur Utama

1. **Multi-Role RBAC (`Admin`, `Guru`, `Guru Mapel`, `Murid`, `Guest`)**:
   - **Admin**: Akses penuh Master Data Murid/Guru, Manajemen Pengguna, Pengaturan Sistem & TTD Kepala Sekolah, serta seluruh Rekap Absen & Jurnal.
   - **Guru**: Input absensi kelas & jurnal KBM (nama guru terkunci ke akun sendiri; jika *Kelas Khusus* diatur di Manajemen Pengguna maka kelas otomatis terisi & terkunci, jika kosong bebas memilih semua kelas), edit/hapus data miliknya, profil & TTD digital.
   - **Guru Mapel**: Fleksibel memilih guru pengampu saat input/edit Absen & Jurnal (jika *Kelas Khusus* diatur maka kelas otomatis terisi & terkunci; jika kosong bebas memilih semua kelas).
   - **Murid (Perwakilan Kelas)**: Presensi harian kelas (`form-absen.html`) & **Jurnal Murid** (`jurnal-murid.html`) pada kelas binaannya (`Kelas` terkunci).
   - **Guest (Publik)**: Akses baca-saja ke Beranda (`index.html`), Rekap Absen (`rekap-absen.html`), Hasil Jurnal Guru (`hasil-jurnal.html`), dan **Hasil Jurnal Murid** (`hasil-jurnal-murid.html`) dengan NISN disamarkan dan NIP disembunyikan, serta dilengkapi tombol popup **Input Absen**, **Input Jurnal KBM**, dan **Input Jurnal Murid** sesuai pengaturan kelas **Pengaturan Mode Publik**. *(Menu `Rekap Kehadiran` khusus untuk Admin/Guru/Guru Mapel dan tidak ditampilkan di Web Publik)*.
   - **Master Perangkat Kelas (`master-perangkat.html`)**: Pengelolaan perangkat kelas yang datanya diambil langsung dari Master Induk Murid (`DataMuridGuru`) dan otomatis muncul di dropdown `Nama Pembuat Jurnal` pada **Jurnal Murid**.
   - **Rekap Kehadiran (`rekap-kehadiran.html`)**: Halaman khusus di grup **Laporan & Rekap** untuk melacak otomatis peringkat siswa dengan akumulasi **Alpa, Sakit, Izin, dan Dispen** terbanyak lengkap dengan filter kategori, rincian tanggal per siswa, serta ekspor DOCX dan PDF.
2. **Database Cepat & Fleksibel**:
   - L1 Request Memo (`_REQ_MEMO`), L2 Chunked `CacheService` (mendukung data >95 KB hingga ~800 KB), filter server (`semester`, `tahunAjaran`, `kelas`, `mapel`, `namaGuru`, `dateFrom`, `dateTo`, `q`, `limit`), deduplikasi payload TTD (`@profile`), serta pemuatan paralel `Promise.all` + **SWR Cache** dan pilihan **Mode Cepat (Periode Dipilih)** vs **Semua Riwayat DB**.
3. **UI/UX Minimalist Flat Design + Animasi Morph & Mode Mobile**:
   - Tampilan datar bersih tanpa bayangan berat dengan animasi morph pada kartu, switch, akordeon, dan **Menu Filter Dropdown** yang ringkas (klik tombol *Menu Filter* untuk membuka/menutup opsi filter).
   - Responsif penuh di layar HP/tablet dengan **Bottom Navigation Bar** sesuai masing-masing peran akses.
4. **Laporan PDF Vektor, Ekspor DOCX & TTD Guru**:
   - Ekspor **DOCX** (`.docx` melalui `assets/docx-engine.js`) dan **PDF** resmi (`jsPDF` + `autoTable` melalui `assets/pdf-engine.js`) dengan tata letak identik: **Kop Surat proporsional**, **TTD Kepala Sekolah** (kiri), **TTD Guru** di dalam tabel Jurnal maupun blok tanda tangan bawah (termasuk pada Mode Publik), **NIP**, serta **lampiran bukti foto & tautan Drive klik-aktif** (`doc.link` / `ExternalHyperlink`). *(Khusus Master Data & Manajemen User tetap menyediakan Impor/Ekspor Excel massal).*
5. **Menu TTD Kepsek, Mode Publik & Reset Data Terpilih**:
   - Pengaturan **TTD Kepala Sekolah** via URL/Upload/Kanvas langsung, **Pengaturan Mode Publik** (pembatasan kelas publik & popup input cepat), serta menu **Reset & Hapus Data Database / Google Drive** ber-ceklis dengan konfirmasi `HAPUS` untuk Admin.

---

## Panduan Login Awal

- Aplikasi membaca akun dari sheet **`DataUser`** di Google Spreadsheet database Anda.
- Jika sheet `DataUser` **sudah memiliki akun Admin** (contoh pada database bawaan: username **`ferryxz`**), silakan login menggunakan username & password Admin yang sudah ada di sheet `DataUser` tersebut.
- Akun cadangan `admin` / `Admin@2026` **hanya** dibuat otomatis apabila sheet `DataUser` masih kosong atau belum memiliki satu pun akun Admin aktif yang valid.

---

## Cara Mengganti Database Baru (Spreadsheet, Drive & Apps Script Baru)

Jika Anda ingin menghubungkan web ini ke **Google Spreadsheet baru**, **Folder Drive baru**, atau **Proyek Google Apps Script baru**, ikuti langkah berikut secara berurutan:

### 1. File yang Wajib Diedit

| No | File | Bagian / Variabel yang Harus Diubah | Keterangan |
| :-: | :--- | :--- | :--- |
| 1 | `backend/Code.gs` | `CONFIG.SPREADSHEET_ID`<br>`CONFIG.UPLOAD_FOLDER_ID`<br>`CONFIG.DEFAULT_LOGO_ID`<br>`CONFIG.DEFAULT_KOP_ID`<br>`CONFIG.DEFAULT_TTD_KEPSEK_ID` | Ganti dengan ID Spreadsheet baru, ID Folder Drive tujuan upload bukti/aset, serta ID file Logo/Kop/TTD default (opsional). |
| 2 | `backend/.clasp.json` | `"scriptId"` | Ganti dengan **Script ID** dari proyek Google Apps Script baru (jika membuat project Apps Script baru). |
| 3 | `assets/config.js` | `DEFAULT_WEB_APP_URL`<br>`SPREADSHEET_ID`<br>`UPLOAD_FOLDER_ID`<br>`DEFAULT_NAMA_SEKOLAH`<br>`DEFAULT_LOGO_ID`<br>`DEFAULT_KOP_ID`<br>`DEFAULT_TTD_KEPSEK_ID`<br>`DEFAULT_TTD_KEPSEK_URL` | **Wajib samakan** `SPREADSHEET_ID` dan `UPLOAD_FOLDER_ID` dengan `backend/Code.gs`. Isi `DEFAULT_WEB_APP_URL` dengan URL `/exec` hasil deploy Apps Script baru. |

> **Catatan:** Anda **tidak perlu** mengedit file HTML satu per satu (`index.html`, `login.html`, dll.) karena seluruh halaman membaca konfigurasi secara terpusat dari `assets/config.js`.

### 2. Push & Deploy Backend ke Apps Script
Jalankan di terminal (atau gunakan `push-otomatis.cmd`):
```powershell
cd backend
npx @google/clasp push --force
npx @google/clasp deploy -d "Deploy database baru"
```
Catat URL Web App (`/exec`) yang dihasilkan lalu masukkan ke `DEFAULT_WEB_APP_URL` di `assets/config.js`.

### 3. Otorisasi 1 Kali & Sinkronisasi Sheet Otomatis
1. Buka editor **Google Apps Script** proyek Anda di browser.
2. Pilih fungsi **`setupSheetsEndpoint`** lalu klik **Run** (sekali saja) untuk memberi izin OAuth (*Spreadsheet*, *Google Drive*, *External Request*).
   - Fungsi ini otomatis membuat/melengkapi 6 sheet yang dibutuhkan (`Pengaturan`, `DataMuridGuru`, `HasilAbsen`, `DataJurnalGlobal`, `DataUser`, `Sessions`) beserta header kolomnya.
3. Klik **Deploy → Manage deployments → Edit**:
   - *Execute as*: **Me (pemilik script)**
   - *Who has access*: **Anyone (Siapa saja)**
   - Klik **Deploy** agar endpoint `/exec` dapat diakses oleh frontend GitHub Pages / domain luar tanpa error `403`.

---

## Cara Push ke GitHub Lain & Mengaktifkan GitHub Pages

Jika Anda ingin memindahkan atau meng-host proyek ini ke **repositori / akun GitHub lain**:

### Metode 1: Lewat Terminal (`git`)
1. Buat repositori baru (kosong) di akun GitHub tujuan.
2. Buka terminal di folder root proyek ini, lalu jalankan:
   ```powershell
   git remote set-url origin https://github.com/USERNAME_BARU/NAMA_REPO_BARU.git
   git add -A
   git commit -m "Deploy SIGURU ke repositori GitHub baru"
   git push -u origin main
   ```
   *(Jika folder belum memiliki `.git`, jalankan `git init -b main` dan `git remote add origin <URL_REPO>` terlebih dahulu).*

### Metode 2: Lewat Script `push-otomatis.cmd`
1. Klik dua kali **`push-otomatis.cmd`**.
2. Pada langkah **3) Masukkan URL Repositori GitHub (.git)**, tempel URL repositori GitHub baru Anda (`https://github.com/.../...git`).
3. Tekan Enter untuk otomatis menjalankan push Apps Script + commit & push ke GitHub tujuan.

### Mengaktifkan GitHub Pages
1. Buka repositori Anda di **GitHub** → tab **Settings** → menu **Pages** (di sidebar kiri).
2. Pada bagian **Build and deployment**:
   - **Source**: pilih **Deploy from a branch**.
   - **Branch**: pilih **`main`** dan folder **`/ (root)`**, lalu klik **Save**.
3. Pastikan file **`.nojekyll`** tetap ada di root agar folder `assets/` dimuat utuh oleh GitHub Pages.
4. Tunggu 1–2 menit hingga GitHub menampilkan URL publik `https://USERNAME.github.io/NAMA_REPO/`.

---

## Dokumentasi Pedoman Developer
- [Catatan.md](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/Catatan.md) — Pedoman wajib sebelum melakukan update (skema sheet, API endpoints, RBAC, checklist versi).
- [Teknik Pembuatan.md](file:///d:/Downloads/Share-DKV%20F/COBA/1,2.%20Absen%26Jurnal%20Apps%20Script/Teknik%20Pembuatan.md) — Referensi teknis arsitektur Dual-Host.
