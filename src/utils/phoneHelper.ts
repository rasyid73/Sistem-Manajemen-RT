/**
 * Utilitas Validasi & Pemformatan Nomor Telepon Indonesia (Format WhatsApp / Fonnte)
 * 
 * Standar Fonnte API membutuhkan target berupa kode negara tanpa tanda plus:
 * Format valid: 628xxxxxxxxxx (dimulai dengan 628, panjang 10-14 digit)
 */

/**
 * Membersihkan karakter selain angka dan tanda + di awal
 */
export function cleanPhoneDigits(raw: string | number | null | undefined): string {
  if (!raw) return '';
  let str = String(raw).trim();
  // Buang semua karakter selain digit dan +
  str = str.replace(/[^\d+]/g, '');
  return str;
}

/**
 * Memformat nomor HP Indonesia menjadi format standar Fonnte (628xxxxxxxxxx)
 * Contoh konversi:
 * - "08123456789" -> "628123456789"
 * - "+628123456789" -> "628123456789"
 * - "8123456789" -> "628123456789"
 * - "628123456789" -> "628123456789"
 */
export function formatIndonesianPhone(raw: string | number | null | undefined): string {
  if (!raw) return '';
  let cleaned = cleanPhoneDigits(raw);
  if (!cleaned) return '';

  // Hapus tanda + di awal jika ada
  if (cleaned.startsWith('+')) {
    cleaned = cleaned.substring(1);
  }

  // Jika berawalan 08xxx -> ubah jadi 628xxx
  if (cleaned.startsWith('08')) {
    cleaned = '62' + cleaned.substring(1);
  }
  // Jika pengguna langsung mengetik 8xxx (misal: 8123456...) -> ubah jadi 628xxx
  else if (cleaned.startsWith('8') && !cleaned.startsWith('62')) {
    cleaned = '62' + cleaned;
  }
  // Jika berawalan 021 dsb (telepon rumah/kantor dengan 0)
  else if (cleaned.startsWith('0')) {
    cleaned = '62' + cleaned.substring(1);
  }

  return cleaned;
}

/**
 * Mengecek apakah nomor telepon valid sebagai nomor seluler WhatsApp Indonesia
 * Pola: 628[1-9] dilanjutkan 6 s/d 11 digit angka (total 10 s/d 15 digit)
 */
export function isValidIndonesianPhone(raw: string | number | null | undefined): boolean {
  if (!raw) return false;
  const formatted = formatIndonesianPhone(raw);
  // Dimulai dengan 628, digit berikutnya 1-9, total digit 10 hingga 15
  return /^628[1-9][0-9]{6,11}$/.test(formatted);
}

/**
 * Menghasilkan pesan error validasi dalam Bahasa Indonesia jika nomor tidak valid
 * Mengembalikan string kosong "" jika nomor valid
 */
export function validateIndonesianPhone(
  raw: string | number | null | undefined, 
  isRequired = false
): string {
  const cleaned = cleanPhoneDigits(raw);

  if (!cleaned) {
    if (isRequired) {
      return 'Nomor HP / WhatsApp wajib diisi';
    }
    return '';
  }

  // Cek apakah nomor mengandung awalan yang valid
  if (!cleaned.startsWith('08') && !cleaned.startsWith('628') && !cleaned.startsWith('+628') && !cleaned.startsWith('8')) {
    return 'Nomor WhatsApp harus nomor seluler Indonesia (diawali 08 atau 628)';
  }

  const formatted = formatIndonesianPhone(cleaned);

  if (formatted.length < 10) {
    return 'Nomor WhatsApp terlalu pendek (minimal 10 digit, contoh: 08123456789)';
  }

  if (formatted.length > 15) {
    return 'Nomor WhatsApp terlalu panjang (maksimal 15 digit)';
  }

  if (!isValidIndonesianPhone(formatted)) {
    return 'Format nomor WhatsApp tidak valid (contoh valid: 081234567890 / 6281234567890)';
  }

  return '';
}

/**
 * Format tampilan rapi untuk kartu / detail warga (misal: "0812-3456-7890" atau "+62 812-3456-7890")
 */
export function formatPhoneDisplay(raw: string | number | null | undefined): string {
  if (!raw) return '-';
  const formatted = formatIndonesianPhone(raw);
  if (!isValidIndonesianPhone(formatted)) return String(raw);

  // 6281234567890 -> +62 812-3456-7890
  const rest = formatted.substring(2); // '81234567890'
  if (rest.length <= 10) {
    return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
  }
  return `+62 ${rest.slice(0, 3)}-${rest.slice(3, 7)}-${rest.slice(7)}`;
}

/**
 * Deteksi apakah pengguna mengakses dari perangkat Mobile (HP) atau Tablet
 */
export function isMobileOrTablet(): boolean {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return false;
  const ua = navigator.userAgent || '';
  const isTouch = (navigator.maxTouchPoints || 0) > 1;
  const isMobileUA = /Android|webOS|iPhone|iPad|iPod|BlackBerry|IEMobile|Opera Mini|Mobile|Tablet/i.test(ua);
  const isSmallTouchScreen = window.innerWidth <= 1024 && isTouch;
  return isMobileUA || isSmallTouchScreen;
}

/**
 * Label teks target pengiriman WhatsApp sesuai jenis perangkat pengguna
 */
export function getWhatsAppTargetLabel(): string {
  return isMobileOrTablet() ? 'Aplikasi WhatsApp (HP/Tablet)' : 'WhatsApp Web (Komputer/Laptop)';
}

/**
 * Deskripsi bantuan target pengiriman
 */
export function getWhatsAppTargetDescription(): string {
  return isMobileOrTablet()
    ? 'Membuka aplikasi WhatsApp yang terpasang di perangkat Anda.'
    : 'Membuka WhatsApp Web langsung di tab baru peramban komputer/laptop.';
}

/**
 * Membuat tautan WhatsApp Web / API dengan nomor tujuan dan pesan terformat
 * Kompatibel dengan desktop (WhatsApp Web) maupun mobile (WhatsApp App)
 * @param targetMode 'auto' (deteksi perangkat), 'web' (paksa WhatsApp Web), atau 'app' (paksa WhatsApp App mobile)
 */
export function createWhatsAppUrl(
  rawPhone: string | number | null | undefined, 
  text: string,
  targetMode: 'auto' | 'web' | 'app' = 'auto'
): string {
  const formatted = formatIndonesianPhone(rawPhone);
  const encodedText = encodeURIComponent(text);
  
  const isMobile = isMobileOrTablet();
  const shouldUseApp = targetMode === 'app' || (targetMode === 'auto' && isMobile);

  if (shouldUseApp) {
    // Pada HP/Tablet: api.whatsapp.com/send merupakan universal link resmi yang langsung membuka Aplikasi WhatsApp
    if (!formatted) {
      return `https://api.whatsapp.com/send?text=${encodedText}`;
    }
    return `https://api.whatsapp.com/send?phone=${formatted}&text=${encodedText}`;
  } else {
    // Pada Komputer/Laptop: web.whatsapp.com/send membuka langsung WhatsApp Web tanpa layar perantara
    if (!formatted) {
      return `https://web.whatsapp.com/send?text=${encodedText}`;
    }
    return `https://web.whatsapp.com/send?phone=${formatted}&text=${encodedText}`;
  }
}

/**
 * Membuka WhatsApp Web / App di tab baru atau aplikasi native
 * Jika di Komputer/Laptop: Membuka WhatsApp Web
 * Jika di Mobile/Tablet: Membuka Aplikasi WhatsApp
 */
export function openWhatsAppWeb(
  rawPhone: string | number | null | undefined, 
  text: string,
  targetMode: 'auto' | 'web' | 'app' = 'auto'
): void {
  const url = createWhatsAppUrl(rawPhone, text, targetMode);
  if (typeof window !== 'undefined') {
    const win = window.open(url, '_blank', 'noopener,noreferrer');
    // Fallback bila popup diblokir pada browser mobile
    if (!win && isMobileOrTablet()) {
      window.location.href = url;
    }
  }
}

/**
 * Alias identik untuk kejelasan penamaan fungsi
 */
export const openWhatsApp = openWhatsAppWeb;
