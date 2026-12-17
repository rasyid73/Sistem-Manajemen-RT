import { Setting } from '../types';

export interface WhatsAppGreetingConfig {
  WA_AUTO_GREETING_ENABLED: boolean;
  WA_GREETING_PAGI: string;
  WA_GREETING_SIANG: string;
  WA_GREETING_SORE: string;
  WA_GREETING_MALAM: string;
  WA_GREETING_TEMPLATE: string;
}

export const DEFAULT_WA_GREETING_CONFIG: WhatsAppGreetingConfig = {
  WA_AUTO_GREETING_ENABLED: true,
  WA_GREETING_PAGI: 'Selamat Pagi',
  WA_GREETING_SIANG: 'Selamat Siang',
  WA_GREETING_SORE: 'Selamat Sore',
  WA_GREETING_MALAM: 'Selamat Malam',
  WA_GREETING_TEMPLATE: '{sapaan_waktu} Bapak/Ibu *{nama}*,',
};

export function getJakartaHour(date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Jakarta',
      hour: 'numeric',
      hour12: false,
    }).formatToParts(date);
    const hourStr = parts.find((p) => p.type === 'hour')?.value || '8';
    const hour = Number(hourStr);
    return Number.isFinite(hour) ? hour % 24 : 8;
  } catch {
    return date.getHours();
  }
}

export function getTimePeriodLabel(hour: number): 'pagi' | 'siang' | 'sore' | 'malam' {
  if (hour >= 4 && hour < 11) return 'pagi';
  if (hour >= 11 && hour < 15) return 'siang';
  if (hour >= 15 && hour < 18) return 'sore';
  return 'malam';
}

export function getTimeBasedGreeting(
  settings?: Partial<Setting> | null,
  date: Date = new Date()
): string {
  const hour = getJakartaHour(date);
  const period = getTimePeriodLabel(hour);
  if (period === 'pagi') {
    return String(settings?.WA_GREETING_PAGI || DEFAULT_WA_GREETING_CONFIG.WA_GREETING_PAGI).trim() || 'Selamat Pagi';
  }
  if (period === 'siang') {
    return String(settings?.WA_GREETING_SIANG || DEFAULT_WA_GREETING_CONFIG.WA_GREETING_SIANG).trim() || 'Selamat Siang';
  }
  if (period === 'sore') {
    return String(settings?.WA_GREETING_SORE || DEFAULT_WA_GREETING_CONFIG.WA_GREETING_SORE).trim() || 'Selamat Sore';
  }
  return String(settings?.WA_GREETING_MALAM || DEFAULT_WA_GREETING_CONFIG.WA_GREETING_MALAM).trim() || 'Selamat Malam';
}

export function renderWhatsAppPersonalGreeting(
  settings?: Partial<Setting> | null,
  recipientName: string = 'Warga RT',
  date: Date = new Date()
): string {
  const enabled = settings?.WA_AUTO_GREETING_ENABLED !== false;
  const cleanName = String(recipientName || 'Warga RT').trim() || 'Warga RT';
  if (!enabled) {
    return `Halo Bapak/Ibu *${cleanName}*,`;
  }
  const timeGreeting = getTimeBasedGreeting(settings, date);
  const tpl =
    String(settings?.WA_GREETING_TEMPLATE || DEFAULT_WA_GREETING_CONFIG.WA_GREETING_TEMPLATE).trim() ||
    DEFAULT_WA_GREETING_CONFIG.WA_GREETING_TEMPLATE;
  return tpl
    .replace(/\{sapaan_waktu\}|\{sapaan\}/gi, () => timeGreeting)
    .replace(/\{nama_warga\}|\{nama\}/gi, () => cleanName);
}
