export type Role = 'admin' | 'ketua' | 'bendahara' | 'sekretaris' | 'warga';

export interface User {
  ID_USER: string;
  NAMA: string;
  USERNAME: string;
  PASSWORD?: string;
  ROLE: Role;
  STATUS: string;
  WARGA_ID?: string;
}

export interface Warga {
  // Data KK (Kartu Keluarga)
  ID_WARGA: string;
  NOMOR_KK: string;
  NIK: string;
  NAMA_LENGKAP: string;
  TEMPAT_LAHIR: string;
  TANGGAL_LAHIR: string;
  JENIS_KELAMIN: 'Laki-laki' | 'Perempuan';
  AGAMA: string;
  PENDIDIKAN: string;
  PEKERJAAN: string;
  GOLONGAN_DARAH: string;
  STATUS_PERKAWINAN: string;
  HUBUNGAN_KELUARGA: string;
  KEWARGANEGARAAN: 'WNI' | 'WNA';
  NOMOR_PASPOR?: string;
  NOMOR_KITAS_KITAP?: string;
  NAMA_AYAH: string;
  NAMA_IBU: string;
  ALAMAT: string;
  RT: string;
  RW: string;
  DESA_KELURAHAN: string;
  KECAMATAN: string;
  KABUPATEN_KOTA: string;
  PROVINSI: string;
  
  // Data Tambahan
  HP_WHATSAPP: string;
  STATUS_RUMAH: string;
  KETERANGAN_TINGGAL?: string;
  BPJS?: string;
  BANTUAN_SOSIAL?: string;
  KENDARAAN?: string;
  STATUS_WARGA?: 'Asli' | 'Pendatang' | string;
  KETERANGAN?: 'Umum' | 'Balita' | 'Lansia' | 'Meninggal Dunia' | 'Pindah' | 'Disabilitas' | 'Ibu Hamil' | string;
  
  // Metadata fields
  CREATED_AT?: string;
}

export interface Keuangan {
  ID_TRANSAKSI: string;
  TANGGAL: string;
  URAIAN: string;
  JENIS: 'Pemasukan' | 'Pengeluaran';
  PENERIMAAN: number;
  PENGELUARAN: number;
  SALDO: number;
  SALDO_BANK: number;
  DIBUAT_OLEH: string;
  PEMBAYAR?: string;
  NO_KK?: string;
  KATEGORI_IURAN?: string;
  PERIODE_TAHUN?: number;
  PERIODE_BULAN?: number;
  SOURCE?: 'manual' | 'checklist' | string;
  MUTASI_TYPE?: 'setor_bank' | 'tarik_bank' | string;
}

export interface Pengaduan {
  ID_PENGADUAN: string;
  TANGGAL: string;
  WARGA_ID?: string;
  USER_ID?: string;
  NAMA_PELAPOR?: string;
  HP_WHATSAPP?: string;
  KATEGORI: string;
  ISI_PENGADUAN: string;
  LOKASI?: string;
  FOTO?: string;
  STATUS: 'Masuk' | 'Diproses' | 'Selesai' | 'Ditolak';
  TANGGAPAN?: string;
  PETUGAS?: string;
}

export interface Surat {
  ID_SURAT: string;
  NOMOR_SURAT: string;
  TANGGAL: string;
  WARGA_ID?: string;
  USER_ID?: string;
  JENIS_SURAT: string;
  NAMA_PEMOHON?: string;
  NAMA_LENGKAP?: string;
  NIK?: string;
  NOMOR_KK?: string;
  JENIS_KELAMIN?: 'Laki-laki' | 'Perempuan' | string;
  TEMPAT_LAHIR?: string;
  TANGGAL_LAHIR?: string;
  KEWARGANEGARAAN?: string;
  AGAMA?: string;
  STATUS_PERKAWINAN?: string;
  PEKERJAAN?: string;
  ALAMAT?: string;
  RT?: string;
  RW?: string;
  KELURAHAN_DESA?: string;
  KECAMATAN?: string;
  KABUPATEN_KOTA?: string;
  HP_WHATSAPP?: string;
  NO_WA?: string;
  KEPERLUAN: string;
  BERLAKU_MULAI?: string;
  BERLAKU_SAMPAI?: string;
  KETERANGAN_LAIN?: string;
  KETERANGAN_TAMBAHAN?: string;
  DOKUMEN_PENDUKUNG?: string;
  DOKUMEN_NAMA?: string;
  STATUS: 'Pending' | 'Proses' | 'Selesai' | 'Ditolak';
  CATATAN?: string;
  ALASAN?: string;
  PETUGAS?: string;
  FILE_PDF?: string;
  LOGO_URL?: string;
}

export interface Setting {
  ID_SETTING: string;
  RT: string;
  RW: string;
  KELURAHAN_DESA: string;
  KECAMATAN: string;
  KABUPATEN_KOTA: string;
  PROVINSI: string;
  KETUA_RT: string;
  SEKRETARIS: string;
  BENDAHARA: string;
  HP_KETUA_RT?: string;
  HP_SEKRETARIS?: string;
  HP_BENDAHARA?: string;
  ALAMAT_LENGKAP: string;
  NOMOR_HP: string;
  REKENING_RT?: string;
  TOKEN_FONNTE: string;
  HAS_TOKEN_FONNTE?: boolean;
  THEME?: string;
  LOGO_KOP_SURAT?: string;
  TARIF_IURAN?: Record<string, number>;
}

export type WhatsAppQueueStatus = 'pending' | 'sending' | 'sent' | 'retrying' | 'failed';

export interface WhatsAppQueueItem {
  id: string;
  target: string;
  recipientName: string;
  message: string;
  status: WhatsAppQueueStatus;
  retryCount: number;
  maxRetries: number;
  lastAttempt?: string;
  nextRetryAt?: number;
  error?: string;
  createdAt: string;
  type: 'broadcast' | 'notifikasi_surat' | 'notifikasi_pengaduan' | 'notifikasi_sistem' | string;
  dismissedAlert?: boolean;
}

export interface WhatsAppQueueStats {
  total: number;
  pending: number;
  sending: number;
  sent: number;
  retrying: number;
  failed: number;
  alertsCount: number;
}
