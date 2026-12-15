# Sistem Administrasi RT

Aplikasi web full-stack untuk pengelolaan administrasi Rukun Tetangga (RT) secara terpadu—mencakup pendataan warga, kas keuangan & iuran bulanan per KK, layanan persuratan resmi siap cetak PDF, pengaduan warga, notifikasi serta bot WhatsApp, hingga asisten administrasi cerdas.

![React](https://img.shields.io/badge/React-19-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.8-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-6-646CFF?logo=vite&logoColor=white)
![Express](https://img.shields.io/badge/Express-4-000000?logo=express&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-4-06B6D4?logo=tailwindcss&logoColor=white)

---

## ✨ Fitur Utama

### 1. Dashboard Ringkas & Analitik
- Ringkasan jumlah penduduk, kepala keluarga (KK), rasio gender, distribusi usia, serta statistik pengaduan dan surat.
- Grafik arus pemasukan dan pengeluaran kas 6 bulan terakhir beserta rincian saldo **Kas Tunai** dan **Saldo Bank**.

### 2. Manajemen Data Warga & Ekstraksi Kartu Keluarga (KK)
- **CRUD Data Kependudukan Lengkap**: NIK, No. KK, hubungan keluarga, pekerjaan, pendidikan, golongan darah, status kependudukan, BPJS, bansos, hingga nomor WhatsApp.
- **Ekstrak Otomatis dari Foto / PDF Kartu Keluarga**: Unggah gambar (`JPG/PNG/WEBP/HEIC`) atau dokumen `PDF` Kartu Keluarga untuk mengisi tabel anggota keluarga secara otomatis sebelum disimpan ke sistem.
- **Import & Export**: Impor massal melalui Excel/CSV menggunakan template standar, serta ekspor laporan ke **Excel (`.xlsx`)** dan **PDF**.

### 3. Keuangan Kas RT & Ceklis Iuran Bulanan (Januari – Desember)
- **Dua Mode Input Transaksi**:
  - **Input Manual**: Pencatatan pemasukan, pengeluaran operasional, serta mutasi internal **Setor Bank** / **Tarik Bank** (tidak dihitung ganda sebagai pemasukan/pengeluaran).
  - **Ceklis Bulan per KK**: Tabel matriks Januari–Desember per Kepala Keluarga untuk iuran rutin (misalnya *Iuran Dansos*, *Iuran Sampah*, *Jimpitan Ronda*). Setiap ceklis langsung tercatat ke riwayat transaksi, dan kenaikan tarif tidak membebani bulan yang sudah lunas sebelumnya.
- **Pengingat & Kuitansi WhatsApp**: Kirim pengingat tagihan massal atau bukti pembayaran langsung ke nomor WA warga.
- **Laporan Resmi**: Ekspor rekap transaksi terfilter ke **Excel** dan **PDF**.

### 4. Layanan Persuratan Digital & Cetak PDF
- Pengajuan surat warga beserta unggah dokumen pendukung (`JPG/PNG/WEBP/PDF`).
- Pratinjau surat resmi dengan penomoran otomatis format `....../SKP/[RT]-[RW]/[Bulan Romawi]/[Tahun]` (contoh: `....../SKP/004-003/XII/2026`).
- **Cetak PDF & Print Langsung**: Unduh surat satuan ber-KOP resmi dalam format PDF (mendukung penyesuaian logo KOP surat oleh pengurus).

### 5. Pengaduan Warga
- Pelaporan keluhan lingkungan beserta kategori, lokasi kejadian, dan unggah foto bukti.
- Pelacakan status (`Masuk`, `Diproses`, `Selesai`, `Ditolak`), tanggapan pengurus, serta notifikasi otomatis ke pelapor.

### 6. Integrasi WhatsApp Bot & Broadcast (Fonnte + Opsi WA Langsung)
- **Broadcast Pesan Personal**: Mendukung tag variabel dinamis (`{nama}`, `{bulan}`, `{nominal}`, `{tanggal}`, `{kegiatan}`, `{lokasi}`, `{rekening}`).
- **Antrean Pengiriman & Auto-Retry**: Antrean latar belakang otomatis mencoba ulang pengiriman saat gateway terganggu.
- **Bot Layanan Mandiri**: Webhook otomatis membalas perintah warga seperti `INFO`, `IURAN`, `SURAT`, `KAS`, dan `KONTAK`.
- **Alternatif WA Web / App**: Tetap dapat mengirim pesan langsung tanpa gateway aktif.

### 7. Asisten Administrasi Cerdas
- Bantuan penyusunan draf surat, pesan pengumuman warga, konsultasi tata kelola RT/RW, dan tanya jawab layanan administrasi.

---

## 🔐 Hak Akses Pengguna (Multi-Role)

| Peran (`ROLE`) | Warga | Keuangan | Persuratan | Pengaduan | WhatsApp & Pengaturan | Kelola Akun User |
| :--- | :---: | :---: | :---: | :---: | :---: | :---: |
| **`admin`** | Penuh | Penuh | Penuh | Penuh | Penuh | Tambah & Hapus |
| **`ketua`** | Penuh | Penuh | Proses & KOP | Proses | Penuh | Lihat Daftar |
| **`sekretaris`** | Penuh | Lihat | Proses & KOP | Proses | Penuh | Lihat Daftar |
| **`bendahara`** | Lihat | Penuh | Ajukan & Lihat | Proses | — | — |
| **`warga`** | — | Lihat | Ajukan & Lihat | Ajukan & Lihat | — | — |

---

## 🛠️ Teknologi yang Digunakan

- **Frontend**: React 19, TypeScript, Vite, Tailwind CSS v4, React Router v7, Recharts, Lucide React, Motion
- **Backend Server**: Node.js, Express 4 (`server.ts`), autentikasi sesi cookie (`HttpOnly`, `SameSite`, password hash `scrypt`), serta sinkronisasi Google Apps Script
- **Dokumen & Ekspor**: `jspdf`, `jspdf-autotable`, `xlsx`
- **Integrasi Eksternal**: Google Apps Script / Google Sheets, Fonnte WhatsApp API, `@google/genai`

---

## 🚀 Panduan Instalasi & Menjalankan Lokal

### Prasyarat
- **Node.js** versi `20+`
- **npm** (atau package manager yang kompatibel)

### 1. Clone Repositori & Pasang Dependensi
```bash
git clone <url-repositori-anda>
cd <nama-folder-proyek>
npm install
```

### 2. Konfigurasi Variabel Lingkungan
Salin berkas `.env.example` menjadi `.env`, lalu sesuaikan nilainya:
```bash
cp .env.example .env
```

Daftar variabel yang didukung:

| Variabel | Wajib | Keterangan |
| :--- | :---: | :--- |
| `VITE_GAS_URL` | Opsional | URL Web App Google Apps Script untuk sinkronisasi Google Sheets |
| `SESSION_SECRET` | Disarankan (Prod) | Kunci acak penandatangan cookie sesi login server |
| `ADMIN_PASSCODE` | Opsional | Kode otorisasi awal saat membuat akun Admin pertama kali |
| `GEMINI_API_KEY` | Opsional | Kunci API server untuk fitur Asisten Cerdas & Ekstraksi Kartu Keluarga |
| `FONNTE_TOKEN` | Opsional | Token perangkat Fonnte (juga dapat diatur melalui menu Pengaturan aplikasi) |
| `FONNTE_WEBHOOK_SECRET` | Opsional | Secret header/query untuk mengamankan endpoint webhook Fonnte |
| `ADMIN_PHONE` | Opsional | Nomor WhatsApp default admin/pengurus RT |

> **Catatan**: Jika belum menghubungkan Google Sheets atau API eksternal saat pengembangan lokal, server tetap dapat berjalan menggunakan penyimpanan state lokal pada server.

### 3. Jalankan Server Pengembangan
```bash
npm run dev
```
Aplikasi berjalan pada **`http://localhost:3000`**.

Saat pertama kali dijalankan tanpa akun Admin yang tersimpan, halaman login akan menyediakan formulir **Setup Admin Awal**.

### 4. Sinkronisasi Google Sheets (Opsional)
Ikuti panduan lengkap pada [GOOGLE_APPS_SCRIPT.md](./GOOGLE_APPS_SCRIPT.md) dan salin skrip di [GAS_CODE.gs](./GAS_CODE.gs) ke proyek Google Apps Script Anda untuk mengaktifkan penyimpanan berbasis Google Spreadsheet.

---

## 📜 Skrip Perintah (`package.json`)

| Perintah | Fungsi |
| :--- | :--- |
| `npm run dev` | Menjalankan server Express + Vite middleware di port `3000` |
| `npm run build` | Membuild frontend (`dist/`) dan bundle server produksi (`dist/server.cjs`) |
| `npm run start` | Menjalankan hasil build produksi dari `dist/server.cjs` |
| `npm run lint` | Menjalankan pemeriksaan tipe TypeScript (`tsc --noEmit`) |
| `npm run clean` | Menghapus direktori hasil build `dist/` |

---

## 📁 Struktur Proyek

```text
├── server.ts                  # Backend Express, autentikasi sesi, proxy data, queue WA & endpoint dokumen/AI
├── src/
│   ├── App.tsx                # Router utama & proteksi rute berbasis peran
│   ├── pages/                 # Halaman Dashboard, Warga, Keuangan, Pengaduan, Surat, WhatsApp, Setting, Login
│   ├── components/            # Komponen modal (termasuk Ekstraksi KK), sidebar, broadcast WA, antrean & logo KOP
│   ├── services/api.ts        # Klien API terpusat
│   ├── utils/                 # Helper ekspor Excel/PDF, parser CSV, kompresi gambar & format telepon Indonesia
│   └── types.ts               # Definisi tipe TypeScript
├── GAS_CODE.gs                # Skrip Google Apps Script untuk integrasi Google Sheets
├── GOOGLE_APPS_SCRIPT.md      # Panduan setup Google Apps Script & Spreadsheet
└── .env.example               # Contoh template variabel lingkungan
```

---

## ⚠️ Catatan Keamanan Repositori

- **Jangan pernah mengunggah berkas `.env`** atau kunci API asli ke repositori GitHub.
- Jika Anda menjalankan aplikasi dengan data warga sungguhan, pastikan berkas penyimpanan lokal server (`warga_state.json`, `users_state.json`, `settings_state.json`, `surat_state.json`, `pengaduan_state.json`, `keuangan_state.json`, `whatsapp_queue.json`) **tidak ikut di-commit** ke repositori publik agar data pribadi warga tetap terlindungi.
