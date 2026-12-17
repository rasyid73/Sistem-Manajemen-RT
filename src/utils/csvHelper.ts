import { formatIndonesianPhone } from './phoneHelper';
import { getLocalDateYMD } from '../lib/utils';

let lastCsvImportStats: {
  skippedCount: number;
  totalRows: number;
  skipReasons: string[];
} = { skippedCount: 0, totalRows: 0, skipReasons: [] };

export function getLastCsvImportStats() {
  return {
    ...lastCsvImportStats,
    skipReasons: [...lastCsvImportStats.skipReasons],
  };
}

// Utility to parse dates and clean records
export interface WargaSeed {
  ID_WARGA: string;
  NOMOR_KK: string;
  NIK: string;
  NAMA_LENGKAP: string;
  TEMPAT_LAHIR: string;
  TANGGAL_LAHIR: string;
  JENIS_KELAMIN: string;
  AGAMA: string;
  PENDIDIKAN: string;
  PEKERJAAN: string;
  GOLONGAN_DARAH: string;
  STATUS_PERKAWINAN: string;
  HUBUNGAN_KELUARGA: string;
  KEWARGANEGARAAN: string;
  NOMOR_PASPOR: string;
  NOMOR_KITAS_KITAP: string;
  NAMA_AYAH: string;
  NAMA_IBU: string;
  ALAMAT: string;
  RT: string;
  RW: string;
  DESA_KELURAHAN: string;
  KECAMATAN: string;
  KABUPATEN_KOTA: string;
  PROVINSI: string;
  HP_WHATSAPP: string;
  STATUS_RUMAH: string;
  KETERANGAN_TINGGAL: string;
  KETERANGAN: string;
  BPJS: string;
  BANTUAN_SOSIAL: string;
  KENDARAAN: string;
  STATUS_WARGA: string;
}

export function cleanIdNumber(val: any): string {
  if (val === null || val === undefined) return '';
  let str = String(val).trim();
  if (!str) return '';

  // Handle scientific notation e.g. 3.20101010101001e+15
  if (/^[\d.]+[eE][+-]?\d+$/.test(str)) {
    try {
      const num = Number(str);
      if (!isNaN(num)) {
        str = BigInt(Math.round(num)).toString();
      }
    } catch {
      // fallback
    }
  }

  // Remove trailing .0 or .00 if exported with decimals
  str = str.replace(/\.0+$/, '').trim();
  // Remove non-digit characters if it looks like NIK / KK number
  if (/^\d[\d\s.-]+\d$/.test(str)) {
    str = str.replace(/[^\d]/g, '');
  }
  return str;
}

function isValidCalendarDate(year: number, month: number, day: number): boolean {
  if (
    !Number.isInteger(year) ||
    !Number.isInteger(month) ||
    !Number.isInteger(day) ||
    year < 1900 ||
    year > 2100 ||
    month < 1 ||
    month > 12 ||
    day < 1 ||
    day > 31
  ) {
    return false;
  }
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

function formatValidYMD(year: number, month: number, day: number): string {
  if (!isValidCalendarDate(year, month, day)) return '';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

export function normalizeDate(raw: any): string {
  if (!raw) return '';

  // If raw is already a Date object
  if (raw instanceof Date && !isNaN(raw.getTime())) {
    return formatValidYMD(raw.getFullYear(), raw.getMonth() + 1, raw.getDate());
  }

  const str = String(raw).trim();
  if (!str || str === '-' || str === 'null' || str === 'undefined') return '';

  // If it's an ISO timestamp e.g. 1964-06-06T07:00:00.000Z
  if (str.includes('T')) {
    const isoDate = str.split('T')[0];
    const m = isoDate.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    if (m) {
      return formatValidYMD(Number(m[1]), Number(m[2]), Number(m[3]));
    }
    return '';
  }

  // Check Excel numeric serial (e.g. 21955, 35477, 43867)
  if (/^\d{4,5}$/.test(str)) {
    const serial = parseInt(str, 10);
    // Excel base date offset - read in UTC so local timezone never shifts day
    const date = new Date((serial - 25569) * 86400 * 1000);
    if (!isNaN(date.getTime())) {
      return formatValidYMD(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate());
    }
    return '';
  }

  // Check DD|MM|YYYY
  if (str.includes('|')) {
    const parts = str.split('|').map(s => s.trim());
    if (parts.length === 3 && /^\d{1,2}$/.test(parts[0]) && /^\d{1,2}$/.test(parts[1]) && /^\d{4}$/.test(parts[2])) {
      return formatValidYMD(Number(parts[2]), Number(parts[1]), Number(parts[0]));
    }
    return '';
  }

  // Check DD-MM-YYYY or YYYY-MM-DD
  if (str.includes('-')) {
    const parts = str.split('-').map(s => s.trim());
    if (parts.length === 3) {
      const [p1, p2, p3] = parts;
      if (/^\d{4}$/.test(p1) && /^\d{1,2}$/.test(p2) && /^\d{1,2}$/.test(p3)) {
        return formatValidYMD(Number(p1), Number(p2), Number(p3));
      }
      if (/^\d{1,2}$/.test(p1) && /^\d{1,2}$/.test(p2) && /^\d{4}$/.test(p3)) {
        return formatValidYMD(Number(p3), Number(p2), Number(p1));
      }
    }
    return '';
  }

  // Check DD/MM/YYYY or MM/DD/YYYY or YYYY/MM/DD
  if (str.includes('/')) {
    const parts = str.split('/').map(s => s.trim());
    if (parts.length === 3) {
      const [p1, p2, p3] = parts;
      if (/^\d{1,2}$/.test(p1) && /^\d{1,2}$/.test(p2) && /^\d{4}$/.test(p3)) {
        const n1 = parseInt(p1, 10);
        const n2 = parseInt(p2, 10);
        if (n1 > 12) {
          return formatValidYMD(Number(p3), n2, n1);
        } else if (n2 > 12) {
          return formatValidYMD(Number(p3), n1, n2);
        }
        return formatValidYMD(Number(p3), n2, n1);
      }
      if (/^\d{4}$/.test(p1) && /^\d{1,2}$/.test(p2) && /^\d{1,2}$/.test(p3)) {
        return formatValidYMD(Number(p1), Number(p2), Number(p3));
      }
    }
    return '';
  }

  return '';
}

export function parseWargaRows(rows: any[][]): Partial<WargaSeed>[] {
  if (!rows || rows.length === 0) return [];

  // Helper to normalize header string for comparison (strip symbols, spaces, lowercase to upper)
  const cleanHeader = (s: any) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '');

  // 1. Find the header row
  let headerIndex = -1;
  for (let i = 0; i < Math.min(rows.length, 15); i++) {
    const row = rows[i];
    if (Array.isArray(row)) {
      const rowCombined = row.map(c => cleanHeader(c)).join(' ');
      // Detect header row if it contains NIK or KTP or (KK and NAMA)
      if ((rowCombined.includes('NIK') || rowCombined.includes('KTP')) && (rowCombined.includes('KK') || rowCombined.includes('NAMA'))) {
        headerIndex = i;
        break;
      }
    }
  }

  // Fallback: If no explicit match, check row 0
  if (headerIndex === -1 && rows.length > 0) {
    const row0 = rows[0];
    if (Array.isArray(row0) && row0.some(c => typeof c === 'string' && (c.includes('NIK') || c.includes('NAMA') || c.includes('KK')))) {
      headerIndex = 0;
    }
  }

  if (headerIndex === -1) {
    throw new Error('Format kolom tidak dikenali. Pastikan file Excel Anda memiliki baris header dengan kolom NIK/KTP dan NAMA LENGKAP.');
  }

  const rawHeaders = rows[headerIndex].map(h => cleanHeader(h));
  const headerMap: Record<string, number> = {};

  rawHeaders.forEach((h, idx) => {
    if (!h) return;
    if (h.includes('NOMORKK') || h === 'NOKK' || h === 'KK' || h.includes('KARTUKELUARGA')) headerMap['NOMOR_KK'] = idx;
    else if (h === 'NIK' || h.includes('NOKTP') || h.includes('NOMORKTP') || h === 'KTP') headerMap['NIK'] = idx;
    else if (h === 'NAMALENGKAP' || (!headerMap['NAMA_LENGKAP'] && h.includes('NAMA') && !h.includes('AYAH') && !h.includes('IBU'))) headerMap['NAMA_LENGKAP'] = idx;
    else if (h === 'TTL' || h.includes('TEMPATTANGGALLAHIR') || h.includes('TEMPATTGL')) headerMap['TTL'] = idx;
    else if (h.includes('TEMPATLAHIR') || h === 'TEMPAT' || h.includes('TMPLAHIR')) headerMap['TEMPAT_LAHIR'] = idx;
    else if (h.includes('TANGGALLAHIR') || h.includes('TGLLAHIR') || h === 'TGL' || h === 'LAHIR') headerMap['TANGGAL_LAHIR'] = idx;
    else if (h.includes('JENISKELAMIN') || h === 'JK' || h.includes('GENDER') || h.includes('KELAMIN')) headerMap['JENIS_KELAMIN'] = idx;
    else if (h.includes('AGAMA')) headerMap['AGAMA'] = idx;
    else if (h.includes('PENDIDIKAN')) headerMap['PENDIDIKAN'] = idx;
    else if (h.includes('PEKERJAAN')) headerMap['PEKERJAAN'] = idx;
    else if (h.includes('DARAH') || h.includes('GOLDARAH') || h.includes('GOLONGANDARAH')) headerMap['GOLONGAN_DARAH'] = idx;
    else if (h.includes('KAWIN') || h.includes('NIKAH') || h.includes('STATUSPERKAWINAN')) headerMap['STATUS_PERKAWINAN'] = idx;
    else if (h.includes('HUBUNGAN') || h === 'SHDK' || h.includes('HUBUNGANKELUARGA')) headerMap['HUBUNGAN_KELUARGA'] = idx;
    else if (h.includes('WARGANEGARA') || h.includes('KEWARGANEGARAAN')) headerMap['KEWARGANEGARAAN'] = idx;
    else if (h.includes('PASPOR')) headerMap['NOMOR_PASPOR'] = idx;
    else if (h.includes('KITAS') || h.includes('KITAP')) headerMap['NOMOR_KITAS_KITAP'] = idx;
    else if (h.includes('AYAH')) headerMap['NAMA_AYAH'] = idx;
    else if (h.includes('IBU')) headerMap['NAMA_IBU'] = idx;
    else if (h.includes('ALAMAT')) headerMap['ALAMAT'] = idx;
    else if (h === 'RT') headerMap['RT'] = idx;
    else if (h === 'RW') headerMap['RW'] = idx;
    else if (h.includes('DESA') || h.includes('KELURAHAN')) headerMap['DESA_KELURAHAN'] = idx;
    else if (h.includes('KECAMATAN')) headerMap['KECAMATAN'] = idx;
    else if (h.includes('KABUPATEN') || h.includes('KOTA')) headerMap['KABUPATEN_KOTA'] = idx;
    else if (h.includes('PROVINSI')) headerMap['PROVINSI'] = idx;
    else if (h.includes('HP') || h.includes('WHATSAPP') || h.includes('WA') || h.includes('TELP') || h.includes('TELEPON')) headerMap['HP_WHATSAPP'] = idx;
    else if (h.includes('STATUSRUMAH') || h.includes('RUMAH')) headerMap['STATUS_RUMAH'] = idx;
    else if (h.includes('KETERANGANTINGGAL') || h.includes('TINGGAL') || h.includes('DOMISILI')) headerMap['KETERANGAN_TINGGAL'] = idx;
    else if (h.includes('STATUSWARGA') || (h.includes('STATUS') && !h.includes('RUMAH') && !h.includes('KAWIN') && !h.includes('HUBUNGAN'))) headerMap['STATUS_WARGA'] = idx;
    else if (h.includes('KETERANGAN') || h.includes('KET')) headerMap['KETERANGAN'] = idx;
    else if (h.includes('BPJS')) headerMap['BPJS'] = idx;
    else if (h.includes('BANTUAN') || h.includes('BANSOS')) headerMap['BANTUAN_SOSIAL'] = idx;
    else if (h.includes('KENDARAAN')) headerMap['KENDARAAN'] = idx;
  });

  if (rows.length - headerIndex - 1 > 5000) {
    throw new Error('Ukuran file terlalu besar (maksimal 5.000 baris per impor). Bagi file menjadi beberapa bagian.');
  }

  const parsedList: Partial<WargaSeed>[] = [];
  let skippedCount = 0;
  let totalRows = 0;
  const skipReasons: string[] = [];

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !Array.isArray(row) || row.length === 0) continue;

    const getValue = (key: string): string => {
      const colIdx = headerMap[key];
      if (colIdx !== undefined && colIdx < row.length) {
        return String(row[colIdx] ?? '').trim();
      }
      return '';
    };

    const getRaw = (key: string): any => {
      const colIdx = headerMap[key];
      if (colIdx !== undefined && colIdx < row.length) {
        return row[colIdx];
      }
      return '';
    };

    const rawNama = getValue('NAMA_LENGKAP');
    const rawNikCell = getRaw('NIK');
    const rawNikStr = String(rawNikCell ?? '').trim();
    const isScientificLostNik =
      /^[\d.]+[eE][+-]?\d+$/.test(rawNikStr) &&
      (rawNikStr.replace(/[^\d]/g, '').length < 15 || cleanIdNumber(rawNikCell).endsWith('0000'));
    const rawNik = isScientificLostNik ? '' : cleanIdNumber(rawNikCell);

    const rawKkCell = getRaw('NOMOR_KK');
    const rawKkStr = String(rawKkCell ?? '').trim();
    const isScientificLostKk =
      /^[\d.]+[eE][+-]?\d+$/.test(rawKkStr) &&
      (rawKkStr.replace(/[^\d]/g, '').length < 15 || cleanIdNumber(rawKkCell).endsWith('0000'));
    const rawKk = isScientificLostKk ? '' : cleanIdNumber(rawKkCell);

    // Skip truly blank separator rows
    const hasAnyCell = row.some(cell => String(cell ?? '').trim() !== '');
    if (!hasAnyCell) continue;

    totalRows++;
    if (isScientificLostNik) {
      skippedCount++;
      if (skipReasons.length < 10) {
        skipReasons.push(`Baris ${r + 1}: NIK terpotong format scientific notation Excel (${rawNikStr}). Ubah format kolom NIK ke Text.`);
      }
      continue;
    }
    if (!rawNama || !/^\d{16}$/.test(rawNik)) {
      skippedCount++;
      if (skipReasons.length < 10) {
        skipReasons.push(`Baris ${r + 1}: Nama atau NIK 16 digit tidak valid.`);
      }
      continue;
    }

    const rawStatusWarga = getValue('STATUS_WARGA');
    let normalizedStatusWarga = 'Asli';
    if (rawStatusWarga.toLowerCase().includes('pendatang')) {
      normalizedStatusWarga = 'Pendatang';
    } else if (rawStatusWarga.toLowerCase().includes('asli') || rawStatusWarga.toLowerCase().includes('aktif')) {
      normalizedStatusWarga = 'Asli';
    } else if (rawStatusWarga) {
      normalizedStatusWarga = rawStatusWarga;
    }

    let rawKeterangan = getValue('KETERANGAN');
    let rawKeteranganTinggal = getValue('KETERANGAN_TINGGAL');
    
    // If older format had 'Mukim'/'Tidak Mukim' in KETERANGAN:
    if ((rawKeterangan === 'Mukim' || rawKeterangan === 'Tidak Mukim') && !rawKeteranganTinggal) {
      rawKeteranganTinggal = rawKeterangan;
      rawKeterangan = 'Umum';
    }

    // Normalize gender
    let jk = getValue('JENIS_KELAMIN') || 'Laki-laki';
    const jkUpper = jk.toUpperCase();
    if (jkUpper === 'L' || jkUpper.startsWith('LAKI')) {
      jk = 'Laki-laki';
    } else if (jkUpper === 'P' || jkUpper.startsWith('PEREM') || jkUpper === 'W' || jkUpper.startsWith('WANITA')) {
      jk = 'Perempuan';
    }

    // Normalize phone
    const rawHp = getRaw('HP_WHATSAPP');
    const cleanedHp = rawHp ? formatIndonesianPhone(String(rawHp)) : '';

    // Support combined TTL column when explicit TEMPAT_LAHIR / TANGGAL_LAHIR missing
    let tempatLahirVal = getValue('TEMPAT_LAHIR');
    let tanggalLahirVal = normalizeDate(getRaw('TANGGAL_LAHIR'));
    const ttlRaw = getValue('TTL');
    if (ttlRaw && (!tempatLahirVal || !tanggalLahirVal)) {
      const ttlDateMatch = ttlRaw.match(/(\d{4}[\/\-]\d{1,2}[\/\-]\d{1,2}|\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})\s*$/);
      if (ttlDateMatch) {
        if (!tanggalLahirVal) tanggalLahirVal = normalizeDate(ttlDateMatch[1]);
        const placePart = ttlRaw.slice(0, ttlDateMatch.index).replace(/[,\s]+$/, '').trim();
        if (!tempatLahirVal && placePart) tempatLahirVal = placePart;
      } else if (!tempatLahirVal) {
        tempatLahirVal = ttlRaw;
      }
    }

    const wargaItem: Partial<WargaSeed> = {
      ID_WARGA: 'IMP-' + Math.random().toString(36).substr(2, 9),
      NOMOR_KK: rawKk,
      NIK: rawNik,
      NAMA_LENGKAP: rawNama,
      TEMPAT_LAHIR: tempatLahirVal,
      TANGGAL_LAHIR: tanggalLahirVal,
      JENIS_KELAMIN: jk,
      AGAMA: getValue('AGAMA') || 'Islam',
      PENDIDIKAN: getValue('PENDIDIKAN') || 'SMA/Sederajat',
      PEKERJAAN: getValue('PEKERJAAN') || 'Wiraswasta',
      GOLONGAN_DARAH: getValue('GOLONGAN_DARAH') || 'TIDAK TAHU',
      STATUS_PERKAWINAN: getValue('STATUS_PERKAWINAN') || 'Kawin',
      HUBUNGAN_KELUARGA: getValue('HUBUNGAN_KELUARGA') || 'Kepala Keluarga',
      KEWARGANEGARAAN: getValue('KEWARGANEGARAAN') || 'WNI',
      NOMOR_PASPOR: getValue('NOMOR_PASPOR'),
      NOMOR_KITAS_KITAP: getValue('NOMOR_KITAS_KITAP'),
      NAMA_AYAH: getValue('NAMA_AYAH'),
      NAMA_IBU: getValue('NAMA_IBU'),
      ALAMAT: getValue('ALAMAT'),
      RT: cleanIdNumber(getRaw('RT')) || getValue('RT'),
      RW: cleanIdNumber(getRaw('RW')) || getValue('RW'),
      DESA_KELURAHAN: getValue('DESA_KELURAHAN'),
      KECAMATAN: getValue('KECAMATAN'),
      KABUPATEN_KOTA: getValue('KABUPATEN_KOTA'),
      PROVINSI: getValue('PROVINSI'),
      HP_WHATSAPP: cleanedHp,
      STATUS_RUMAH: getValue('STATUS_RUMAH') || 'Milik Sendiri',
      KETERANGAN_TINGGAL: rawKeteranganTinggal || 'Mukim',
      KETERANGAN: rawKeterangan || 'Umum',
      BPJS: cleanIdNumber(getRaw('BPJS')) || getValue('BPJS'),
      BANTUAN_SOSIAL: getValue('BANTUAN_SOSIAL'),
      KENDARAAN: getValue('KENDARAAN'),
      STATUS_WARGA: normalizedStatusWarga,
    };

    parsedList.push(wargaItem);
  }

  lastCsvImportStats = { skippedCount, totalRows, skipReasons };
  return parsedList;
}

export function parseNumeric(raw: any): number {
  if (typeof raw === 'number') return isNaN(raw) ? 0 : raw;
  if (!raw) return 0;
  let str = String(raw).trim();
  str = str.replace(/^(Rp|IDR)\s*/i, '').trim();
  if (str.includes('.') && str.includes(',')) {
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.');
    } else {
      str = str.replace(/,/g, '');
    }
  } else if (str.includes('.') && !str.includes(',')) {
    const parts = str.split('.');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      str = str.replace(/\./g, '');
    }
  } else if (str.includes(',') && !str.includes('.')) {
    const parts = str.split(',');
    if (parts.length > 2 || (parts.length === 2 && parts[1].length === 3)) {
      str = str.replace(/,/g, '');
    } else {
      str = str.replace(',', '.');
    }
  }
  const num = parseFloat(str);
  return isNaN(num) ? 0 : num;
}

export interface TransaksiParsed {
  ID_TRANSAKSI: string;
  TANGGAL: string;
  URAIAN: string;
  JENIS: 'Pemasukan' | 'Pengeluaran';
  PENERIMAAN: number;
  PENGELUARAN: number;
  TIPE_PEMBAYAR: string;
  PEMBAYAR: string;
}

export function parseTransaksiRows(rows: any[][]): TransaksiParsed[] {
  if (!rows || rows.length === 0) return [];

  // Find header row
  let headerIndex = -1;
  for (let i = 0; i < Math.min(rows.length, 10); i++) {
    const row = rows[i];
    if (Array.isArray(row)) {
      const rowStr = row.map(c => String(c || '').trim().toUpperCase()).join(' ');
      if (
        rowStr.includes('TANGGAL') || 
        rowStr.includes('URAIAN') || 
        rowStr.includes('PENERIMAAN') || 
        rowStr.includes('PENGELUARAN') || 
        rowStr.includes('NOMINAL') ||
        rowStr.includes('MASUK') ||
        rowStr.includes('KELUAR')
      ) {
        headerIndex = i;
        break;
      }
    }
  }

  if (headerIndex === -1) {
    throw new Error('Format kolom tidak dikenali. Pastikan terdapat kolom TANGGAL, URAIAN, dan NOMINAL/PENERIMAAN/PENGELUARAN.');
  }

  const rawHeaders = rows[headerIndex].map(h => String(h || '').trim().toUpperCase());
  const headerMap: Record<string, number> = {};

  rawHeaders.forEach((h, idx) => {
    if (!h) return;
    if (h.includes('TANGGAL') || h.includes('TGL') || h === 'DATE') headerMap['TANGGAL'] = idx;
    else if (h.includes('URAIAN') || h.includes('DESKRIPSI') || h === 'KEPERLUAN') headerMap['URAIAN'] = idx;
    else if (h.includes('KETERANGAN')) headerMap['KETERANGAN'] = idx;
    else if (h === 'JENIS' || h === 'TIPE' || h.includes('JENIS_TRANSAKSI')) headerMap['JENIS'] = idx;
    else if (h.includes('PENERIMAAN') || h === 'MASUK' || h.includes('KREDIT') || h.includes('PEMASUKAN')) headerMap['PENERIMAAN'] = idx;
    else if (h.includes('PENGELUARAN') || h === 'KELUAR' || h.includes('DEBIT')) headerMap['PENGELUARAN'] = idx;
    else if (h.includes('NOMINAL') || h.includes('JUMLAH') || h.includes('TOTAL') || h === 'NILAI') headerMap['NOMINAL'] = idx;
    else if (h.includes('PEMBAYAR') || h.includes('ATAS_NAMA') || h.includes('SUMBER') || h === 'DARI') headerMap['PEMBAYAR'] = idx;
  });

  if (headerMap['URAIAN'] === undefined && headerMap['KETERANGAN'] !== undefined) {
    headerMap['URAIAN'] = headerMap['KETERANGAN'];
  }

  if (rows.length - headerIndex - 1 > 5000) {
    throw new Error('Ukuran file terlalu besar (maksimal 5.000 baris transaksi per impor). Bagi file menjadi beberapa bagian.');
  }

  const parsedList: TransaksiParsed[] = [];
  let skippedCount = 0;
  let totalRows = 0;
  const skipReasons: string[] = [];

  for (let r = headerIndex + 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || !Array.isArray(row) || row.length === 0) continue;

    const getValue = (key: string): string => {
      const colIdx = headerMap[key];
      if (colIdx !== undefined && colIdx < row.length) {
        return String(row[colIdx] ?? '').trim();
      }
      return '';
    };

    const getRaw = (key: string): any => {
      const colIdx = headerMap[key];
      if (colIdx !== undefined && colIdx < row.length) {
        return row[colIdx];
      }
      return '';
    };

    const rawTanggal = getRaw('TANGGAL');
    const rawUraian = getValue('URAIAN');
    const rawKeterangan = headerMap['KETERANGAN'] !== undefined && headerMap['KETERANGAN'] !== headerMap['URAIAN'] ? getValue('KETERANGAN') : '';
    const rawJenis = getValue('JENIS').toLowerCase();
    const rawNominal = getRaw('NOMINAL');
    const rawPenerimaan = getRaw('PENERIMAAN');
    const rawPengeluaran = getRaw('PENGELUARAN');
    const rawPembayar = getValue('PEMBAYAR');

    // Skip row if completely empty
    if (!rawTanggal && !rawUraian && !rawNominal && !rawPenerimaan && !rawPengeluaran) {
      continue;
    }

    totalRows++;
    const hasRawTanggal = rawTanggal !== undefined && rawTanggal !== null && String(rawTanggal).trim() !== '';
    const parsedTgl = normalizeDate(rawTanggal);
    if (hasRawTanggal && !parsedTgl) {
      skippedCount++;
      if (skipReasons.length < 10) {
        skipReasons.push(`Baris ${r + 1}: Format tanggal tidak valid (${String(rawTanggal).trim()}).`);
      }
      continue;
    }
    const tgl = parsedTgl || getLocalDateYMD();
    const uraian = rawUraian || rawKeterangan || 'Transaksi Kas';

    let penerimaan = parseNumeric(rawPenerimaan);
    let pengeluaran = parseNumeric(rawPengeluaran);
    let jenis: 'Pemasukan' | 'Pengeluaran' = 'Pemasukan';

    if (penerimaan > 0 && pengeluaran > 0) {
      skippedCount++;
      if (skipReasons.length < 10) {
        skipReasons.push(`Baris ${r + 1}: Kolom Penerimaan dan Pengeluaran tidak boleh terisi bersamaan.`);
      }
      continue;
    }

    if (penerimaan > 0 && pengeluaran === 0) {
      jenis = 'Pemasukan';
    } else if (pengeluaran > 0 && penerimaan === 0) {
      jenis = 'Pengeluaran';
    } else if (rawNominal) {
      const nominal = parseNumeric(rawNominal);
      if (rawJenis.includes('keluar') || rawJenis.includes('pengeluaran') || rawJenis.includes('debit')) {
        jenis = 'Pengeluaran';
        pengeluaran = nominal;
        penerimaan = 0;
      } else {
        jenis = 'Pemasukan';
        penerimaan = nominal;
        pengeluaran = 0;
      }
    } else {
      if (rawJenis.includes('keluar') || rawJenis.includes('pengeluaran')) {
        jenis = 'Pengeluaran';
      } else {
        jenis = 'Pemasukan';
      }
    }

    if (penerimaan < 0 || pengeluaran < 0 || (penerimaan === 0 && pengeluaran === 0)) {
      skippedCount++;
      if (skipReasons.length < 10) {
        skipReasons.push(`Baris ${r + 1}: Nominal transaksi harus lebih dari 0.`);
      }
      continue;
    }

    parsedList.push({
      ID_TRANSAKSI: 'TRX-' + Math.random().toString(36).substr(2, 9),
      TANGGAL: tgl,
      URAIAN: uraian,
      JENIS: jenis,
      PENERIMAAN: penerimaan,
      PENGELUARAN: pengeluaran,
      TIPE_PEMBAYAR: rawPembayar ? 'Manual' : 'Umum',
      PEMBAYAR: rawPembayar || '',
    });
  }

  lastCsvImportStats = { skippedCount, totalRows, skipReasons };
  return parsedList;
}


