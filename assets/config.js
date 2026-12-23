/**
 * Konfigurasi Global Frontend SIGURU (Dual-Host: GitHub Pages / Google Sites / Apps Script)
 * Zero-HTML-Edit: seluruh halaman HTML membaca konfigurasi dari file ini.
 */
window.APP_CONFIG = {
  APP_NAME: 'SIGURU',
  APP_VERSION: 'v3.8.5',
  VERSION_DATE: '23 Des 2026',
  VERSION_NOTES: [
    'Penambahan menu dropdown pada ikon profil di header untuk akses cepat Profil & TTD Saya, Keamanan Password, dan Keluar Akun.',
    'Penyelarasan tombol penting navigasi bawah mobile di seluruh halaman termasuk login.html (Beranda, Rekap Absen, Jurnal Guru, Jurnal Murid, Login) & label Hasil Jurnal pada Guru Mapel.',
    'Perbaikan tampilan drawer Sidebar mode mobile: menyembunyikan teks nama user di atas tombol Buka Web Publik & menyesuaikan tinggi sidebar agar tombol Keluar tampil penuh di atas bar navigasi bawah.',
    'Penambahan tombol pintasan Buka Web Publik di Sidebar & Topbar khusus untuk role Admin (melengkapi tombol di Hero Banner Dashboard).',
    'Pemisahan Sumber Data URL antara Jurnal Mengajar Guru (Link Hasil Jurnal) dan Jurnal Murid (Link Hasil Jurnal Murid) pada Pengaturan Sistem, database, PDF, & DOCX.',
    'Penambahan tombol pintasan Buka Web Publik pada Dashboard Admin.',
    'Penambahan Master Perangkat Kelas (di grup Master Data) yang mengambil data dari Master Induk Murid.',
    'Menu baru Jurnal Murid (Input Jurnal Keseharian) & Hasil Jurnal Murid di Web Publik lengkap tombol popup.',
    'Menyembunyikan Rekap Kehadiran dari halaman publik & perbaikan wrap URL Sumber Data PDF/DOCX.'
  ],

  DEFAULT_WEB_APP_URL: 'https://script.google.com/macros/s/AKfycby0s3FZpqj4KAcm6FT-mUygo4ykbb4pgO_A3YnFAOCGKziKJC-a7lDQg7_co3U4xQZT/exec',
  SPREADSHEET_ID: '1C-6d3S4-iuwvQnUP2zJ84uovi2oQ-caTr7jO0itdrpE',
  UPLOAD_FOLDER_ID: '1VHNMGtrx9ajVd_uEYnXyiNHvRu5GqOae',
  DEFAULT_NAMA_SEKOLAH: 'SMK Negeri FYJ Channel',
  DEFAULT_LOGO_ID: '1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI',
  DEFAULT_KOP_ID: '1Z80pVGJv9v-GFwjE1_kBi_G9uRlR2gN7',
  DEFAULT_TTD_KEPSEK_ID: '1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI',
  DEFAULT_TTD_KEPSEK_URL: 'https://drive.google.com/thumbnail?id=1GUfUommgYjV-cnhU0tTB8kRJy8iXagkI',

  ADMIN_MENU_GROUPS: [
    {
      group: 'Utama',
      theme: 'grp-theme-utama',
      items: [
        { label: 'Dashboard', href: 'dashboard.html', icon: 'dashboard', roles: ['Admin', 'Guru', 'Guru Mapel'] }
      ]
    },
    {
      group: 'Presensi & KBM',
      theme: 'grp-theme-input',
      items: [
        { label: 'Absen Murid', href: 'form-absen.html', icon: 'attendance', roles: ['Admin', 'Guru', 'Guru Mapel', 'Murid'] },
        { label: 'Jurnal Murid', href: 'jurnal-murid.html', icon: 'edit', roles: ['Admin', 'Guru', 'Guru Mapel', 'Murid'] },
        { label: 'Input Jurnal KBM', href: 'form-jurnal.html', icon: 'book', roles: ['Admin', 'Guru', 'Guru Mapel'] }
      ]
    },
    {
      group: 'Master Data',
      theme: 'grp-theme-db',
      items: [
        { label: 'Master Murid & Guru', href: 'master-data.html', icon: 'students', roles: ['Admin'] },
        { label: 'Master Perangkat Kelas', href: 'master-perangkat.html', icon: 'users', roles: ['Admin'] }
      ]
    },
    {
      group: 'Laporan & Rekap',
      theme: 'grp-theme-hasil',
      items: [
        { label: 'Rekap Absen Murid', href: 'rekap-absen.html', icon: 'recap', roles: ['Admin', 'Guru', 'Guru Mapel', 'Guest'] },
        { label: 'Rekap Kehadiran', href: 'rekap-kehadiran.html', icon: 'barChart', roles: ['Admin', 'Guru', 'Guru Mapel'] },
        { label: 'Hasil Jurnal Guru', href: 'hasil-jurnal.html', icon: 'book', roles: ['Admin', 'Guru', 'Guru Mapel', 'Guest'] },
        { label: 'Hasil Jurnal Murid', href: 'hasil-jurnal-murid.html', icon: 'recap', roles: ['Admin', 'Guru', 'Guru Mapel', 'Guest'] }
      ]
    },
    {
      group: 'Pengaturan',
      theme: 'grp-theme-pengaturan',
      items: [
        { label: 'Pengaturan Sistem', href: 'pengaturan-sistem.html', icon: 'settings', roles: ['Admin'] },
        { label: 'TTD Kepala Sekolah', href: 'pengaturan-sistem.html#sec-ttd-kepsek', icon: 'edit', roles: ['Admin'] },
        { label: 'Manajemen Pengguna', href: 'user-management.html', icon: 'users', roles: ['Admin'] },
        { label: 'Profil & TTD Saya', href: 'profil.html', icon: 'profile', roles: ['Admin', 'Guru', 'Guru Mapel', 'Murid'] }
      ]
    }
  ],

  MOBILE_NAV_BY_ROLE: {
    'Admin': [
      { label: 'Dashboard', href: 'dashboard.html', icon: 'dashboard' },
      { label: 'Absen', href: 'form-absen.html', icon: 'attendance' },
      { label: 'Jurnal', href: 'form-jurnal.html', icon: 'book' },
      { label: 'Rekap', href: 'rekap-absen.html', icon: 'recap' },
      { label: 'Menu', action: 'drawer', icon: 'menu' }
    ],
    'Guru': [
      { label: 'Dashboard', href: 'dashboard.html', icon: 'dashboard' },
      { label: 'Absen', href: 'form-absen.html', icon: 'attendance' },
      { label: 'Jurnal', href: 'form-jurnal.html', icon: 'book' },
      { label: 'Rekap', href: 'rekap-absen.html', icon: 'recap' },
      { label: 'Menu', action: 'drawer', icon: 'menu' }
    ],
    'Guru Mapel': [
      { label: 'Dashboard', href: 'dashboard.html', icon: 'dashboard' },
      { label: 'Absen', href: 'form-absen.html', icon: 'attendance' },
      { label: 'Jurnal', href: 'form-jurnal.html', icon: 'book' },
      { label: 'Hasil Jurnal', href: 'hasil-jurnal.html', icon: 'recap' },
      { label: 'Menu', action: 'drawer', icon: 'menu' }
    ],
    'Murid': [
      { label: 'Absen Kelas', href: 'form-absen.html', icon: 'attendance' },
      { label: 'Jurnal Murid', href: 'jurnal-murid.html', icon: 'edit' },
      { label: 'Profil', href: 'profil.html', icon: 'profile' },
      { label: 'Menu', action: 'drawer', icon: 'menu' }
    ],
    'Guest': [
      { label: 'Beranda', href: 'index.html', icon: 'dashboard' },
      { label: 'Rekap Absen', href: 'rekap-absen.html', icon: 'recap' },
      { label: 'Jurnal Guru', href: 'hasil-jurnal.html', icon: 'book' },
      { label: 'Jurnal Murid', href: 'hasil-jurnal-murid.html', icon: 'edit' },
      { label: 'Login', href: 'login.html', icon: 'login' }
    ]
  }
};
