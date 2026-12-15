/**
 * Utility validasi format Fonnte API Token menggunakan Regular Expression (Regex).
 * Memberikan feedback instan saat pengguna mengetik atau menempelkan (paste) token.
 */

export interface FonnteTokenValidationResult {
  isValid: boolean;
  status: 'empty' | 'valid' | 'warning' | 'error';
  message: string;
  charCount: number;
  hasWhitespace: boolean;
  isUrl: boolean;
  isPhoneNumber: boolean;
  sanitized: string;
}

// Regex format token Fonnte:
// - Tanpa spasi (\s)
// - Terdiri dari huruf besar/kecil, angka, dan karakter simbol umum token API (_ - @ # ! + = . $ %)
// - Panjang token Fonnte resmi umumnya antara 12 hingga 60 karakter
const FONNTE_TOKEN_REGEX = /^[a-zA-Z0-9_\-!@#$%^&*+=.]{12,60}$/;
const URL_REGEX = /^https?:\/\//i;
const PHONE_REGEX = /^(\+?62|08)[0-9]{8,13}$/;

/**
 * Membersihkan token dari spasi luar, spasi dalam, atau tanda petik yang tak sengaja tersalin.
 */
export function sanitizeFonnteToken(rawToken: string): string {
  if (!rawToken) return '';
  return rawToken
    .replace(/^["']|["']$/g, '') // Hapus tanda petik di awal/akhir
    .replace(/\s+/g, '') // Hapus seluruh spasi dan newline
    .trim();
}

/**
 * Memvalidasi token Fonnte secara instan dengan regex dan memberikan feedback komprehensif.
 */
export function validateFonnteToken(rawToken: string): FonnteTokenValidationResult {
  const token = (rawToken || '').trim();
  const sanitized = sanitizeFonnteToken(rawToken);

  if (!token) {
    return {
      isValid: false,
      status: 'empty',
      message: 'Token Fonnte belum diisi. Salin token dari dashboard Fonnte (menu Device).',
      charCount: 0,
      hasWhitespace: false,
      isUrl: false,
      isPhoneNumber: false,
      sanitized: ''
    };
  }

  // 1. Cek apakah pengguna salah menempelkan URL web
  if (URL_REGEX.test(token) || token.includes('fonnte.com')) {
    return {
      isValid: false,
      status: 'error',
      message: 'Input berupa tautan/URL web, bukan token API. Salin token dari kolom Token di dashboard Fonnte.',
      charCount: token.length,
      hasWhitespace: /\s/.test(token),
      isUrl: true,
      isPhoneNumber: false,
      sanitized
    };
  }

  // 2. Cek apakah pengguna salah menempelkan nomor HP
  if (PHONE_REGEX.test(token.replace(/\D/g, '')) && token.length <= 15 && /^\+?62|08/.test(token)) {
    return {
      isValid: false,
      status: 'error',
      message: 'Input terdeteksi sebagai nomor HP, bukan token API Fonnte. Masukkan nomor HP di kolom No. HP Official di atas.',
      charCount: token.length,
      hasWhitespace: /\s/.test(token),
      isUrl: false,
      isPhoneNumber: true,
      sanitized
    };
  }

  // 3. Cek apakah token mengandung spasi atau jeda baris
  if (/\s/.test(rawToken)) {
    return {
      isValid: false,
      status: 'warning',
      message: 'Token mengandung spasi atau jeda baris. Gunakan tombol "Bersihkan Spasi" agar valid.',
      charCount: token.length,
      hasWhitespace: true,
      isUrl: false,
      isPhoneNumber: false,
      sanitized
    };
  }

  // 4. Cek panjang token minimal
  if (token.length < 10) {
    return {
      isValid: false,
      status: 'warning',
      message: `Token terlalu pendek (${token.length} karakter). Token resmi Fonnte umumnya minimal 12-40 karakter.`,
      charCount: token.length,
      hasWhitespace: false,
      isUrl: false,
      isPhoneNumber: false,
      sanitized
    };
  }

  // 5. Cek panjang token maksimal
  if (token.length > 70) {
    return {
      isValid: false,
      status: 'error',
      message: `Token terlalu panjang (${token.length} karakter). Pastikan hanya menyalin token API.`,
      charCount: token.length,
      hasWhitespace: false,
      isUrl: false,
      isPhoneNumber: false,
      sanitized
    };
  }

  // 6. Cek karakter yang tidak valid (misal tanda kutip atau emoji)
  if (!FONNTE_TOKEN_REGEX.test(token)) {
    return {
      isValid: false,
      status: 'error',
      message: 'Token mengandung karakter tidak valid. Token Fonnte hanya berisi kombinasi huruf, angka, dan simbol aman.',
      charCount: token.length,
      hasWhitespace: false,
      isUrl: false,
      isPhoneNumber: false,
      sanitized
    };
  }

  // 7. Format Valid sesuai regex Fonnte
  return {
    isValid: true,
    status: 'valid',
    message: `Format token valid (${token.length} karakter, standar alfanumerik Fonnte). Siap diuji!`,
    charCount: token.length,
    hasWhitespace: false,
    isUrl: false,
    isPhoneNumber: false,
    sanitized
  };
}
