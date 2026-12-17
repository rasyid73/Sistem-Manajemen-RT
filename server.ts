import express from "express";
import path from "path";
import fs from "fs";
import crypto from "crypto";
import zlib from "zlib";
import { createServer as createViteServer } from "vite";
import axios from "axios";
import * as dotenv from "dotenv";
import { GoogleGenAI, Type } from "@google/genai";

dotenv.config();

const GAS_URL =
  process.env.VITE_GAS_URL ||
  "https://script.google.com/macros/s/AKfycbySwxa5UcrKrWEsQtGwGumUhYOlQSl9H0olb2XmsDbo9n6js-pw3cH6_1Y-Sc7UIvD2/exec";

const SESSION_COOKIE_NAME = "rt_session";
const SESSION_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours
const SESSION_SECRET =
  process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");
if (!process.env.SESSION_SECRET) {
  console.warn(
    "[AUTH] SESSION_SECRET belum disetel di environment; token sesi akan direset bila server dimulai ulang."
  );
}

const OFFICER_ROLES = new Set(["admin", "ketua", "sekretaris", "bendahara"]);
const WARGA_EDITOR_ROLES = new Set(["admin", "ketua", "sekretaris"]);
const KEUANGAN_EDITOR_ROLES = new Set(["admin", "ketua", "bendahara"]);
const SETTINGS_EDITOR_ROLES = new Set(["admin", "ketua", "sekretaris"]);
const SURAT_MANAGER_ROLES = new Set(["admin", "ketua", "sekretaris"]);

function formatIndonesianPhone(phone: string): string {
  if (!phone) return "";
  let cleaned = String(phone).replace(/[^\d+]/g, "");
  if (cleaned.startsWith("+")) cleaned = cleaned.substring(1);
  if (cleaned.startsWith("08")) cleaned = "62" + cleaned.substring(1);
  else if (cleaned.startsWith("8")) cleaned = "62" + cleaned;
  return cleaned;
}

function isValidPhoneDigits(cleanPhone: string): boolean {
  return /^628[1-9][0-9]{6,11}$/.test(cleanPhone);
}

function hashPassword(password: string): string {
  const salt = crypto.randomBytes(16).toString("hex");
  const derived = crypto.scryptSync(password, salt, 64).toString("hex");
  return `scrypt:${salt}:${derived}`;
}

function verifyPassword(password: string, storedHash?: string): boolean {
  if (!password || !storedHash || !storedHash.startsWith("scrypt:")) {
    return false;
  }
  const parts = storedHash.split(":");
  if (parts.length !== 3) return false;
  const [, salt, originalHex] = parts;
  if (!salt || !originalHex) return false;
  try {
    const derived = crypto.scryptSync(password, salt, 64);
    const original = Buffer.from(originalHex, "hex");
    if (derived.length !== original.length) return false;
    return crypto.timingSafeEqual(derived, original);
  } catch {
    return false;
  }
}

function signToken(payload: Record<string, any>): string {
  const fullPayload = {
    ...payload,
    iat: Date.now(),
    exp: Date.now() + SESSION_TTL_MS,
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString("base64url");
  const sig = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(encoded)
    .digest("base64url");
  return `${encoded}.${sig}`;
}

function verifyToken(token?: string): Record<string, any> | null {
  if (!token || typeof token !== "string") return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  if (!encoded || !sig) return null;
  try {
    const expected = crypto
      .createHmac("sha256", SESSION_SECRET)
      .update(encoded)
      .digest();
    const provided = Buffer.from(sig, "base64url");
    if (expected.length !== provided.length) return null;
    if (!crypto.timingSafeEqual(expected, provided)) return null;
    const payload = JSON.parse(Buffer.from(encoded, "base64url").toString("utf-8"));
    if (!payload || typeof payload.exp !== "number" || payload.exp < Date.now()) {
      return null;
    }
    return payload;
  } catch {
    return null;
  }
}

function parseCookies(cookieHeader?: string): Record<string, string> {
  const cookies: Record<string, string> = {};
  if (!cookieHeader) return cookies;
  for (const part of cookieHeader.split(";")) {
    const idx = part.indexOf("=");
    if (idx > 0) {
      const key = part.slice(0, idx).trim();
      const val = part.slice(idx + 1).trim();
      try {
        cookies[key] = decodeURIComponent(val);
      } catch {
        cookies[key] = val;
      }
    }
  }
  return cookies;
}

function sanitizeUser(u: any) {
  if (!u || typeof u !== "object") return null;
  return {
    ID_USER: String(u.ID_USER || ""),
    NAMA: String(u.NAMA || ""),
    USERNAME: String(u.USERNAME || ""),
    ROLE: String(u.ROLE || "warga").toLowerCase(),
    STATUS: String(u.STATUS || "Aktif"),
    WARGA_ID: u.WARGA_ID ? String(u.WARGA_ID) : undefined,
  };
}

function maskToken(token?: string): string {
  const clean = String(token || "").trim();
  if (!clean) return "";
  if (clean.length <= 4) return "••••";
  return "••••" + clean.slice(-4);
}

const JAKARTA_TZ = "Asia/Jakarta";

function getLocalDateYMD(input?: Date | string | number): string {
  const dateObj = input instanceof Date ? input : input ? new Date(input) : new Date();
  if (isNaN(dateObj.getTime())) {
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: JAKARTA_TZ,
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
  }
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: JAKARTA_TZ,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(dateObj);
}

function atomicWriteFileSync(filePath: string, content: string): void {
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, content, "utf-8");
  fs.renameSync(tmpPath, filePath);
}

function createRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, number[]>();
  return (key: string): { allowed: boolean; retryAfterSec: number } => {
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (recent.length >= maxRequests) {
      const oldest = recent[0] || now;
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      buckets.set(key, recent);
      return { allowed: false, retryAfterSec };
    }
    recent.push(now);
    buckets.set(key, recent);
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        const filtered = v.filter((ts) => ts > cutoff);
        if (filtered.length === 0) buckets.delete(k);
        else buckets.set(k, filtered);
      }
    }
    return { allowed: true, retryAfterSec: 0 };
  };
}

function validateBase64Attachment(
  raw: any,
  allowedMimes: string[],
  maxBytes = 8 * 1024 * 1024
): { ok: true; value: string } | { ok: false; message: string } {
  if (raw === undefined || raw === null) return { ok: true, value: "" };
  const str = String(raw).trim();
  if (!str) return { ok: true, value: "" };
  const match = str.match(/^data:([a-zA-Z0-9.+/-]+);base64,([A-Za-z0-9+/=\s]+)$/);
  if (!match) {
    return {
      ok: false,
      message: "Format lampiran tidak valid (wajib file gambar/PDF yang diunggah dari formulir).",
    };
  }
  const mime = match[1].toLowerCase();
  if (!allowedMimes.includes(mime)) {
    return {
      ok: false,
      message: `Tipe file "${mime}" tidak diizinkan.`,
    };
  }
  const b64Clean = match[2].replace(/\s+/g, "");
  const approxBytes = Math.floor((b64Clean.length * 3) / 4);
  if (approxBytes > maxBytes) {
    return {
      ok: false,
      message: `Ukuran file lampiran melebihi batas maksimal ${Math.round(maxBytes / (1024 * 1024))} MB.`,
    };
  }
  return { ok: true, value: `data:${mime};base64,${b64Clean}` };
}

function formatRupiahServer(amount: number): string {
  return "Rp " + Math.round(Number(amount || 0)).toLocaleString("id-ID");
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

function normalizeDateString(raw: any): string {
  if (!raw) return "";
  const str = String(raw).trim();
  if (!str) return "";
  const isoMatch = str.match(/^(\d{4})-(\d{2})-(\d{2})(?:T.*)?$/);
  if (isoMatch) {
    const y = Number(isoMatch[1]);
    const m = Number(isoMatch[2]);
    const d = Number(isoMatch[3]);
    return isValidCalendarDate(y, m, d)
      ? `${isoMatch[1]}-${isoMatch[2]}-${isoMatch[3]}`
      : "";
  }
  const dmyMatch = str.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    const d = Number(dmyMatch[1]);
    const m = Number(dmyMatch[2]);
    const y = Number(dmyMatch[3]);
    if (!isValidCalendarDate(y, m, d)) return "";
    return `${String(y)}-${String(m).padStart(2, "0")}-${String(d).padStart(2, "0")}`;
  }
  return "";
}

function calculateAgeFromDate(rawDate: any): number | null {
  const iso = normalizeDateString(rawDate);
  if (!iso) return null;
  const birth = new Date(iso + "T00:00:00");
  if (isNaN(birth.getTime())) return null;
  const today = new Date(getLocalDateYMD() + "T00:00:00");
  let age = today.getFullYear() - birth.getFullYear();
  const m = today.getMonth() - birth.getMonth();
  if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
    age--;
  }
  return age >= 0 && age <= 130 ? age : null;
}

function replaceMessageVariables(
  template: string,
  vars: Record<string, string>
): string {
  let out = String(template || "");
  for (const [key, val] of Object.entries(vars)) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const safeVal = String(val ?? "");
    out = out.replace(new RegExp(`\\{${escaped}\\}`, "gi"), () => safeVal);
  }
  return out;
}

function getJakartaHourServer(date: Date = new Date()): number {
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: JAKARTA_TZ,
      hour: "numeric",
      hour12: false,
    }).formatToParts(date);
    const hourStr = parts.find((p) => p.type === "hour")?.value || "8";
    const hour = Number(hourStr);
    return Number.isFinite(hour) ? hour % 24 : 8;
  } catch {
    return date.getHours();
  }
}

function getTimePeriodLabelServer(hour: number): "pagi" | "siang" | "sore" | "malam" {
  if (hour >= 4 && hour < 11) return "pagi";
  if (hour >= 11 && hour < 15) return "siang";
  if (hour >= 15 && hour < 18) return "sore";
  return "malam";
}

function getTimeBasedGreetingServer(settings: any, date: Date = new Date()): string {
  const period = getTimePeriodLabelServer(getJakartaHourServer(date));
  if (period === "pagi") {
    return String(settings?.WA_GREETING_PAGI || "Selamat Pagi").trim() || "Selamat Pagi";
  }
  if (period === "siang") {
    return String(settings?.WA_GREETING_SIANG || "Selamat Siang").trim() || "Selamat Siang";
  }
  if (period === "sore") {
    return String(settings?.WA_GREETING_SORE || "Selamat Sore").trim() || "Selamat Sore";
  }
  return String(settings?.WA_GREETING_MALAM || "Selamat Malam").trim() || "Selamat Malam";
}

function renderWhatsAppPersonalGreetingServer(
  settings: any,
  recipientName: string = "Warga RT",
  date: Date = new Date()
): string {
  const cleanName = String(recipientName || "Warga RT").trim() || "Warga RT";
  if (settings?.WA_AUTO_GREETING_ENABLED === false) {
    return `Halo Bapak/Ibu *${cleanName}*,`;
  }
  const timeGreeting = getTimeBasedGreetingServer(settings, date);
  const tpl =
    String(settings?.WA_GREETING_TEMPLATE || "{sapaan_waktu} Bapak/Ibu *{nama}*,").trim() ||
    "{sapaan_waktu} Bapak/Ibu *{nama}*,";
  return tpl
    .replace(/\{sapaan_waktu\}|\{sapaan\}/gi, () => timeGreeting)
    .replace(/\{nama_warga\}|\{nama\}/gi, () => cleanName);
}

async function startServer() {
  const app = express();
  const PORT = 3000;

  app.set("trust proxy", 1);
  app.use((req, res, next) => {
    const acceptEncoding = String(req.headers["accept-encoding"] || "");
    const acceptHeader = String(req.headers["accept"] || "");
    if (!/\bgzip\b/i.test(acceptEncoding) || acceptHeader.includes("text/event-stream")) {
      return next();
    }

    const origWrite = res.write.bind(res);
    const origEnd = res.end.bind(res);
    const chunks: Buffer[] = [];
    let bypassed = false;
    let ended = false;

    const isCompressible = () => {
      if (res.getHeader("content-encoding")) return false;
      const contentType = String(res.getHeader("content-type") || "");
      return /json|text\/|javascript|ecmascript|xml|svg/i.test(contentType);
    };

    res.write = function (chunk: any, encoding?: any, cb?: any): any {
      if (bypassed || res.headersSent) {
        bypassed = true;
        return origWrite(chunk, encoding, cb);
      }
      if (chunk !== undefined && chunk !== null) {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8")
        );
      }
      if (typeof encoding === "function") encoding();
      else if (typeof cb === "function") cb();
      return true;
    };

    res.end = function (chunk?: any, encoding?: any, cb?: any): any {
      if (ended) return res;
      ended = true;
      if (bypassed || res.headersSent) {
        bypassed = true;
        return origEnd(chunk, encoding, cb);
      }
      if (chunk !== undefined && chunk !== null && typeof chunk !== "function") {
        chunks.push(
          Buffer.isBuffer(chunk)
            ? chunk
            : Buffer.from(chunk, typeof encoding === "string" ? (encoding as BufferEncoding) : "utf8")
        );
      }
      const raw = Buffer.concat(chunks);
      const doneCb = typeof chunk === "function" ? chunk : typeof encoding === "function" ? encoding : cb;
      if (raw.length < 1024 || !isCompressible()) {
        if (raw.length > 0) origWrite(raw);
        return origEnd(doneCb);
      }

      zlib.gzip(raw, { level: zlib.constants.Z_BEST_SPEED }, (err, compressed) => {
        if (err || !compressed || res.headersSent) {
          if (raw.length > 0) origWrite(raw);
          return origEnd(doneCb);
        }
        res.removeHeader("content-length");
        res.setHeader("Content-Encoding", "gzip");
        res.setHeader("Vary", "Accept-Encoding");
        origWrite(compressed);
        origEnd(doneCb);
      });
      return res;
    };

    next();
  });
  app.use(express.json({ limit: "25mb" }));
  app.use(express.urlencoded({ limit: "25mb", extended: true }));

  const setSessionCookie = (req: express.Request, res: express.Response, token: string) => {
    const isHttps =
      req.secure ||
      String(req.headers["x-forwarded-proto"] || "").toLowerCase().includes("https");
    const parts = [
      `${SESSION_COOKIE_NAME}=${encodeURIComponent(token)}`,
      "Path=/",
      "HttpOnly",
      `Max-Age=${Math.floor(SESSION_TTL_MS / 1000)}`,
    ];
    if (isHttps) {
      parts.push("SameSite=None", "Secure", "Partitioned");
    } else {
      parts.push("SameSite=Lax");
    }
    res.setHeader("Set-Cookie", parts.join("; "));
  };

  const clearSessionCookie = (req: express.Request, res: express.Response) => {
    const isHttps =
      req.secure ||
      String(req.headers["x-forwarded-proto"] || "").toLowerCase().includes("https");
    const parts = [
      `${SESSION_COOKIE_NAME}=`,
      "Path=/",
      "HttpOnly",
      "Max-Age=0",
    ];
    if (isHttps) {
      parts.push("SameSite=None", "Secure", "Partitioned");
    } else {
      parts.push("SameSite=Lax");
    }
    res.setHeader("Set-Cookie", parts.join("; "));
  };

  // --- PERSISTENCE STORES ---
  const STATE_FILE = path.join(process.cwd(), "warga_state.json");
  let isWargaReset = false;
  let localWargaList: any[] = [];

  const deduplicateWarga = (list: any[]): any[] => {
    const seenNiks = new Set<string>();
    const seenIds = new Set<string>();
    const result: any[] = [];

    for (let i = 0; i < list.length; i++) {
      const raw = list[i];
      if (!raw || typeof raw !== "object") continue;

      const item = { ...raw };
      const nik = String(item.NIK || "").trim();
      let id = String(item.ID_WARGA || "").trim();

      if (nik && seenNiks.has(nik)) continue;

      if (!id) {
        id = nik ? `WARGA-${nik}` : `W-${Date.now()}-${i}`;
        item.ID_WARGA = id;
      }

      if (seenIds.has(id)) {
        id = nik ? `WARGA-${nik}` : `${id}-${i}`;
        item.ID_WARGA = id;
      }

      if (nik) seenNiks.add(nik);
      seenIds.add(id);
      result.push(item);
    }
    return result;
  };

  let wargaCache: { data: any[]; timestamp: number } | null = null;
  const WARGA_CACHE_TTL = 30000;
  const invalidateWargaCache = () => {
    wargaCache = null;
  };
  let deletedWargaKeys = new Set<string>();

  try {
    if (fs.existsSync(STATE_FILE)) {
      const saved = JSON.parse(fs.readFileSync(STATE_FILE, "utf-8"));
      isWargaReset = !!saved.isWargaReset;
      localWargaList = Array.isArray(saved.localWargaList)
        ? deduplicateWarga(saved.localWargaList)
        : [];
      if (Array.isArray(saved.deletedWargaKeys)) {
        deletedWargaKeys = new Set(saved.deletedWargaKeys);
      }
      console.log(
        `[STORE] Loaded warga state: reset=${isWargaReset}, items=${localWargaList.length}`
      );
    }
  } catch (e) {
    console.warn("[STORE] Error loading warga state:", e);
  }

  const saveState = () => {
    try {
      localWargaList = deduplicateWarga(localWargaList);
      atomicWriteFileSync(
        STATE_FILE,
        JSON.stringify({
          isWargaReset,
          localWargaList,
          deletedWargaKeys: Array.from(deletedWargaKeys),
        })
      );
    } catch (e) {
      console.warn("[STORE] Error saving warga state:", e);
    }
  };

  // --- SETTINGS STORE ---
  const SETTINGS_FILE = path.join(process.cwd(), "settings_state.json");
  let localSettings: any = {
    ID_SETTING: "1",
    RT: "004",
    RW: "003",
    KELURAHAN_DESA: "Kutabanjarnegara",
    KECAMATAN: "Banjarnegara",
    KABUPATEN_KOTA: "Banjarnegara",
    PROVINSI: "Jawa Tengah",
    KETUA_RT: "Efendi Sutoyo",
    SEKRETARIS: "Sarwono",
    BENDAHARA: "Mukhlisin",
    HP_KETUA_RT: "628123456781",
    HP_SEKRETARIS: "628123456782",
    HP_BENDAHARA: "628123456783",
    ALAMAT_LENGKAP: "Jl. Jend. Sudirman, Gang Kebaon",
    NOMOR_HP: "628123456789",
    REKENING_RT: "",
    TOKEN_FONNTE: process.env.FONNTE_TOKEN || "",
    FONNTE_WEBHOOK_SECRET: process.env.FONNTE_WEBHOOK_SECRET || "",
    THEME: "reef",
    LOGO_KOP_SURAT: "",
    TARIF_IURAN: {
      "Iuran Dansos": 10000,
      "Iuran Sampah": 25000,
      "Jimpitan Ronda": 15000,
      "Iuran Bulanan": 40000,
      "Iuran Keamanan": 20000,
    },
    WA_AUTO_GREETING_ENABLED: true,
    WA_GREETING_PAGI: "Selamat Pagi",
    WA_GREETING_SIANG: "Selamat Siang",
    WA_GREETING_SORE: "Selamat Sore",
    WA_GREETING_MALAM: "Selamat Malam",
    WA_GREETING_TEMPLATE: "{sapaan_waktu} Bapak/Ibu *{nama}*,",
  };

  try {
    if (fs.existsSync(SETTINGS_FILE)) {
      const savedSettings = JSON.parse(fs.readFileSync(SETTINGS_FILE, "utf-8"));
      if (savedSettings && typeof savedSettings === "object") {
        localSettings = {
          ...localSettings,
          ...savedSettings,
          TARIF_IURAN: {
            ...(localSettings.TARIF_IURAN || {}),
            ...(savedSettings.TARIF_IURAN && typeof savedSettings.TARIF_IURAN === "object"
              ? savedSettings.TARIF_IURAN
              : {}),
          },
        };
      }
    }
  } catch (err: any) {
    console.warn("[SETTINGS STORE] Error loading settings:", err.message);
  }

  let cachedFonnteToken =
    String(localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || "").trim();

  const saveSettingsState = () => {
    try {
      atomicWriteFileSync(
        SETTINGS_FILE,
        JSON.stringify(localSettings, null, 2)
      );
      cachedFonnteToken = String(
        localSettings.TOKEN_FONNTE || process.env.FONNTE_TOKEN || ""
      ).trim();
    } catch (err: any) {
      console.warn("[SETTINGS STORE] Error saving settings:", err.message);
    }
  };

  const getSanitizedSettingsForRole = (role: string) => {
    const rawToken = String(localSettings.TOKEN_FONNTE || cachedFonnteToken || "").trim();
    const rawWebhookSecret = String(
      process.env.FONNTE_WEBHOOK_SECRET || localSettings.FONNTE_WEBHOOK_SECRET || ""
    ).trim();
    const canSeeTokenPreview = SETTINGS_EDITOR_ROLES.has(String(role || "").toLowerCase());
    return {
      ...localSettings,
      TOKEN_FONNTE: canSeeTokenPreview ? maskToken(rawToken) : "",
      HAS_TOKEN_FONNTE: Boolean(rawToken),
      FONNTE_WEBHOOK_SECRET: canSeeTokenPreview ? maskToken(rawWebhookSecret) : "",
      HAS_WEBHOOK_SECRET: Boolean(rawWebhookSecret),
    };
  };

  // --- USERS STORE WITH SCRYPT HASHING ---
  const USERS_FILE = path.join(process.cwd(), "users_state.json");
  let localUsers: any[] = [];

  const saveUsersState = () => {
    try {
      atomicWriteFileSync(USERS_FILE, JSON.stringify(localUsers, null, 2));
    } catch (err: any) {
      console.warn("[USERS STORE] Error saving users:", err.message);
    }
  };

  try {
    if (fs.existsSync(USERS_FILE)) {
      const savedUsers = JSON.parse(fs.readFileSync(USERS_FILE, "utf-8"));
      if (Array.isArray(savedUsers)) {
        let migrated = false;
        localUsers = savedUsers
          .filter((u) => u && typeof u === "object" && u.USERNAME)
          .map((u, idx) => {
            const copy: any = {
              ID_USER: String(u.ID_USER || idx + 1),
              NAMA: String(u.NAMA || u.USERNAME),
              USERNAME: String(u.USERNAME).trim(),
              ROLE: String(u.ROLE || "warga").toLowerCase(),
              STATUS: String(u.STATUS || "Aktif"),
              ...(u.WARGA_ID ? { WARGA_ID: String(u.WARGA_ID) } : {}),
            };
            if (u.PASSWORD_HASH && String(u.PASSWORD_HASH).startsWith("scrypt:")) {
              copy.PASSWORD_HASH = String(u.PASSWORD_HASH);
            } else if (u.PASSWORD && typeof u.PASSWORD === "string") {
              copy.PASSWORD_HASH = hashPassword(u.PASSWORD);
              migrated = true;
            }
            return copy;
          })
          .filter((u) => Boolean(u.PASSWORD_HASH));

        if (migrated) {
          saveUsersState();
          console.log("[USERS STORE] Migrated legacy plaintext passwords to scrypt hashes.");
        }
      }
    }
  } catch (err: any) {
    console.warn("[USERS STORE] Error loading users:", err.message);
  }

  const hasAdminAccount = () =>
    localUsers.some(
      (u) => String(u.ROLE).toLowerCase() === "admin" && Boolean(u.PASSWORD_HASH)
    );

  if (!hasAdminAccount() && process.env.ADMIN_PASSCODE && process.env.ADMIN_PASSCODE.trim().length >= 6) {
    localUsers.unshift({
      ID_USER: "1",
      NAMA: "Administrator RT",
      USERNAME: "admin",
      PASSWORD_HASH: hashPassword(process.env.ADMIN_PASSCODE.trim()),
      ROLE: "admin",
      STATUS: "Aktif",
    });
    saveUsersState();
    console.log("[USERS STORE] Provisioned initial admin account from ADMIN_PASSCODE.");
  }

  // --- KEUANGAN PERSISTENCE STORE ---
  const KEUANGAN_FILE = path.join(process.cwd(), "keuangan_state.json");
  let localKeuanganList: any[] = [];
  let deletedKeuanganKeys = new Set<string>();
  try {
    if (fs.existsSync(KEUANGAN_FILE)) {
      const saved = JSON.parse(fs.readFileSync(KEUANGAN_FILE, "utf-8"));
      if (Array.isArray(saved)) {
        localKeuanganList = saved;
      } else if (saved && typeof saved === "object") {
        localKeuanganList = Array.isArray(saved.items) ? saved.items : [];
        if (Array.isArray(saved.deletedKeys)) {
          deletedKeuanganKeys = new Set(saved.deletedKeys);
        }
      }
    }
  } catch (err: any) {
    console.warn("[KEUANGAN STORE] Error loading:", err.message);
  }
  const saveKeuanganState = () => {
    try {
      atomicWriteFileSync(
        KEUANGAN_FILE,
        JSON.stringify(
          {
            items: localKeuanganList,
            deletedKeys: Array.from(deletedKeuanganKeys),
          },
          null,
          2
        )
      );
    } catch (e: any) {
      console.warn("[KEUANGAN STORE] Save error:", e.message);
    }
  };

  // --- PENGADUAN & SURAT PERSISTENCE STORE ---
  const PENGADUAN_FILE = path.join(process.cwd(), "pengaduan_state.json");
  let localPengaduanList: any[] = [];
  let deletedPengaduanKeys = new Set<string>();
  try {
    if (fs.existsSync(PENGADUAN_FILE)) {
      const saved = JSON.parse(fs.readFileSync(PENGADUAN_FILE, "utf-8"));
      if (Array.isArray(saved)) {
        localPengaduanList = saved;
      } else if (saved && typeof saved === "object") {
        localPengaduanList = Array.isArray(saved.items) ? saved.items : [];
        if (Array.isArray(saved.deletedKeys)) {
          deletedPengaduanKeys = new Set(saved.deletedKeys);
        }
      }
    }
  } catch (err: any) {
    console.warn("[PENGADUAN STORE] Error loading:", err.message);
  }
  const savePengaduanState = () => {
    try {
      atomicWriteFileSync(
        PENGADUAN_FILE,
        JSON.stringify(
          {
            items: localPengaduanList,
            deletedKeys: Array.from(deletedPengaduanKeys),
          },
          null,
          2
        )
      );
    } catch (e: any) {
      console.warn("[PENGADUAN STORE] Save error:", e.message);
    }
  };

  const SURAT_FILE = path.join(process.cwd(), "surat_state.json");
  let localSuratList: any[] = [];
  let deletedSuratKeys = new Set<string>();
  try {
    if (fs.existsSync(SURAT_FILE)) {
      const saved = JSON.parse(fs.readFileSync(SURAT_FILE, "utf-8"));
      if (Array.isArray(saved)) {
        localSuratList = saved;
      } else if (saved && typeof saved === "object") {
        localSuratList = Array.isArray(saved.items) ? saved.items : [];
        if (Array.isArray(saved.deletedKeys)) {
          deletedSuratKeys = new Set(saved.deletedKeys);
        }
      }
    }
  } catch (err: any) {
    console.warn("[SURAT STORE] Error loading:", err.message);
  }
  const saveSuratState = () => {
    try {
      atomicWriteFileSync(
        SURAT_FILE,
        JSON.stringify(
          {
            items: localSuratList,
            deletedKeys: Array.from(deletedSuratKeys),
          },
          null,
          2
        )
      );
    } catch (e: any) {
      console.warn("[SURAT STORE] Save error:", e.message);
    }
  };

  // --- AGENDA PERSISTENCE STORE ---
  const AGENDA_FILE = path.join(process.cwd(), "agenda_state.json");
  let localAgendaList: any[] = [];
  try {
    if (fs.existsSync(AGENDA_FILE)) {
      const saved = JSON.parse(fs.readFileSync(AGENDA_FILE, "utf-8"));
      if (Array.isArray(saved)) localAgendaList = saved;
    }
  } catch (e: any) {
    console.warn("[AGENDA STORE] Error loading:", e.message);
  }
  const saveAgendaState = () => {
    try {
      atomicWriteFileSync(AGENDA_FILE, JSON.stringify(localAgendaList, null, 2));
    } catch (e: any) {
      console.warn("[AGENDA STORE] Save error:", e.message);
    }
  };

  // --- INVENTARIS & PEMINJAMAN PERSISTENCE STORE ---
  const INVENTARIS_FILE = path.join(process.cwd(), "inventaris_state.json");
  let localInventarisList: any[] = [];
  try {
    if (fs.existsSync(INVENTARIS_FILE)) {
      const saved = JSON.parse(fs.readFileSync(INVENTARIS_FILE, "utf-8"));
      if (Array.isArray(saved)) localInventarisList = saved;
    }
  } catch (e: any) {
    console.warn("[INVENTARIS STORE] Error loading:", e.message);
  }
  const saveInventarisState = () => {
    try {
      atomicWriteFileSync(INVENTARIS_FILE, JSON.stringify(localInventarisList, null, 2));
    } catch (e: any) {
      console.warn("[INVENTARIS STORE] Save error:", e.message);
    }
  };

  const PEMINJAMAN_FILE = path.join(process.cwd(), "peminjaman_state.json");
  let localPeminjamanList: any[] = [];
  try {
    if (fs.existsSync(PEMINJAMAN_FILE)) {
      const saved = JSON.parse(fs.readFileSync(PEMINJAMAN_FILE, "utf-8"));
      if (Array.isArray(saved)) localPeminjamanList = saved;
    }
  } catch (e: any) {
    console.warn("[PEMINJAMAN STORE] Error loading:", e.message);
  }
  const savePeminjamanState = () => {
    try {
      atomicWriteFileSync(PEMINJAMAN_FILE, JSON.stringify(localPeminjamanList, null, 2));
    } catch (e: any) {
      console.warn("[PEMINJAMAN STORE] Save error:", e.message);
    }
  };

  // --- STRUKTUR ORGANISASI PERSISTENCE STORE ---
  const STRUKTUR_FILE = path.join(process.cwd(), "struktur_state.json");
  let localStrukturList: any[] = [];
  try {
    if (fs.existsSync(STRUKTUR_FILE)) {
      const saved = JSON.parse(fs.readFileSync(STRUKTUR_FILE, "utf-8"));
      if (Array.isArray(saved)) localStrukturList = saved;
    }
  } catch (e: any) {
    console.warn("[STRUKTUR STORE] Error loading:", e.message);
  }
  const saveStrukturState = () => {
    try {
      atomicWriteFileSync(STRUKTUR_FILE, JSON.stringify(localStrukturList, null, 2));
    } catch (e: any) {
      console.warn("[STRUKTUR STORE] Save error:", e.message);
    }
  };

  const buildDefaultStrukturFromSettings = () => [
    {
      ID_PENGURUS: "ORG-DEFAULT-1",
      NAMA: String(localSettings?.KETUA_RT || "Ketua RT").trim(),
      JABATAN: `Ketua RT ${localSettings?.RT || "004"}`,
      BIDANG: "Pimpinan RT",
      LEVEL: 1,
      NO_HP: formatIndonesianPhone(localSettings?.HP_KETUA_RT || localSettings?.NOMOR_HP || ""),
      PERIODE: `${new Date().getFullYear()} - ${new Date().getFullYear() + 3}`,
      URUTAN: 1,
      FOTO: "",
      STATUS: "Aktif",
      TUGAS: "Memimpin koordinasi warga, pengawasan lingkungan, dan penandatanganan surat pengantar.",
      CREATED_AT: new Date().toISOString(),
    },
    {
      ID_PENGURUS: "ORG-DEFAULT-2",
      NAMA: String(localSettings?.SEKRETARIS || "Sekretaris RT").trim(),
      JABATAN: "Sekretaris RT",
      BIDANG: "Administrasi & Persuratan",
      LEVEL: 2,
      NO_HP: formatIndonesianPhone(localSettings?.HP_SEKRETARIS || ""),
      PERIODE: `${new Date().getFullYear()} - ${new Date().getFullYear() + 3}`,
      URUTAN: 2,
      FOTO: "",
      STATUS: "Aktif",
      TUGAS: "Mengelola administrasi kependudukan, notulen rapat, agenda kegiatan, dan persuratan warga.",
      CREATED_AT: new Date().toISOString(),
    },
    {
      ID_PENGURUS: "ORG-DEFAULT-3",
      NAMA: String(localSettings?.BENDAHARA || "Bendahara RT").trim(),
      JABATAN: "Bendahara RT",
      BIDANG: "Keuangan & Kas RT",
      LEVEL: 2,
      NO_HP: formatIndonesianPhone(localSettings?.HP_BENDAHARA || ""),
      PERIODE: `${new Date().getFullYear()} - ${new Date().getFullYear() + 3}`,
      URUTAN: 3,
      FOTO: "",
      STATUS: "Aktif",
      TUGAS: "Mengelola iuran bulanan warga, pembukuan kas tunai/bank, serta laporan keuangan RT.",
      CREATED_AT: new Date().toISOString(),
    },
  ];

  // --- ACTIVITY LOG PERSISTENCE STORE ---
  const ACTIVITY_LOG_FILE = path.join(process.cwd(), "activity_log_state.json");
  let localActivityLogs: any[] = [];
  try {
    if (fs.existsSync(ACTIVITY_LOG_FILE)) {
      const saved = JSON.parse(fs.readFileSync(ACTIVITY_LOG_FILE, "utf-8"));
      if (Array.isArray(saved)) localActivityLogs = saved;
    }
  } catch (e: any) {
    console.warn("[ACTIVITY LOG STORE] Error loading:", e.message);
  }
  const saveActivityLogsState = () => {
    try {
      atomicWriteFileSync(ACTIVITY_LOG_FILE, JSON.stringify(localActivityLogs, null, 2));
    } catch (e: any) {
      console.warn("[ACTIVITY LOG STORE] Save error:", e.message);
    }
  };
  const recordActivityLog = (
    actor: any,
    modul: string,
    aksi: string,
    deskripsi: string,
    status: "Berhasil" | "Gagal" = "Berhasil"
  ) => {
    const entry = {
      ID_LOG: "LOG-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      WAKTU: new Date().toISOString(),
      USER_ID: String(actor?.ID_USER || "SYSTEM"),
      USER_NAMA: String(actor?.NAMA || actor?.USERNAME || "Sistem"),
      USER_ROLE: String(actor?.ROLE || "system").toLowerCase(),
      MODUL: String(modul || "Sistem"),
      AKSI: String(aksi || "Aktivitas"),
      DESKRIPSI: String(deskripsi || "").slice(0, 500),
      STATUS: status,
    };
    localActivityLogs.unshift(entry);
    if (localActivityLogs.length > 1000) {
      localActivityLogs = localActivityLogs.slice(0, 1000);
    }
    saveActivityLogsState();
    return entry;
  };

  // --- GAS BACKGROUND SYNC RETRY QUEUE ---
  interface GasSyncJob {
    id: string;
    action: string;
    payload: any;
    attempts: number;
    maxAttempts: number;
    nextRetryAt: number;
    lastError?: string;
    createdAt: string;
  }
  const GAS_QUEUE_FILE = path.join(process.cwd(), "gas_sync_queue.json");
  let gasSyncQueue: GasSyncJob[] = [];
  try {
    if (fs.existsSync(GAS_QUEUE_FILE)) {
      const savedGasQueue = JSON.parse(fs.readFileSync(GAS_QUEUE_FILE, "utf-8"));
      if (Array.isArray(savedGasQueue)) gasSyncQueue = savedGasQueue;
    }
  } catch (e: any) {
    console.warn("[GAS SYNC QUEUE] Error loading:", e?.message || e);
  }
  const saveGasSyncQueue = () => {
    try {
      atomicWriteFileSync(GAS_QUEUE_FILE, JSON.stringify(gasSyncQueue.slice(0, 500)));
    } catch (e: any) {
      console.warn("[GAS SYNC QUEUE] Error saving:", e?.message || e);
    }
  };
  let isGasSyncBusy = false;
  const dispatchGasPost = async (action: string, payload: any): Promise<{ ok: boolean; error?: string }> => {
    if (!GAS_URL) return { ok: true };
    try {
      const url = new URL(GAS_URL);
      url.searchParams.append("action", action);
      const res = await axios.post(url.toString(), payload, {
        timeout: 10000,
        headers: { "Content-Type": "application/json" },
        validateStatus: () => true,
      });
      if (res.status >= 200 && res.status < 300 && res.data?.success !== false) {
        return { ok: true };
      }
      return { ok: false, error: res.data?.message || `HTTP ${res.status}` };
    } catch (err: any) {
      return { ok: false, error: err?.message || "Network error" };
    }
  };
  const processGasSyncQueue = async () => {
    if (isGasSyncBusy || gasSyncQueue.length === 0 || !GAS_URL) return;
    isGasSyncBusy = true;
    try {
      const now = Date.now();
      const remaining: GasSyncJob[] = [];
      let processedCount = 0;
      for (const job of gasSyncQueue) {
        if (processedCount >= 5 || job.nextRetryAt > now) {
          remaining.push(job);
          continue;
        }
        processedCount++;
        const result = await dispatchGasPost(job.action, job.payload);
        if (!result.ok) {
          const nextAttempt = job.attempts + 1;
          if (nextAttempt < job.maxAttempts) {
            remaining.push({
              ...job,
              attempts: nextAttempt,
              nextRetryAt: Date.now() + nextAttempt * 15000,
              lastError: result.error,
            });
          } else {
            console.warn(`[GAS SYNC] Dropped job ${job.action} after ${job.maxAttempts} attempts: ${result.error}`);
          }
        }
      }
      gasSyncQueue = remaining;
      saveGasSyncQueue();
    } finally {
      isGasSyncBusy = false;
    }
  };
  const syncWithGasAsync = (action: string, payload: any) => {
    if (!GAS_URL) return;
    void (async () => {
      const result = await dispatchGasPost(action, payload);
      if (!result.ok) {
        console.warn(`[GAS SYNC] ${action} failed (${result.error}), queued for retry.`);
        gasSyncQueue.push({
          id: "GAS-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
          action,
          payload,
          attempts: 1,
          maxAttempts: 5,
          nextRetryAt: Date.now() + 15000,
          lastError: result.error,
          createdAt: new Date().toISOString(),
        });
        saveGasSyncQueue();
      }
    })();
  };
  setInterval(processGasSyncQueue, 15000);

  const isTestWarga = (w: any): boolean => {
    if (!w) return false;
    const name = String(w.NAMA_LENGKAP || "").toLowerCase().trim();
    const id = String(w.ID_WARGA || "").toLowerCase().trim();
    const nik = String(w.NIK || "").trim();

    if (
      [
        "test-imp-01",
        "warga-3201010101010001",
        "warga-3201010101010010",
        "imp-3gpwgd3k",
      ].includes(id)
    ) {
      return true;
    }
    if (
      [
        "3173010101900001",
        "3201010101010001",
        "3201010101010010",
        "3201010101010099",
      ].includes(nik)
    ) {
      return true;
    }
    if (name.includes("tanpa-kk")) return true;
    if (name.includes("tes warga baru") || name.includes("test warga baru")) return true;
    if (name.includes("budi test") || name.includes("test budi")) return true;
    if (name.includes("tes import auto") || name.includes("test import auto")) return true;
    return false;
  };

  const getPengurusRTRecipients = (): { phone: string; name: string; role: string }[] => {
    const recipients: { phone: string; name: string; role: string }[] = [];
    const addedPhones = new Set<string>();

    const add = (rawPhone: string, name: string, role: string) => {
      const clean = formatIndonesianPhone(rawPhone || "");
      if (clean && clean.length >= 10 && !addedPhones.has(clean)) {
        addedPhones.add(clean);
        recipients.push({ phone: clean, name, role });
      }
    };

    const adminPhone = process.env.ADMIN_PHONE || localSettings?.NOMOR_HP;
    if (adminPhone) add(adminPhone, "Admin RT", "Admin RT");

    const ketuaPhone = localSettings?.HP_KETUA_RT || localSettings?.HP_KETUA;
    if (ketuaPhone) add(ketuaPhone, localSettings?.KETUA_RT || "Ketua RT", "Ketua RT");

    const sekrePhone = localSettings?.HP_SEKRETARIS;
    if (sekrePhone) add(sekrePhone, localSettings?.SEKRETARIS || "Sekretaris RT", "Sekretaris RT");

    const bendaharaPhone = localSettings?.HP_BENDAHARA;
    if (bendaharaPhone) add(bendaharaPhone, localSettings?.BENDAHARA || "Bendahara RT", "Bendahara RT");

    if (Array.isArray(localWargaList)) {
      const officerPairs = [
        { name: String(localSettings?.KETUA_RT || "").trim().toLowerCase(), role: "Ketua RT" },
        { name: String(localSettings?.SEKRETARIS || "").trim().toLowerCase(), role: "Sekretaris RT" },
        { name: String(localSettings?.BENDAHARA || "").trim().toLowerCase(), role: "Bendahara RT" },
      ];
      for (const pair of officerPairs) {
        if (!pair.name) continue;
        const w = localWargaList.find(
          (citizen: any) =>
            String(citizen.NAMA_LENGKAP || "").trim().toLowerCase() === pair.name &&
            (citizen.HP_WHATSAPP || citizen.HP)
        );
        if (w) add(w.HP_WHATSAPP || w.HP, w.NAMA_LENGKAP, pair.role);
      }
    }

    return recipients;
  };

  // --- WHATSAPP QUEUE & AUTO-RETRY BACKGROUND WORKER ENGINE ---
  interface WhatsAppQueueJob {
    id: string;
    target: string;
    recipientName: string;
    message: string;
    status: "pending" | "sending" | "sent" | "retrying" | "failed";
    retryCount: number;
    maxRetries: number;
    lastAttempt?: string;
    nextRetryAt?: number;
    error?: string;
    createdAt: string;
    type: string;
    dismissedAlert?: boolean;
  }

  const QUEUE_FILE = path.join(process.cwd(), "whatsapp_queue.json");
  let whatsappQueue: WhatsAppQueueJob[] = [];

  const saveQueue = () => {
    try {
      atomicWriteFileSync(QUEUE_FILE, JSON.stringify(whatsappQueue, null, 2));
    } catch (e) {
      console.warn("[QUEUE] Error saving queue file:", e);
    }
  };

  try {
    if (fs.existsSync(QUEUE_FILE)) {
      const savedQueue = JSON.parse(fs.readFileSync(QUEUE_FILE, "utf-8"));
      if (Array.isArray(savedQueue)) {
        let recoveredSending = 0;
        whatsappQueue = savedQueue.map((item: WhatsAppQueueJob) => {
          if (item && item.status === "sending") {
            recoveredSending++;
            return {
              ...item,
              status: "retrying" as const,
              nextRetryAt: Date.now(),
              error: "Terhenti saat server dimulai ulang, dijadwalkan ulang otomatis.",
            };
          }
          return item;
        });
        if (recoveredSending > 0) {
          saveQueue();
          console.log(`[QUEUE] Recovered ${recoveredSending} interrupted sending jobs.`);
        }
        console.log(`[QUEUE] Loaded ${whatsappQueue.length} jobs from ${QUEUE_FILE}`);
      }
    }
  } catch (e) {
    console.warn("[QUEUE] Error reading queue file:", e);
  }

  async function sendFonnteMessage(target: string, message: string, tokenOverride?: string) {
    const rawOverride =
      tokenOverride && !String(tokenOverride).startsWith("••••") ? tokenOverride : "";
    const token = (
      rawOverride ||
      cachedFonnteToken ||
      localSettings?.TOKEN_FONNTE ||
      process.env.FONNTE_TOKEN ||
      ""
    ).trim();
    const cleanTarget = formatIndonesianPhone(target);
    if (!cleanTarget) {
      return { success: false, error: "Nomor WhatsApp tujuan tidak valid (harus 628xxx)" };
    }
    if (!token) {
      return { success: false, error: "Token Fonnte belum dikonfigurasi di Pengaturan" };
    }
    try {
      const response = await axios.post(
        "https://api.fonnte.com/send",
        { target: cleanTarget, message },
        {
          headers: { Authorization: token },
          timeout: 15000,
          validateStatus: () => true,
        }
      );

      if (response.status === 200 && response.data && response.data.status !== false) {
        return { success: true, data: response.data };
      }
      const errMsg =
        response.data?.reason ||
        response.data?.message ||
        `Fonnte Error HTTP ${response.status}`;
      return { success: false, error: errMsg, data: response.data };
    } catch (err: any) {
      return { success: false, error: err.message || "Koneksi ke server Fonnte terputus" };
    }
  }

  function enqueueMessage(
    target: string,
    recipientName: string,
    message: string,
    type: string = "notifikasi"
  ) {
    const clean = formatIndonesianPhone(target);
    if (!isValidPhoneDigits(clean)) return null;
    const job: WhatsAppQueueJob = {
      id: "JOB-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
      target: clean,
      recipientName: recipientName || "Warga RT",
      message: message || "",
      status: "pending",
      retryCount: 0,
      maxRetries: 3,
      createdAt: new Date().toISOString(),
      type,
      dismissedAlert: false,
    };
    whatsappQueue.unshift(job);
    saveQueue();
    setImmediate(processWhatsAppQueue);
    return job;
  }

  let isWorkerBusy = false;
  async function processWhatsAppQueue() {
    if (isWorkerBusy) return;
    const now = Date.now();
    const eligible = whatsappQueue.filter(
      (item) =>
        item.status === "pending" ||
        (item.status === "retrying" && (item.nextRetryAt || 0) <= now)
    );
    if (eligible.length === 0) return;

    isWorkerBusy = true;
    try {
      const batch = eligible.slice(0, 2);
      for (const item of batch) {
        item.status = "sending";
        item.lastAttempt = new Date().toISOString();
        saveQueue();

        const res = await sendFonnteMessage(item.target, item.message);
        if (res.success) {
          item.status = "sent";
          item.error = undefined;
          item.nextRetryAt = undefined;
        } else {
          item.retryCount += 1;
          const failureReason = res.error || "Pengiriman gagal";
          if (item.retryCount < item.maxRetries) {
            item.status = "retrying";
            const delayMs =
              item.retryCount === 1 ? 10000 : item.retryCount === 2 ? 25000 : 45000;
            item.nextRetryAt = Date.now() + delayMs;
            item.error = `Percobaan #${item.retryCount} gagal: ${failureReason}. Menunggu pengulangan otomatis...`;
          } else {
            item.status = "failed";
            item.error = `Batas percobaan (${item.maxRetries}x) terlampaui. Alasan terakhir: ${failureReason}`;
            item.dismissedAlert = false;
          }
        }
        saveQueue();
        await new Promise((r) => setTimeout(r, 600));
      }
    } catch (workerErr: any) {
      console.error("[QUEUE WORKER EXCEPTION]:", workerErr.message);
    } finally {
      isWorkerBusy = false;
    }
  }

  setInterval(processWhatsAppQueue, 4000);

  // --- AUTHENTICATION & CSRF HELPERS ---
  const extractSessionUser = (req: express.Request): any | null => {
    const authHeader = String(req.headers.authorization || "");
    let token = "";
    if (authHeader.toLowerCase().startsWith("bearer ")) {
      token = authHeader.slice(7).trim();
    }
    if (!token) {
      const cookies = parseCookies(req.headers.cookie);
      token = cookies[SESSION_COOKIE_NAME] || "";
    }
    const payload = verifyToken(token);
    if (!payload) return null;

    const dbUser = localUsers.find(
      (u) => String(u.ID_USER) === String(payload.ID_USER)
    );
    if (!dbUser || String(dbUser.STATUS).toLowerCase() !== "aktif") {
      return null;
    }
    return sanitizeUser(dbUser);
  };

  const requireAuth = (
    req: express.Request,
    res: express.Response,
    next: express.NextFunction
  ) => {
    const user = extractSessionUser(req);
    if (!user) {
      return res.status(401).json({
        success: false,
        message: "Sesi login tidak valid atau telah berakhir. Silakan masuk kembali.",
      });
    }
    // CSRF guard for mutating requests using cookie auth
    if (req.method !== "GET" && req.method !== "HEAD") {
      const hasBearer = String(req.headers.authorization || "")
        .toLowerCase()
        .startsWith("bearer ");
      const hasXhr = req.headers["x-requested-with"] === "XMLHttpRequest";
      const origin = String(req.headers.origin || "");
      const host = String(req.headers.host || "");
      const sameOrigin = origin && host && origin.includes(host);
      if (!hasBearer && !hasXhr && !sameOrigin) {
        return res.status(403).json({
          success: false,
          message: "Permintaan ditolak oleh kebijakan keamanan.",
        });
      }
    }
    (req as any).user = user;
    next();
  };

  const requireRole =
    (allowedRoles: Set<string>) =>
    (req: express.Request, res: express.Response, next: express.NextFunction) => {
      const user = (req as any).user;
      if (!user || !allowedRoles.has(String(user.ROLE || "").toLowerCase())) {
        return res.status(403).json({
          success: false,
          message: "Anda tidak memiliki hak akses untuk tindakan ini.",
        });
      }
      next();
    };

  const authRateLimiter = createRateLimiter(5 * 60 * 1000, 15);
  const webhookRateLimiter = createRateLimiter(60 * 1000, 60);
  const geminiRateLimiter = createRateLimiter(60 * 1000, 12);

  const resolveResidentLinkForUser = (user: any) => {
    if (!user) return undefined;
    if (user.WARGA_ID) return String(user.WARGA_ID);
    const uname = String(user.USERNAME || "").trim();
    if (!/^\d{16}$/.test(uname)) return undefined;
    const match = localWargaList.find(
      (w: any) => String(w.NIK || "").trim() === uname
    );
    return match ? String(match.ID_WARGA) : undefined;
  };

  // --- AUTH ENDPOINTS ---
  app.get("/api/auth/status", (req, res) => {
    const user = extractSessionUser(req);
    if (user && !user.WARGA_ID) {
      const linked = resolveResidentLinkForUser(user);
      if (linked) user.WARGA_ID = linked;
    }
    return res.json({
      success: true,
      authenticated: Boolean(user),
      user,
      needsAdminSetup: !hasAdminAccount(),
    });
  });

  app.post("/api/auth/setup-admin", (req, res) => {
    const ip = req.ip || "unknown";
    const rl = authRateLimiter(`setup:${ip}`);
    if (!rl.allowed) {
      return res.status(429).json({
        success: false,
        message: `Terlalu banyak percobaan. Silakan coba lagi dalam ${rl.retryAfterSec} detik.`,
      });
    }
    if (hasAdminAccount()) {
      return res.status(409).json({
        success: false,
        message: "Akun Administrator sudah terdaftar. Silakan login seperti biasa.",
      });
    }
    const nama = String(req.body?.nama || "Administrator RT").trim();
    const username = String(req.body?.username || "admin").trim();
    const password = String(req.body?.password || "");

    if (username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
      return res.status(400).json({
        success: false,
        message: "Username minimal 3 karakter (huruf, angka, titik, atau garis bawah).",
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password Admin minimal 6 karakter.",
      });
    }

    const adminUser = {
      ID_USER: "1",
      NAMA: nama || "Administrator RT",
      USERNAME: username,
      PASSWORD_HASH: hashPassword(password),
      ROLE: "admin",
      STATUS: "Aktif",
    };
    localUsers.unshift(adminUser);
    saveUsersState();

    const safeUser = sanitizeUser(adminUser)!;
    const token = signToken(safeUser);
    setSessionCookie(req, res, token);
    recordActivityLog(safeUser, "Autentikasi", "Setup Admin", `Membuat akun Administrator awal (${safeUser.USERNAME}).`);

    return res.json({
      success: true,
      user: safeUser,
      token,
      message: "Akun Administrator berhasil dibuat.",
    });
  });

  app.post("/api/auth/login", (req, res) => {
    const usernameInput = String(req.body?.username || "").trim().toLowerCase();
    const passwordInput = String(req.body?.password || "");
    const ip = req.ip || "unknown";
    const rl = authRateLimiter(`login:${ip}:${usernameInput || "anon"}`);
    if (!rl.allowed) {
      return res.status(429).json({
        success: false,
        message: `Terlalu banyak percobaan login gagal. Coba lagi dalam ${rl.retryAfterSec} detik.`,
      });
    }

    if (!usernameInput || !passwordInput) {
      return res.status(400).json({
        success: false,
        message: "Username dan password wajib diisi.",
      });
    }

    const found = localUsers.find(
      (u) => String(u.USERNAME || "").trim().toLowerCase() === usernameInput
    );

    if (!found || !verifyPassword(passwordInput, found.PASSWORD_HASH)) {
      return res.status(401).json({
        success: false,
        message: "Username atau password salah.",
      });
    }

    if (String(found.STATUS || "Aktif").toLowerCase() !== "aktif") {
      return res.status(403).json({
        success: false,
        message: "Akun Anda sedang dinonaktifkan. Hubungi Pengurus RT.",
      });
    }

    const safeUser = sanitizeUser(found)!;
    if (safeUser.ROLE === "warga" && !safeUser.WARGA_ID) {
      const linked = resolveResidentLinkForUser(safeUser);
      if (linked) safeUser.WARGA_ID = linked;
    }

    const token = signToken(safeUser);
    setSessionCookie(req, res, token);
    recordActivityLog(safeUser, "Autentikasi", "Login", `Pengguna ${safeUser.NAMA} (${safeUser.ROLE}) berhasil masuk ke portal.`);

    return res.json({
      success: true,
      user: safeUser,
      token,
      message: "Login berhasil.",
    });
  });

  app.post("/api/auth/register", (req, res) => {
    const ip = req.ip || "unknown";
    const rl = authRateLimiter(`register:${ip}`);
    if (!rl.allowed) {
      return res.status(429).json({
        success: false,
        message: `Terlalu banyak percobaan pendaftaran. Coba lagi dalam ${rl.retryAfterSec} detik.`,
      });
    }

    const nama = String(req.body?.nama || "").trim();
    const username = String(req.body?.username || "").trim();
    const password = String(req.body?.password || "");

    if (nama.length < 2) {
      return res.status(400).json({
        success: false,
        message: "Nama lengkap minimal 2 karakter.",
      });
    }
    if (username.length < 3 || !/^[a-zA-Z0-9_.-]+$/.test(username)) {
      return res.status(400).json({
        success: false,
        message: "Username/NIK minimal 3 karakter (hanya huruf, angka, titik, strip, atau garis bawah).",
      });
    }
    if (password.length < 6) {
      return res.status(400).json({
        success: false,
        message: "Password minimal 6 karakter.",
      });
    }

    const exists = localUsers.some(
      (u) => String(u.USERNAME || "").trim().toLowerCase() === username.toLowerCase()
    );
    if (exists) {
      return res.status(409).json({
        success: false,
        message: `Username "${username}" sudah terdaftar. Silakan gunakan username lain atau masuk.`,
      });
    }

    let matchedWargaId: string | undefined;
    if (/^\d{16}$/.test(username)) {
      const citizenMatch = localWargaList.find(
        (w: any) =>
          String(w.NIK || "").trim() === username &&
          String(w.NAMA_LENGKAP || "").trim().toLowerCase() === nama.toLowerCase()
      );
      if (citizenMatch?.ID_WARGA) {
        const alreadyClaimed = localUsers.some(
          (u: any) => String(u.WARGA_ID || "") === String(citizenMatch.ID_WARGA)
        );
        if (!alreadyClaimed) {
          matchedWargaId = String(citizenMatch.ID_WARGA);
        }
      }
    }

    const newUser = {
      ID_USER: "W-" + Date.now() + "-" + Math.random().toString(36).slice(2, 6),
      NAMA: nama,
      USERNAME: username,
      PASSWORD_HASH: hashPassword(password),
      ROLE: "warga",
      STATUS: "Aktif",
      ...(matchedWargaId ? { WARGA_ID: matchedWargaId } : {}),
    };

    localUsers.push(newUser);
    saveUsersState();

    const safeUser = sanitizeUser(newUser)!;
    const token = signToken(safeUser);
    setSessionCookie(req, res, token);
    recordActivityLog(safeUser, "Autentikasi", "Registrasi", `Pendaftaran akun warga baru: ${safeUser.NAMA} (${safeUser.USERNAME}).`);

    return res.json({
      success: true,
      user: safeUser,
      token,
      message: "Pendaftaran akun warga berhasil.",
    });
  });

  app.post("/api/auth/logout", (req, res) => {
    const currentUser = extractSessionUser(req);
    if (currentUser) {
      recordActivityLog(currentUser, "Autentikasi", "Logout", `Pengguna ${currentUser.NAMA} keluar dari sistem.`);
    }
    clearSessionCookie(req, res);
    return res.json({ success: true, message: "Logout berhasil." });
  });

  // --- TEST FONNTE TOKEN ---
  app.post(
    "/api/test-fonnte",
    requireAuth,
    requireRole(OFFICER_ROLES),
    async (req, res) => {
      const { token, useSaved } = req.body || {};
      const rawInput = typeof token === "string" ? token.trim() : "";
      const savedToken = String(
        cachedFonnteToken || localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || ""
      ).trim();

      const cleanToken =
        (useSaved || !rawInput || rawInput.startsWith("••••")) && savedToken
          ? savedToken
          : rawInput;

      if (!cleanToken || cleanToken.startsWith("••••")) {
        return res.status(400).json({
          success: false,
          message: "Token Fonnte belum disimpan atau masukkan token yang valid untuk diuji.",
        });
      }

      if (cleanToken.length < 8) {
        return res.status(400).json({
          success: false,
          message: "Format token tidak valid (terlalu pendek, minimal 8 karakter).",
        });
      }

      try {
        const fonnteResponse = await axios.post(
          "https://api.fonnte.com/device",
          {},
          {
            headers: { Authorization: cleanToken },
            timeout: 10000,
            validateStatus: () => true,
          }
        );

        if (
          fonnteResponse.status === 200 &&
          fonnteResponse.data &&
          fonnteResponse.data.status !== false
        ) {
          const deviceStatus = fonnteResponse.data.device_status || "connect";
          const deviceName = fonnteResponse.data.name || "Perangkat Fonnte";
          const deviceNumber = fonnteResponse.data.device || "";

          return res.json({
            success: true,
            status: "connected",
            message: `Koneksi berhasil! Perangkat: ${deviceName} (${deviceNumber ? deviceNumber + " - " : ""}Status: ${deviceStatus})`,
            data: fonnteResponse.data,
          });
        }
        const reason =
          fonnteResponse.data?.reason ||
          fonnteResponse.data?.message ||
          `HTTP ${fonnteResponse.status}: Token tidak valid atau perangkat belum terhubung di Fonnte.`;
        return res.json({
          success: false,
          status: "failed",
          message: reason,
        });
      } catch (err: any) {
        return res.json({
          success: false,
          status: "error",
          message: `Gagal menghubungi server Fonnte: ${err.message}`,
        });
      }
    }
  );

  // --- MAIN PROXY API (PROTECTED WITH RBAC) ---
  app.all("/api/proxy", requireAuth, async (req, res) => {
    const user = (req as any).user;
    const role = String(user.ROLE || "warga").toLowerCase();
    const action = String(req.body?.action || req.query?.action || "");

    try {
      // 1. SETTINGS
      if (action === "getSettings") {
        try {
          const url = new URL(GAS_URL);
          url.searchParams.append("action", "getSettings");
          const gasRes = await axios.get(url.toString(), {
            timeout: 6000,
            validateStatus: () => true,
          });
          if (gasRes.status === 200 && Array.isArray(gasRes.data) && gasRes.data.length > 0) {
            const gasData = gasRes.data[0];
            localSettings = {
              ...gasData,
              ...localSettings,
              TOKEN_FONNTE: localSettings.TOKEN_FONNTE || gasData.TOKEN_FONNTE || "",
            };
            saveSettingsState();
          }
        } catch {}
        return res.json([getSanitizedSettingsForRole(role)]);
      }

      if (action === "updateSettings") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengubah pengaturan sistem.",
          });
        }

        const incoming = { ...(req.body?.data || req.body) };
        delete incoming.action;
        delete incoming.HAS_TOKEN_FONNTE;
        delete incoming.HAS_WEBHOOK_SECRET;

        // Preserve existing token if client echoed back masked placeholder
        if (incoming.TOKEN_FONNTE !== undefined) {
          const incomingToken = String(incoming.TOKEN_FONNTE).trim();
          if (incoming.CLEAR_TOKEN_FONNTE === true) {
            localSettings.TOKEN_FONNTE = "";
          } else if (incomingToken && !incomingToken.startsWith("••••")) {
            localSettings.TOKEN_FONNTE = incomingToken;
          } else if (incomingToken === "") {
            localSettings.TOKEN_FONNTE = incoming.CLEAR_TOKEN_FONNTE ? "" : localSettings.TOKEN_FONNTE;
          }
          delete incoming.TOKEN_FONNTE;
        }
        delete incoming.CLEAR_TOKEN_FONNTE;

        // Preserve existing webhook secret if masked placeholder echoed back
        if (incoming.FONNTE_WEBHOOK_SECRET !== undefined) {
          const incomingSecret = String(incoming.FONNTE_WEBHOOK_SECRET).trim();
          if (incoming.CLEAR_WEBHOOK_SECRET === true) {
            localSettings.FONNTE_WEBHOOK_SECRET = "";
          } else if (incomingSecret && !incomingSecret.startsWith("••••")) {
            localSettings.FONNTE_WEBHOOK_SECRET = incomingSecret;
          }
          delete incoming.FONNTE_WEBHOOK_SECRET;
        }
        delete incoming.CLEAR_WEBHOOK_SECRET;

        if (incoming.WA_AUTO_GREETING_ENABLED !== undefined) {
          incoming.WA_AUTO_GREETING_ENABLED = Boolean(incoming.WA_AUTO_GREETING_ENABLED);
        }
        const greetingKeys = [
          "WA_GREETING_PAGI",
          "WA_GREETING_SIANG",
          "WA_GREETING_SORE",
          "WA_GREETING_MALAM",
          "WA_GREETING_TEMPLATE",
        ];
        for (const gk of greetingKeys) {
          if (incoming[gk] !== undefined) {
            incoming[gk] = String(incoming[gk] || "").trim().slice(0, 180);
          }
        }

        localSettings = { ...localSettings, ...incoming };
        saveSettingsState();
        recordActivityLog(user, "Pengaturan", "Ubah Pengaturan", `Memperbarui konfigurasi wilayah, pengurus, atau sapaan WhatsApp RT ${localSettings.RT}/${localSettings.RW}.`);

        syncWithGasAsync("updateSettings", { action: "updateSettings", data: incoming });

        return res.json({
          success: true,
          message: "Pengaturan RT dan sistem berhasil disimpan!",
          data: [getSanitizedSettingsForRole(role)],
        });
      }

      if (action === "updateTarifIuran") {
        if (!KEUANGAN_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Bendahara yang dapat memperbarui nominal tarif iuran.",
          });
        }
        const rawTarif = req.body?.TARIF_IURAN || req.body?.data?.TARIF_IURAN || req.body?.tarif;
        if (!rawTarif || typeof rawTarif !== "object" || Array.isArray(rawTarif)) {
          return res.status(400).json({
            success: false,
            message: "Data tarif iuran tidak valid.",
          });
        }
        const sanitizedTarif: Record<string, number> = {
          ...(localSettings.TARIF_IURAN || {}),
        };
        let validUpdates = 0;
        for (const [k, v] of Object.entries(rawTarif)) {
          const cleanKey = String(k || "").trim().slice(0, 80);
          const num = Number(v);
          if (cleanKey && !isNaN(num) && isFinite(num) && num > 0) {
            sanitizedTarif[cleanKey] = Math.round(num);
            validUpdates++;
          }
        }
        if (validUpdates === 0) {
          return res.status(400).json({
            success: false,
            message: "Minimal satu kategori dan nominal tarif (> 0) harus valid.",
          });
        }
        localSettings.TARIF_IURAN = sanitizedTarif;
        saveSettingsState();
        recordActivityLog(user, "Keuangan", "Ubah Tarif Iuran", `Memperbarui ${validUpdates} nominal tarif iuran warga.`);

        return res.json({
          success: true,
          message: "Nominal tarif iuran berhasil diperbarui.",
          TARIF_IURAN: sanitizedTarif,
        });
      }

      // 2. USERS MANAGEMENT
      if (action === "getUsers") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus inti (Admin/Ketua/Sekretaris) yang dapat melihat daftar akun.",
          });
        }
        return res.json(localUsers.map((u) => sanitizeUser(u)));
      }

      if (action === "tambahUser") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat menambah akun pengguna.",
          });
        }
        const raw = req.body?.data || req.body || {};
        const nama = String(raw.NAMA || "").trim();
        const username = String(raw.USERNAME || "").trim();
        const password = String(raw.PASSWORD || "");
        const newRole = String(raw.ROLE || "warga").toLowerCase();

        if (!nama || username.length < 3 || password.length < 6) {
          return res.status(400).json({
            success: false,
            message: "Nama, Username (min 3 karakter), dan Password (min 6 karakter) wajib diisi.",
          });
        }

        if (
          !["admin", "ketua", "sekretaris", "bendahara", "warga"].includes(newRole)
        ) {
          return res.status(400).json({
            success: false,
            message: "Role pengguna tidak valid.",
          });
        }

        const dup = localUsers.some(
          (u) => String(u.USERNAME || "").trim().toLowerCase() === username.toLowerCase()
        );
        if (dup) {
          return res.status(409).json({
            success: false,
            message: `Username "${username}" sudah digunakan.`,
          });
        }

        const newUser = {
          ID_USER: raw.ID_USER || "U-" + Date.now(),
          NAMA: nama,
          USERNAME: username,
          PASSWORD_HASH: hashPassword(password),
          ROLE: newRole,
          STATUS: raw.STATUS || "Aktif",
        };
        localUsers.push(newUser);
        saveUsersState();
        recordActivityLog(user, "Pengaturan", "Tambah Pengguna", `Menambah akun ${newUser.USERNAME} dengan role ${newUser.ROLE}.`);

        return res.json({
          success: true,
          message: "User berhasil ditambahkan",
          data: sanitizeUser(newUser),
        });
      }

      if (action === "deleteUser") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat menghapus akun pengguna.",
          });
        }
        const idToDelete = String(req.body?.id || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({ success: false, message: "ID user wajib diisi." });
        }
        if (idToDelete === String(user.ID_USER)) {
          return res.status(400).json({
            success: false,
            message: "Tidak dapat menghapus akun yang sedang Anda gunakan.",
          });
        }
        const targetUser = localUsers.find((u) => String(u.ID_USER) === idToDelete);
        if (!targetUser) {
          return res.status(404).json({
            success: false,
            message: "Akun pengguna tidak ditemukan.",
          });
        }
        if (String(targetUser.ROLE || "").toLowerCase() === "admin") {
          const remainingAdmins = localUsers.filter(
            (u) =>
              String(u.ID_USER) !== idToDelete &&
              String(u.ROLE || "").toLowerCase() === "admin"
          );
          if (remainingAdmins.length === 0) {
            return res.status(400).json({
              success: false,
              message: "Tidak dapat menghapus akun Admin terakhir di sistem.",
            });
          }
        }
        localUsers = localUsers.filter((u) => String(u.ID_USER) !== idToDelete);
        saveUsersState();
        recordActivityLog(user, "Pengaturan", "Hapus Pengguna", `Menghapus akun pengguna ${targetUser.NAMA} (${targetUser.USERNAME}).`);
        return res.json({ success: true, message: "User berhasil dihapus." });
      }

      if (action === "updateUser") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat mengubah data akun pengguna.",
          });
        }
        const raw = req.body?.data || req.body || {};
        const targetId = String(raw.ID_USER || req.body?.id || "").trim();
        if (!targetId) {
          return res.status(400).json({ success: false, message: "ID user wajib diisi." });
        }
        const idx = localUsers.findIndex((u) => String(u.ID_USER) === targetId);
        if (idx < 0) {
          return res.status(404).json({ success: false, message: "Akun pengguna tidak ditemukan." });
        }
        const prev = localUsers[idx];
        const nextNama = raw.NAMA !== undefined ? String(raw.NAMA).trim() : prev.NAMA;
        const nextRole =
          raw.ROLE !== undefined ? String(raw.ROLE).trim().toLowerCase() : String(prev.ROLE).toLowerCase();
        const nextStatus =
          raw.STATUS !== undefined
            ? String(raw.STATUS).trim().toLowerCase() === "nonaktif"
              ? "Nonaktif"
              : "Aktif"
            : prev.STATUS;
        const nextPassword = raw.PASSWORD !== undefined ? String(raw.PASSWORD) : "";

        if (!nextNama) {
          return res.status(400).json({ success: false, message: "Nama pengguna wajib diisi." });
        }
        if (!["admin", "ketua", "sekretaris", "bendahara", "warga"].includes(nextRole)) {
          return res.status(400).json({ success: false, message: "Role pengguna tidak valid." });
        }
        if (nextPassword && nextPassword.length < 6) {
          return res.status(400).json({
            success: false,
            message: "Password baru minimal 6 karakter.",
          });
        }
        if (targetId === String(user.ID_USER) && (nextRole !== "admin" || nextStatus !== "Aktif")) {
          return res.status(400).json({
            success: false,
            message: "Tidak dapat menurunkan peran atau menonaktifkan akun Anda sendiri.",
          });
        }
        if (String(prev.ROLE).toLowerCase() === "admin" && (nextRole !== "admin" || nextStatus !== "Aktif")) {
          const otherActiveAdmins = localUsers.filter(
            (u) =>
              String(u.ID_USER) !== targetId &&
              String(u.ROLE || "").toLowerCase() === "admin" &&
              String(u.STATUS || "Aktif").toLowerCase() === "aktif"
          );
          if (otherActiveAdmins.length === 0) {
            return res.status(400).json({
              success: false,
              message: "Minimal harus ada satu akun Admin aktif di sistem.",
            });
          }
        }

        localUsers[idx] = {
          ...prev,
          NAMA: nextNama,
          ROLE: nextRole,
          STATUS: nextStatus,
          ...(nextPassword ? { PASSWORD_HASH: hashPassword(nextPassword) } : {}),
        };
        saveUsersState();
        recordActivityLog(
          user,
          "Pengaturan",
          "Ubah Pengguna",
          `Memperbarui akun ${prev.USERNAME} (Role: ${nextRole}, Status: ${nextStatus}${nextPassword ? ", Password direset" : ""}).`
        );
        return res.json({
          success: true,
          message: "Data akun pengguna berhasil diperbarui.",
          data: sanitizeUser(localUsers[idx]),
        });
      }

      if (action === "changePassword") {
        const raw = req.body?.data || req.body || {};
        const currentPassword = String(raw.currentPassword || "");
        const newPassword = String(raw.newPassword || "");
        if (!currentPassword || !newPassword) {
          return res.status(400).json({
            success: false,
            message: "Password saat ini dan password baru wajib diisi.",
          });
        }
        if (newPassword.length < 6) {
          return res.status(400).json({
            success: false,
            message: "Password baru minimal 6 karakter.",
          });
        }
        const idx = localUsers.findIndex((u) => String(u.ID_USER) === String(user.ID_USER));
        if (idx < 0) {
          return res.status(404).json({ success: false, message: "Akun tidak ditemukan." });
        }
        if (!verifyPassword(currentPassword, localUsers[idx].PASSWORD_HASH)) {
          return res.status(401).json({
            success: false,
            message: "Password saat ini tidak sesuai.",
          });
        }
        localUsers[idx].PASSWORD_HASH = hashPassword(newPassword);
        saveUsersState();
        recordActivityLog(user, "Autentikasi", "Ganti Password", `Pengguna ${user.USERNAME} memperbarui password akunnya.`);
        return res.json({
          success: true,
          message: "Password akun Anda berhasil diperbarui.",
        });
      }

      // 3. KEUANGAN PERSISTENCE
      const loadAndMergeKeuangan = async () => {
        try {
          const url = new URL(GAS_URL);
          url.searchParams.append("action", "getKeuangan");
          const gasRes = await axios.get(url.toString(), {
            timeout: 8000,
            validateStatus: () => true,
          });
          if (gasRes.status === 200 && Array.isArray(gasRes.data)) {
            const map = new Map<string, any>();
            gasRes.data.forEach((k: any) => {
              const id = String(k?.ID_TRANSAKSI || "").trim();
              if (id && !deletedKeuanganKeys.has(id)) {
                map.set(id, k);
              }
            });
            localKeuanganList.forEach((k: any) => {
              const id = String(k?.ID_TRANSAKSI || "").trim();
              if (id && !deletedKeuanganKeys.has(id)) {
                map.set(id, { ...(map.get(id) || {}), ...k });
              }
            });
            localKeuanganList = Array.from(map.values()).filter(
              (k) => !deletedKeuanganKeys.has(String(k.ID_TRANSAKSI))
            );
            saveKeuanganState();
          }
        } catch (err: any) {
          console.log("[KEUANGAN] GAS fallback using local cache:", err.message);
        }
        return localKeuanganList.filter(
          (k) => !deletedKeuanganKeys.has(String(k.ID_TRANSAKSI))
        );
      };

      if (action === "getKeuangan") {
        const list = await loadAndMergeKeuangan();
        if (OFFICER_ROLES.has(role)) {
          return res.json(list);
        }
        // Warga hanya melihat transparansi agregat kas tanpa membocorkan nama/KK tetangga
        const redactedList = list.map((tx: any) => {
          const hasResidentInfo = Boolean(tx.NO_KK || tx.SOURCE === "checklist");
          const safeUraian = hasResidentInfo
            ? tx.KATEGORI_IURAN
              ? `${tx.KATEGORI_IURAN}${tx.PERIODE_BULAN && tx.PERIODE_TAHUN ? ` (${String(tx.PERIODE_BULAN).padStart(2, "0")}/${tx.PERIODE_TAHUN})` : ""}`
              : "Pembayaran Iuran Warga RT"
            : String(tx.URAIAN || "");
          return {
            ID_TRANSAKSI: tx.ID_TRANSAKSI,
            TANGGAL: tx.TANGGAL,
            URAIAN: safeUraian,
            JENIS: tx.JENIS,
            PENERIMAAN: tx.PENERIMAAN,
            PENGELUARAN: tx.PENGELUARAN,
            SALDO: tx.SALDO,
            SALDO_BANK: tx.SALDO_BANK,
            KATEGORI_IURAN: tx.KATEGORI_IURAN,
            PERIODE_TAHUN: tx.PERIODE_TAHUN,
            PERIODE_BULAN: tx.PERIODE_BULAN,
            SOURCE: tx.SOURCE,
            MUTASI_TYPE: tx.MUTASI_TYPE,
            PEMBAYAR: "",
            DIBUAT_OLEH: "Bendahara RT",
          };
        });
        return res.json(redactedList);
      }

      if (action === "tambahKeuangan") {
        if (!KEUANGAN_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Bendahara yang dapat mencatat transaksi keuangan.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null
            ? req.body.data
            : {}),
        };
        delete payload.action;

        const penerimaan = Number(payload.PENERIMAAN || 0);
        const pengeluaran = Number(payload.PENGELUARAN || 0);
        const uraian = String(payload.URAIAN || "").trim();

        if (!uraian) {
          return res.status(400).json({
            success: false,
            message: "Uraian transaksi tidak boleh kosong.",
          });
        }
        if (
          isNaN(penerimaan) ||
          isNaN(pengeluaran) ||
          penerimaan < 0 ||
          pengeluaran < 0 ||
          (penerimaan <= 0 && pengeluaran <= 0) ||
          (penerimaan > 0 && pengeluaran > 0)
        ) {
          return res.status(400).json({
            success: false,
            message: "Nominal transaksi harus diisi lebih dari 0 pada salah satu kolom (Pemasukan atau Pengeluaran).",
          });
        }

        const rawTanggalTx = payload.TANGGAL !== undefined ? String(payload.TANGGAL).trim() : "";
        const normalizedTanggalTx = rawTanggalTx ? normalizeDateString(rawTanggalTx) : getLocalDateYMD();
        if (rawTanggalTx && !normalizedTanggalTx) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal transaksi tidak valid.",
          });
        }

        const noKK = payload.NO_KK ? String(payload.NO_KK).trim() : undefined;
        const kategoriIuran = payload.KATEGORI_IURAN
          ? String(payload.KATEGORI_IURAN).trim()
          : undefined;
        const periodeTahun = payload.PERIODE_TAHUN ? Number(payload.PERIODE_TAHUN) : undefined;
        const periodeBulan = payload.PERIODE_BULAN ? Number(payload.PERIODE_BULAN) : undefined;
        const source = payload.SOURCE ? String(payload.SOURCE).trim() : "manual";

        if (
          source === "checklist" &&
          noKK &&
          kategoriIuran &&
          periodeTahun &&
          periodeBulan &&
          periodeBulan >= 1 &&
          periodeBulan <= 12
        ) {
          const duplicate = localKeuanganList.find(
            (tx: any) =>
              !deletedKeuanganKeys.has(String(tx.ID_TRANSAKSI)) &&
              String(tx.NO_KK || "").trim() === noKK &&
              String(tx.KATEGORI_IURAN || "").trim().toLowerCase() ===
                kategoriIuran.toLowerCase() &&
              Number(tx.PERIODE_TAHUN) === periodeTahun &&
              Number(tx.PERIODE_BULAN) === periodeBulan
          );
          if (duplicate) {
            return res.status(409).json({
              success: false,
              message: `Iuran ${kategoriIuran} bulan tersebut untuk KK ini sudah tercatat lunas.`,
              data: duplicate,
            });
          }
        }

        const mutasiType =
          payload.MUTASI_TYPE === "setor_bank" || payload.MUTASI_TYPE === "tarik_bank"
            ? String(payload.MUTASI_TYPE)
            : undefined;

        const newTx = {
          ID_TRANSAKSI: payload.ID_TRANSAKSI || "TX-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          TANGGAL: normalizedTanggalTx,
          URAIAN: uraian,
          JENIS: payload.JENIS || (penerimaan > 0 ? "Pemasukan" : "Pengeluaran"),
          PENERIMAAN: penerimaan,
          PENGELUARAN: pengeluaran,
          SALDO: Number(payload.SALDO || 0),
          SALDO_BANK: Number(payload.SALDO_BANK || 0),
          DIBUAT_OLEH: payload.DIBUAT_OLEH || user.NAMA || "Bendahara",
          PEMBAYAR: payload.PEMBAYAR ? String(payload.PEMBAYAR).trim() : "",
          ...(noKK ? { NO_KK: noKK } : {}),
          ...(kategoriIuran ? { KATEGORI_IURAN: kategoriIuran } : {}),
          ...(periodeTahun && !isNaN(periodeTahun) ? { PERIODE_TAHUN: periodeTahun } : {}),
          ...(periodeBulan && periodeBulan >= 1 && periodeBulan <= 12
            ? { PERIODE_BULAN: periodeBulan }
            : {}),
          SOURCE: source,
          ...(mutasiType ? { MUTASI_TYPE: mutasiType } : {}),
        };

        localKeuanganList.push(newTx);
        saveKeuanganState();
        recordActivityLog(user, "Keuangan", "Catat Transaksi", `${newTx.JENIS}: ${newTx.URAIAN} (${formatRupiahServer(newTx.PENERIMAAN || newTx.PENGELUARAN)}).`);

        syncWithGasAsync("tambahKeuangan", { action: "tambahKeuangan", data: newTx });

        return res.json({
          success: true,
          message: "Transaksi keuangan berhasil dicatat.",
          data: newTx,
        });
      }

      if (action === "deleteKeuangan") {
        if (!KEUANGAN_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Bendahara yang dapat membatalkan atau menghapus transaksi keuangan.",
          });
        }
        const txId = String(req.body?.id || req.body?.ID_TRANSAKSI || "").trim();
        if (!txId) {
          return res.status(400).json({
            success: false,
            message: "ID transaksi diperlukan.",
          });
        }

        deletedKeuanganKeys.add(txId);
        const prevLen = localKeuanganList.length;
        localKeuanganList = localKeuanganList.filter(
          (tx: any) => String(tx.ID_TRANSAKSI || "").trim() !== txId
        );
        saveKeuanganState();
        recordActivityLog(user, "Keuangan", "Hapus Transaksi", `Menghapus/membatalkan transaksi kas ID ${txId}.`);

        syncWithGasAsync("deleteKeuangan", { action: "deleteKeuangan", id: txId });

        return res.json({
          success: true,
          removed: localKeuanganList.length < prevLen,
          message: "Transaksi berhasil dibatalkan/dihapus dari buku kas.",
        });
      }

      // 4. REMINDER IURAN WA
      if (action === "kirimPengingatIuran") {
        if (!KEUANGAN_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Bendahara yang dapat mengirim pengingat iuran.",
          });
        }

        const targets = req.body.targets || req.body.target;
        const message = req.body.message;
        const bulan = req.body.bulan || "bulan berjalan";
        const nominal = req.body.nominal || "Rp 40.000";
        const targetList = Array.isArray(targets) ? targets : targets ? [targets] : [];

        const queuedJobs: any[] = [];
        for (const t of targetList) {
          const targetPhone = formatIndonesianPhone(
            typeof t === "string"
              ? t
              : t.HP_WHATSAPP || t.NOMOR_HP || t.phone || t.target || ""
          );
          const recipientName =
            typeof t === "object" && t.NAMA_LENGKAP
              ? t.NAMA_LENGKAP
              : t?.nama || "Warga RT";
          if (!isValidPhoneDigits(targetPhone)) continue;

          const rekeningDisplay =
            String(localSettings.REKENING_RT || "").trim() ||
            `Hubungi Bendahara RT (${localSettings.BENDAHARA || "Bendahara RT"})`;

          const sapaanWaktu = getTimeBasedGreetingServer(localSettings);
          const greetingLine = renderWhatsAppPersonalGreetingServer(localSettings, recipientName);
          let personalizedMsg = String(message || "").trim();
          if (!personalizedMsg) {
            personalizedMsg =
              `📢 *PENGINGAT IURAN KAS & SAMPAH RT ${localSettings.RT || "004"} / RW ${localSettings.RW || "003"}*\n\n` +
              `${greetingLine}\n` +
              `Kami menginformasikan pembayaran iuran bulanan RT periode *${bulan}* sebesar *${nominal}*.\n\n` +
              (localSettings.REKENING_RT
                ? `Pembayaran dapat ditransfer ke rekening RT:\n*${localSettings.REKENING_RT}*\n\n`
                : "") +
              `Atau dibayarkan langsung kepada Bendahara RT (${localSettings.BENDAHARA || "Bendahara RT"}).\n` +
              `_Abaikan pesan ini apabila Bapak/Ibu telah melakukan pembayaran. Terima kasih atas partisipasinya._`;
          } else {
            personalizedMsg = replaceMessageVariables(personalizedMsg, {
              sapaan_waktu: sapaanWaktu,
              sapaan: sapaanWaktu,
              nama: recipientName,
              nama_warga: recipientName,
              bulan,
              nominal,
              rt: localSettings.RT || "004",
              rw: localSettings.RW || "003",
              rekening: rekeningDisplay,
              rekening_rt: rekeningDisplay,
            });
          }

          const job = enqueueMessage(
            targetPhone,
            recipientName,
            personalizedMsg,
            "pengingat_iuran"
          );
          if (job) queuedJobs.push(job);
        }

        if (queuedJobs.length > 0) {
          recordActivityLog(user, "WhatsApp", "Pengingat Iuran", `Menjadwalkan pengingat iuran periode ${bulan} ke ${queuedJobs.length} warga.`);
        }

        return res.json({
          success: true,
          count: queuedJobs.length,
          message: `Berhasil menjadwalkan pengingat iuran ke ${queuedJobs.length} warga via WhatsApp Fonnte.`,
        });
      }

      // 5. PENGADUAN WARGA
      if (action === "getPengaduan") {
        try {
          const url = new URL(GAS_URL);
          url.searchParams.append("action", "getPengaduan");
          const gasRes = await axios.get(url.toString(), {
            timeout: 6000,
            validateStatus: () => true,
          });
          if (gasRes.status === 200 && Array.isArray(gasRes.data)) {
            const map = new Map<string, any>();
            gasRes.data.forEach((p: any) => {
              if (p && p.ID_PENGADUAN && !deletedPengaduanKeys.has(String(p.ID_PENGADUAN))) {
                map.set(String(p.ID_PENGADUAN), p);
              }
            });
            localPengaduanList.forEach((p: any) => {
              if (p && p.ID_PENGADUAN && !deletedPengaduanKeys.has(String(p.ID_PENGADUAN))) {
                map.set(
                  String(p.ID_PENGADUAN),
                  map.has(String(p.ID_PENGADUAN))
                    ? { ...map.get(String(p.ID_PENGADUAN)), ...p }
                    : p
                );
              }
            });
            localPengaduanList = Array.from(map.values()).filter(
              (p) => !deletedPengaduanKeys.has(String(p.ID_PENGADUAN))
            );
            savePengaduanState();
          }
        } catch {}

        const clean = localPengaduanList.filter(
          (p) => !deletedPengaduanKeys.has(String(p.ID_PENGADUAN))
        );
        if (OFFICER_ROLES.has(role)) {
          return res.json(clean);
        }
        const linkedWargaId = resolveResidentLinkForUser(user);
        const scoped = clean.filter((p) => {
          if (p.USER_ID && String(p.USER_ID) === String(user.ID_USER)) return true;
          if (linkedWargaId && p.WARGA_ID && String(p.WARGA_ID) === linkedWargaId) return true;
          return false;
        });
        return res.json(scoped);
      }

      if (action === "tambahPengaduan" || action === "addPengaduan") {
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const fotoValidation = validateBase64Attachment(
          payload.FOTO || payload.FOTO_PENDUKUNG || "",
          ["image/jpeg", "image/jpg", "image/png", "image/webp"],
          8 * 1024 * 1024
        );
        if (fotoValidation.ok === false) {
          return res.status(400).json({
            success: false,
            message: fotoValidation.message,
          });
        }

        const rawTanggalPgd = payload.TANGGAL !== undefined ? String(payload.TANGGAL).trim() : "";
        const normalizedTanggalPgd = rawTanggalPgd ? normalizeDateString(rawTanggalPgd) : getLocalDateYMD();
        if (rawTanggalPgd && !normalizedTanggalPgd) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal pengaduan tidak valid.",
          });
        }

        const linkedWargaId = resolveResidentLinkForUser(user);
        const newComplaint = {
          ID_PENGADUAN: payload.ID_PENGADUAN || "PGD-" + Date.now(),
          TANGGAL: normalizedTanggalPgd,
          USER_ID: String(user.ID_USER),
          WARGA_ID: payload.WARGA_ID || linkedWargaId || "",
          NAMA_PELAPOR: payload.NAMA_PELAPOR || payload.NAMA || user.NAMA || "Warga RT",
          HP_WHATSAPP: payload.HP_WHATSAPP || payload.NO_WA || payload.hp || "",
          KATEGORI: payload.KATEGORI || payload.JENIS_PENGADUAN || "Lainnya",
          ISI_PENGADUAN: payload.ISI_PENGADUAN || payload.DESKRIPSI || "",
          LOKASI: payload.LOKASI || "",
          FOTO: fotoValidation.value,
          STATUS: "Masuk",
          TANGGAPAN: "",
          PETUGAS: "",
        };

        if (!newComplaint.ISI_PENGADUAN.trim()) {
          return res.status(400).json({
            success: false,
            message: "Deskripsi pengaduan wajib diisi.",
          });
        }

        localPengaduanList.unshift(newComplaint);
        savePengaduanState();
        recordActivityLog(user, "Pengaduan", "Pengaduan Baru", `${newComplaint.NAMA_PELAPOR} melaporkan ${newComplaint.KATEGORI}.`);

        syncWithGasAsync("tambahPengaduan", { action: "tambahPengaduan", data: newComplaint });

        const pengurusMsg =
          `📢 *PENGADUAN WARGA BARU MASUK*\n\n` +
          `*Pelapor:* ${newComplaint.NAMA_PELAPOR}\n` +
          (newComplaint.HP_WHATSAPP ? `*No. WA:* ${newComplaint.HP_WHATSAPP}\n` : "") +
          `*Jenis Pengaduan:* ${newComplaint.KATEGORI}\n` +
          (newComplaint.LOKASI ? `*Lokasi Kejadian:* ${newComplaint.LOKASI}\n` : "") +
          `*Deskripsi Pengaduan:* ${newComplaint.ISI_PENGADUAN}\n` +
          (newComplaint.FOTO ? `*Lampiran:* Foto bukti pengaduan terlampir\n` : "") +
          `\n_Mohon Pengurus RT segera meninjau dan menindaklanjuti pengaduan ini di Portal RT. Terima kasih._`;

        for (const recipient of getPengurusRTRecipients()) {
          enqueueMessage(
            recipient.phone,
            `${recipient.name} (${recipient.role})`,
            pengurusMsg,
            "notifikasi_pengaduan"
          );
        }

        const pelaporPhone = formatIndonesianPhone(newComplaint.HP_WHATSAPP);
        if (pelaporPhone) {
          const pelaporGreeting = renderWhatsAppPersonalGreetingServer(
            localSettings,
            newComplaint.NAMA_PELAPOR
          );
          const confirmMsg =
            `📢 *KONFIRMASI PENGADUAN RT*\n\n` +
            `${pelaporGreeting}\n` +
            `Pengaduan Anda telah berhasil diterima oleh sistem RT dan diteruskan ke Pengurus RT.\n\n` +
            `*Jenis Pengaduan:* ${newComplaint.KATEGORI}\n` +
            (newComplaint.LOKASI ? `*Lokasi:* ${newComplaint.LOKASI}\n` : "") +
            `*Deskripsi:* ${newComplaint.ISI_PENGADUAN}\n` +
            `*Status:* Masuk\n\n` +
            `_Anda akan menerima pembaruan otomatis via WhatsApp saat pengaduan ditindaklanjuti. Terima kasih._`;
          enqueueMessage(
            pelaporPhone,
            newComplaint.NAMA_PELAPOR,
            confirmMsg,
            "notifikasi_pengaduan"
          );
        }

        return res.json({
          success: true,
          message: "Pengaduan warga berhasil diajukan dan notifikasi telah dikirimkan!",
          data: newComplaint,
        });
      }

      if (action === "updatePengaduanStatus" || action === "updatePengaduan") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat memperbarui status pengaduan.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = payload.ID_PENGADUAN || payload.id || req.body.id;
        const idx = localPengaduanList.findIndex(
          (p) => String(p.ID_PENGADUAN) === String(id)
        );
        if (idx < 0) {
          return res.status(404).json({
            success: false,
            message: "Data pengaduan tidak ditemukan.",
          });
        }

        const sanitizedPayload = { ...payload };
        delete sanitizedPayload.action;
        delete sanitizedPayload.id;
        delete sanitizedPayload.status;
        delete sanitizedPayload.data;
        delete sanitizedPayload.ID_PENGADUAN;
        delete sanitizedPayload.USER_ID;
        delete sanitizedPayload.NOTIFY_PENGURUS;

        if (sanitizedPayload.FOTO !== undefined || sanitizedPayload.FOTO_PENDUKUNG !== undefined) {
          const rawFoto =
            sanitizedPayload.FOTO !== undefined
              ? sanitizedPayload.FOTO
              : sanitizedPayload.FOTO_PENDUKUNG;
          const fotoValidation = validateBase64Attachment(
            rawFoto || "",
            ["image/jpeg", "image/jpg", "image/png", "image/webp"],
            8 * 1024 * 1024
          );
          if (fotoValidation.ok === false) {
            return res.status(400).json({
              success: false,
              message: fotoValidation.message,
            });
          }
          sanitizedPayload.FOTO = fotoValidation.value;
          delete sanitizedPayload.FOTO_PENDUKUNG;
        }

        localPengaduanList[idx] = {
          ...localPengaduanList[idx],
          ...sanitizedPayload,
          ID_PENGADUAN: localPengaduanList[idx].ID_PENGADUAN,
          USER_ID: localPengaduanList[idx].USER_ID,
          STATUS: payload.STATUS || payload.status || localPengaduanList[idx].STATUS,
          TANGGAPAN:
            payload.TANGGAPAN !== undefined
              ? payload.TANGGAPAN
              : localPengaduanList[idx].TANGGAPAN,
          PETUGAS: payload.PETUGAS || user.NAMA || localPengaduanList[idx].PETUGAS,
        };
        const updatedRecord = localPengaduanList[idx];
        savePengaduanState();
        recordActivityLog(user, "Pengaduan", "Update Pengaduan", `Mengubah status pengaduan ${updatedRecord.ID_PENGADUAN} (${updatedRecord.NAMA_PELAPOR}) menjadi ${updatedRecord.STATUS}.`);

        syncWithGasAsync("updatePengaduan", req.body);

        let targetPhone = formatIndonesianPhone(
          payload.HP || payload.HP_WHATSAPP || updatedRecord.HP_WHATSAPP || ""
        );
        if (!targetPhone && updatedRecord.WARGA_ID) {
          const w = localWargaList.find(
            (item: any) => String(item.ID_WARGA) === String(updatedRecord.WARGA_ID)
          );
          if (w) targetPhone = formatIndonesianPhone(w.HP_WHATSAPP || w.NOMOR_HP || "");
        }

        const currentStatus = payload.STATUS || updatedRecord.STATUS || "Diproses";
        const namaPelapor = updatedRecord.NAMA_PELAPOR || "Warga";
        const greetingPelapor = renderWhatsAppPersonalGreetingServer(localSettings, namaPelapor);
        const msg =
          `📢 *STATUS PENGADUAN DIPERBARUI OLEH PENGURUS RT*\n\n` +
          `${greetingPelapor}\n` +
          `Laporan pengaduan Anda mengenai *${updatedRecord.KATEGORI || "Lingkungan"}* saat ini berstatus: *${String(currentStatus).toUpperCase()}*.\n\n` +
          (updatedRecord.TANGGAPAN ? `*Tanggapan Pengurus RT:* ${updatedRecord.TANGGAPAN}\n\n` : "") +
          (updatedRecord.PETUGAS ? `*Diproses Oleh:* ${updatedRecord.PETUGAS}\n\n` : "") +
          `_Terima kasih atas partisipasi Anda dalam menjaga kenyamanan dan ketertiban lingkungan RT._`;

        if (targetPhone) {
          enqueueMessage(targetPhone, namaPelapor, msg, "notifikasi_pengaduan");
        }

        return res.json({
          success: true,
          message: "Status pengaduan berhasil diperbarui dan notifikasi terkirim.",
          data: updatedRecord,
        });
      }

      if (action === "deletePengaduan") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat menghapus data pengaduan.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_PENGADUAN || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({
            success: false,
            message: "ID pengaduan wajib diisi.",
          });
        }
        const prevLen = localPengaduanList.length;
        deletedPengaduanKeys.add(idToDelete);
        localPengaduanList = localPengaduanList.filter(
          (p) => String(p.ID_PENGADUAN || "").trim() !== idToDelete
        );
        const removed = localPengaduanList.length < prevLen;
        if (!removed) {
          return res.status(404).json({
            success: false,
            message: "Data pengaduan tidak ditemukan.",
          });
        }
        savePengaduanState();
        recordActivityLog(user, "Pengaduan", "Hapus Pengaduan", `Menghapus data pengaduan ID ${idToDelete}.`);
        syncWithGasAsync("deletePengaduan", req.body);

        return res.json({
          success: true,
          message: "Data pengaduan berhasil dihapus oleh Admin.",
        });
      }

      // 6. PERMOHONAN PERSURATAN
      if (action === "getSurat") {
        try {
          const url = new URL(GAS_URL);
          url.searchParams.append("action", "getSurat");
          const gasRes = await axios.get(url.toString(), {
            timeout: 6000,
            validateStatus: () => true,
          });
          if (gasRes.status === 200 && Array.isArray(gasRes.data)) {
            const map = new Map<string, any>();
            gasRes.data.forEach((s: any) => {
              if (s && s.ID_SURAT && !deletedSuratKeys.has(String(s.ID_SURAT))) {
                map.set(String(s.ID_SURAT), s);
              }
            });
            localSuratList.forEach((s: any) => {
              if (s && s.ID_SURAT && !deletedSuratKeys.has(String(s.ID_SURAT))) {
                map.set(
                  String(s.ID_SURAT),
                  map.has(String(s.ID_SURAT))
                    ? { ...map.get(String(s.ID_SURAT)), ...s }
                    : s
                );
              }
            });
            localSuratList = Array.from(map.values()).filter(
              (s) => !deletedSuratKeys.has(String(s.ID_SURAT))
            );
            saveSuratState();
          }
        } catch {}

        const clean = localSuratList.filter(
          (s) => !deletedSuratKeys.has(String(s.ID_SURAT))
        );
        if (OFFICER_ROLES.has(role)) {
          return res.json(clean);
        }
        const linkedWargaId = resolveResidentLinkForUser(user);
        const uname = String(user.USERNAME || "").trim();
        const isNikUser = /^\d{16}$/.test(uname);
        const scoped = clean.filter((s) => {
          if (s.USER_ID && String(s.USER_ID) === String(user.ID_USER)) return true;
          if (linkedWargaId && s.WARGA_ID && String(s.WARGA_ID) === linkedWargaId) return true;
          if (isNikUser && s.NIK && String(s.NIK).trim() === uname) return true;
          return false;
        });
        return res.json(scoped);
      }

      if (action === "tambahSurat" || action === "addSurat") {
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const docValidation = validateBase64Attachment(
          payload.DOKUMEN_PENDUKUNG || "",
          ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"],
          8 * 1024 * 1024
        );
        if (docValidation.ok === false) {
          return res.status(400).json({
            success: false,
            message: docValidation.message,
          });
        }

        const rawTanggalSurat = payload.TANGGAL !== undefined ? String(payload.TANGGAL).trim() : "";
        const normalizedTanggalSurat = rawTanggalSurat ? normalizeDateString(rawTanggalSurat) : getLocalDateYMD();
        if (rawTanggalSurat && !normalizedTanggalSurat) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal pengajuan surat tidak valid.",
          });
        }

        const linkedWargaId = resolveResidentLinkForUser(user);
        const namaPemohon =
          payload.NAMA_PEMOHON || payload.NAMA_LENGKAP || payload.nama || user.NAMA || "Warga RT";

        const newSurat = {
          ID_SURAT: payload.ID_SURAT || "SRT-" + Date.now(),
          NOMOR_SURAT:
            payload.NOMOR_SURAT ||
            `SRT/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`,
          TANGGAL: normalizedTanggalSurat,
          USER_ID: String(user.ID_USER),
          WARGA_ID: payload.WARGA_ID || linkedWargaId || "",
          JENIS_SURAT: payload.JENIS_SURAT || payload.jenis || "Surat Pengantar KTP",
          NAMA_PEMOHON: namaPemohon,
          NAMA_LENGKAP: namaPemohon,
          NIK: payload.NIK || payload.nik || "",
          NOMOR_KK: payload.NOMOR_KK || payload.nomorKK || payload.noKK || "",
          JENIS_KELAMIN: payload.JENIS_KELAMIN || payload.jenisKelamin || "",
          TEMPAT_LAHIR: payload.TEMPAT_LAHIR || payload.tempatLahir || "",
          TANGGAL_LAHIR: payload.TANGGAL_LAHIR || payload.tanggalLahir || "",
          KEWARGANEGARAAN: payload.KEWARGANEGARAAN || "WNI",
          AGAMA: payload.AGAMA || payload.agama || "",
          STATUS_PERKAWINAN: payload.STATUS_PERKAWINAN || payload.statusPerkawinan || "",
          PEKERJAAN: payload.PEKERJAAN || payload.pekerjaan || "",
          ALAMAT: payload.ALAMAT || payload.alamat || "",
          RT: payload.RT || localSettings.RT || "004",
          RW: payload.RW || localSettings.RW || "003",
          KELURAHAN_DESA: payload.KELURAHAN_DESA || localSettings.KELURAHAN_DESA || "",
          KECAMATAN: payload.KECAMATAN || localSettings.KECAMATAN || "",
          KABUPATEN_KOTA: payload.KABUPATEN_KOTA || localSettings.KABUPATEN_KOTA || "",
          HP_WHATSAPP: payload.HP_WHATSAPP || payload.NO_WA || payload.hp || "",
          NO_WA: payload.HP_WHATSAPP || payload.NO_WA || payload.hp || "",
          KEPERLUAN: payload.KEPERLUAN || payload.keperluan || "",
          BERLAKU_MULAI: payload.BERLAKU_MULAI || "",
          BERLAKU_SAMPAI: payload.BERLAKU_SAMPAI || "",
          KETERANGAN_LAIN: payload.KETERANGAN_LAIN || "",
          KETERANGAN_TAMBAHAN: payload.KETERANGAN_TAMBAHAN || "",
          DOKUMEN_PENDUKUNG: docValidation.value,
          DOKUMEN_NAMA: payload.DOKUMEN_NAMA || "",
          STATUS: "Proses",
          CATATAN: "",
          ALASAN: "",
          PETUGAS: "",
        };

        if (!String(newSurat.KEPERLUAN || "").trim()) {
          return res.status(400).json({
            success: false,
            message: "Keperluan surat wajib diisi.",
          });
        }

        localSuratList.unshift(newSurat);
        saveSuratState();
        recordActivityLog(user, "Persuratan", "Ajukan Surat", `${newSurat.NAMA_PEMOHON} mengajukan ${newSurat.JENIS_SURAT} (${newSurat.NOMOR_SURAT}).`);

        syncWithGasAsync("tambahSurat", { action: "tambahSurat", data: newSurat });

        const pengurusMsg =
          `📄 *PENGAJUAN PERMOHONAN SURAT BARU*\n\n` +
          `*Jenis Surat:* ${newSurat.JENIS_SURAT}\n` +
          `*Nama Pemohon:* ${newSurat.NAMA_PEMOHON}\n` +
          (newSurat.NIK ? `*NIK:* ${newSurat.NIK}\n` : "") +
          (newSurat.HP_WHATSAPP ? `*No. WA:* ${newSurat.HP_WHATSAPP}\n` : "") +
          `*No. Pengajuan:* ${newSurat.NOMOR_SURAT}\n` +
          `*Keperluan/Perihal:* ${newSurat.KEPERLUAN}\n` +
          (newSurat.KETERANGAN_TAMBAHAN ? `*Keterangan Tambahan:* ${newSurat.KETERANGAN_TAMBAHAN}\n` : "") +
          (newSurat.DOKUMEN_PENDUKUNG ? `*Dokumen Pendukung:* Berkas terlampir\n` : "") +
          `\n_Mohon Pengurus RT (Ketua RT, Sekretaris) dapat memverifikasi dan memproses surat di Portal RT._`;

        for (const recipient of getPengurusRTRecipients()) {
          enqueueMessage(
            recipient.phone,
            `${recipient.name} (${recipient.role})`,
            pengurusMsg,
            "notifikasi_surat"
          );
        }

        const pemohonPhone = formatIndonesianPhone(newSurat.HP_WHATSAPP);
        if (pemohonPhone) {
          const pemohonGreeting = renderWhatsAppPersonalGreetingServer(
            localSettings,
            newSurat.NAMA_PEMOHON
          );
          const pemohonMsg =
            `📄 *KONFIRMASI PERMOHONAN SURAT RT*\n\n` +
            `${pemohonGreeting}\n` +
            `Permohonan surat *${newSurat.JENIS_SURAT}* Anda telah berhasil diajukan dan sedang diproses oleh Pengurus RT.\n\n` +
            `*No. Pengajuan:* ${newSurat.NOMOR_SURAT}\n` +
            (newSurat.NIK ? `*NIK:* ${newSurat.NIK}\n` : "") +
            `*Keperluan:* ${newSurat.KEPERLUAN}\n` +
            `*Status:* Proses (Menunggu Verifikasi Pengurus)\n\n` +
            `_Anda akan menerima pembaruan otomatis via WhatsApp saat surat selesai diproses atau siap diambil. Terima kasih._`;
          enqueueMessage(pemohonPhone, newSurat.NAMA_PEMOHON, pemohonMsg, "notifikasi_surat");
        }

        return res.json({
          success: true,
          message: "Permohonan surat berhasil diajukan dan notifikasi telah dikirimkan!",
          data: newSurat,
        });
      }

      if (action === "updateSuratStatus" || action === "updateSurat") {
        if (!SURAT_MANAGER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat memproses status surat.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = payload.ID_SURAT || payload.id || req.body.id;
        const idx = localSuratList.findIndex((s) => String(s.ID_SURAT) === String(id));
        if (idx < 0) {
          return res.status(404).json({
            success: false,
            message: "Permohonan surat tidak ditemukan.",
          });
        }

        const sanitizedPayload = { ...payload };
        delete sanitizedPayload.action;
        delete sanitizedPayload.id;
        delete sanitizedPayload.status;
        delete sanitizedPayload.data;
        delete sanitizedPayload.ID_SURAT;
        delete sanitizedPayload.USER_ID;
        delete sanitizedPayload.NOTIFY_PENGURUS;

        if (sanitizedPayload.DOKUMEN_PENDUKUNG !== undefined) {
          const docValidation = validateBase64Attachment(
            sanitizedPayload.DOKUMEN_PENDUKUNG || "",
            ["image/jpeg", "image/jpg", "image/png", "image/webp", "application/pdf"],
            8 * 1024 * 1024
          );
          if (docValidation.ok === false) {
            return res.status(400).json({
              success: false,
              message: docValidation.message,
            });
          }
          sanitizedPayload.DOKUMEN_PENDUKUNG = docValidation.value;
        }

        localSuratList[idx] = {
          ...localSuratList[idx],
          ...sanitizedPayload,
          ID_SURAT: localSuratList[idx].ID_SURAT,
          USER_ID: localSuratList[idx].USER_ID,
          STATUS: payload.STATUS || payload.status || localSuratList[idx].STATUS,
          CATATAN:
            payload.CATATAN !== undefined ? payload.CATATAN : localSuratList[idx].CATATAN,
          ALASAN:
            payload.ALASAN !== undefined ? payload.ALASAN : localSuratList[idx].ALASAN,
          PETUGAS: payload.PETUGAS || user.NAMA || localSuratList[idx].PETUGAS,
          NOMOR_SURAT: payload.NOMOR_SURAT || localSuratList[idx].NOMOR_SURAT,
        };
        const updatedSurat = localSuratList[idx];
        saveSuratState();
        recordActivityLog(user, "Persuratan", "Update Surat", `Mengubah status surat ${updatedSurat.NOMOR_SURAT || updatedSurat.ID_SURAT} (${updatedSurat.NAMA_PEMOHON}) menjadi ${updatedSurat.STATUS}.`);

        syncWithGasAsync("updateSurat", req.body);

        let pemohonPhone = formatIndonesianPhone(
          payload.HP_WHATSAPP || payload.HP || updatedSurat.HP_WHATSAPP || ""
        );
        if (!pemohonPhone && updatedSurat.WARGA_ID) {
          const w = localWargaList.find(
            (item: any) => String(item.ID_WARGA) === String(updatedSurat.WARGA_ID)
          );
          if (w) pemohonPhone = formatIndonesianPhone(w.HP_WHATSAPP || w.NOMOR_HP || "");
        }

        const currentStatus = payload.STATUS || updatedSurat.STATUS || "Selesai";
        const namaPemohon = updatedSurat.NAMA_PEMOHON || updatedSurat.NAMA_LENGKAP || "Warga";
        const greetingPemohon = renderWhatsAppPersonalGreetingServer(localSettings, namaPemohon);
        if (pemohonPhone) {
          let statusMsg = "";
          if (currentStatus === "Selesai") {
            statusMsg =
              `✅ *SURAT ANDA TELAH SELESAI*\n\n` +
              `${greetingPemohon}\n` +
              `Pengajuan surat *${updatedSurat.JENIS_SURAT || "Pengantar"}* (${updatedSurat.NOMOR_SURAT || ""}) telah *DISETUJUI & SELESAI* diproses oleh Pengurus RT.\n\n` +
              `Silakan unduh dokumen surat melalui Portal Warga RT atau hubungi Sekretariat RT untuk pengambilan berkas fisik.\n\n` +
              `_Terima kasih atas kerja samanya._`;
          } else if (currentStatus === "Ditolak") {
            statusMsg =
              `⚠️ *PENGAJUAN SURAT BELUM DAPAT DISETUJUI*\n\n` +
              `${greetingPemohon}\n` +
              `Mohon maaf, pengajuan surat *${updatedSurat.JENIS_SURAT || "Pengantar"}* Anda belum dapat disetujui.\n` +
              (updatedSurat.ALASAN || updatedSurat.CATATAN
                ? `*Catatan/Alasan:* ${updatedSurat.ALASAN || updatedSurat.CATATAN}\n\n`
                : "") +
              `_Silakan hubungi Pengurus RT (Ketua / Sekretaris) untuk melengkapi persyaratan berkas yang dibutuhkan._`;
          } else if (currentStatus === "Proses" || currentStatus === "Diproses") {
            statusMsg =
              `⏳ *PENGAJUAN SURAT SEDANG DIPROSES*\n\n` +
              `${greetingPemohon}\n` +
              `Pengajuan surat *${updatedSurat.JENIS_SURAT || "Pengantar"}* (${updatedSurat.NOMOR_SURAT || ""}) saat ini sedang dalam proses verifikasi oleh Pengurus RT.\n\n` +
              `_Pemberitahuan berikutnya akan dikirimkan otomatis setelah surat selesai._`;
          }

          if (statusMsg) {
            enqueueMessage(pemohonPhone, namaPemohon, statusMsg, "notifikasi_surat");
          }
        }

        return res.json({
          success: true,
          message: "Status surat berhasil diperbarui dan notifikasi terkirim.",
          data: updatedSurat,
        });
      }

      if (action === "deleteSurat") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat menghapus permohonan surat.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_SURAT || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({
            success: false,
            message: "ID permohonan surat wajib diisi.",
          });
        }
        const prevLen = localSuratList.length;
        deletedSuratKeys.add(idToDelete);
        localSuratList = localSuratList.filter(
          (s) => String(s.ID_SURAT || "").trim() !== idToDelete
        );
        const removed = localSuratList.length < prevLen;
        if (!removed) {
          return res.status(404).json({
            success: false,
            message: "Data permohonan surat tidak ditemukan.",
          });
        }
        saveSuratState();
        recordActivityLog(user, "Persuratan", "Hapus Surat", `Menghapus permohonan surat ID ${idToDelete}.`);

        syncWithGasAsync("deleteSurat", req.body);

        return res.json({
          success: true,
          message: "Data permohonan surat berhasil dihapus oleh Admin.",
        });
      }

      // 7. WARGA & DASHBOARD STATS
      const loadAllWarga = async (): Promise<any[]> => {
        if (isWargaReset) {
          return deduplicateWarga(localWargaList);
        }
        const now = Date.now();
        if (wargaCache && now - wargaCache.timestamp < WARGA_CACHE_TTL) {
          return wargaCache.data;
        }
        try {
          const url = new URL(GAS_URL);
          url.searchParams.append("action", "getWarga");
          const gasRes = await axios.get(url.toString(), {
            timeout: 20000,
            validateStatus: () => true,
          });
          if (gasRes.status === 200 && Array.isArray(gasRes.data)) {
            const localById = new Map<string, any>();
            const localByNik = new Map<string, any>();
            localWargaList.forEach((w: any) => {
              if (w.ID_WARGA) localById.set(String(w.ID_WARGA).trim(), w);
              if (w.NIK) localByNik.set(String(w.NIK).trim(), w);
            });

            const matchedLocalIds = new Set<string>();
            const mergedGas = gasRes.data
              .filter((g: any) => {
                const id = String(g.ID_WARGA || "").trim();
                const nik = String(g.NIK || "").trim();
                if (id && deletedWargaKeys.has(id)) return false;
                if (nik && deletedWargaKeys.has(nik)) return false;
                if (isTestWarga(g)) return false;
                return true;
              })
              .map((g: any) => {
                const id = String(g.ID_WARGA || "").trim();
                const nik = String(g.NIK || "").trim();
                if (id && localById.has(id)) {
                  matchedLocalIds.add(id);
                  return { ...g, ...localById.get(id) };
                }
                if (nik && localByNik.has(nik)) {
                  const localItem = localByNik.get(nik);
                  if (localItem.ID_WARGA) matchedLocalIds.add(String(localItem.ID_WARGA).trim());
                  return { ...g, ...localItem };
                }
                return g;
              });

            const extraLocal = localWargaList.filter((l: any) => {
              const id = String(l.ID_WARGA || "").trim();
              const nik = String(l.NIK || "").trim();
              if (id && deletedWargaKeys.has(id)) return false;
              if (nik && deletedWargaKeys.has(nik)) return false;
              if (isTestWarga(l)) return false;
              if (id && matchedLocalIds.has(id)) return false;
              if (
                nik &&
                localByNik.has(nik) &&
                matchedLocalIds.has(String(localByNik.get(nik)?.ID_WARGA || "").trim())
              ) {
                return false;
              }
              return true;
            });

            const deduped = deduplicateWarga([...mergedGas, ...extraLocal]).filter(
              (w: any) => !isTestWarga(w)
            );
            wargaCache = { data: deduped, timestamp: now };
            if (deduped.length > 0) {
              localWargaList = deduped;
              saveState();
            }
            return deduped;
          }
        } catch (gasErr: any) {
          console.warn("[PROXY] getWarga GAS fallback:", gasErr.message);
        }

        return deduplicateWarga(
          localWargaList.filter((w: any) => {
            const id = String(w.ID_WARGA || "").trim();
            const nik = String(w.NIK || "").trim();
            if (id && deletedWargaKeys.has(id)) return false;
            if (nik && deletedWargaKeys.has(nik)) return false;
            if (isTestWarga(w)) return false;
            return true;
          })
        );
      };

      if (action === "getDashboardStats") {
        const [allWarga, keuanganList] = await Promise.all([
          loadAllWarga(),
          loadAndMergeKeuangan(),
        ]);

        const activeWarga = allWarga.filter((w: any) => {
          const ket = String(w.KETERANGAN || "").toLowerCase().trim();
          const tgl = String(w.KETERANGAN_TINGGAL || "").toLowerCase().trim();
          return ket !== "meninggal dunia" && ket !== "pindah" && tgl !== "pindah";
        });

        const isMale = (w: any) => {
          const jk = String(w.JENIS_KELAMIN || "").toLowerCase().trim();
          return jk === "laki-laki" || jk === "l" || jk === "laki" || jk.startsWith("laki");
        };
        const isFemale = (w: any) => {
          const jk = String(w.JENIS_KELAMIN || "").toLowerCase().trim();
          return jk === "perempuan" || jk === "p" || jk.startsWith("peremp");
        };

        const laki = activeWarga.filter(isMale).length;
        const perempuan = activeWarga.filter(isFemale).length;
        const uniqueKKs = new Set(
          activeWarga
            .map((w: any) => String(w.NOMOR_KK || "").trim())
            .filter(Boolean)
        ).size;

        const ageGroups = [
          { name: "Balita", range: "0-5", min: 0, max: 5, laki: 0, perempuan: 0, jumlah: 0 },
          { name: "Anak", range: "6-13", min: 6, max: 13, laki: 0, perempuan: 0, jumlah: 0 },
          { name: "Remaja", range: "14-25", min: 14, max: 25, laki: 0, perempuan: 0, jumlah: 0 },
          { name: "Dewasa", range: "26-40", min: 26, max: 40, laki: 0, perempuan: 0, jumlah: 0 },
          { name: "Orang Tua", range: "41-60", min: 41, max: 60, laki: 0, perempuan: 0, jumlah: 0 },
          { name: "Lansia", range: "61 ke atas", min: 61, max: 150, laki: 0, perempuan: 0, jumlah: 0 },
        ];

        let missingBirthDateCount = 0;
        const religionCounts: Record<string, number> = {};
        const statusWargaCounts: Record<string, number> = {
          Asli: 0,
          Pendatang: 0,
          "Belum Diisi": 0,
        };
        const hunianCounts: Record<string, number> = {};

        for (const w of activeWarga) {
          const age = calculateAgeFromDate(w.TANGGAL_LAHIR);
          if (age === null) {
            missingBirthDateCount++;
          } else {
            const grp = ageGroups.find((g) => age >= g.min && age <= g.max);
            if (grp) {
              grp.jumlah++;
              if (isMale(w)) grp.laki++;
              else if (isFemale(w)) grp.perempuan++;
            }
          }

          const rawAgama = String(w.AGAMA || "").trim();
          const normAgama = rawAgama
            ? rawAgama.charAt(0).toUpperCase() + rawAgama.slice(1).toLowerCase()
            : "Belum Diisi";
          religionCounts[normAgama] = (religionCounts[normAgama] || 0) + 1;

          const sw = String(w.STATUS_WARGA || "").trim().toLowerCase();
          if (sw === "asli") statusWargaCounts.Asli++;
          else if (sw === "pendatang") statusWargaCounts.Pendatang++;
          else statusWargaCounts["Belum Diisi"]++;

          const hunian = String(w.STATUS_RUMAH || "").trim() || "Belum Diisi";
          hunianCounts[hunian] = (hunianCounts[hunian] || 0) + 1;
        }

        let totalMasuk = 0;
        let totalKeluar = 0;
        let saldoKas = 0;
        let saldoBank = 0;
        let iuranBulanIni = 0;

        const todayLocal = getLocalDateYMD();
        const [curYearStr, curMonthStr] = todayLocal.split("-");
        const curMonth = Math.max(0, Number(curMonthStr) - 1);
        const curYear = Number(curYearStr);

        const monthlyMap: Record<string, { label: string; pemasukan: number; pengeluaran: number }> = {};
        for (let i = 5; i >= 0; i--) {
          const d = new Date(curYear, curMonth - i, 1);
          const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
          const label = d.toLocaleDateString("id-ID", { month: "short", year: "2-digit" });
          monthlyMap[key] = { label, pemasukan: 0, pengeluaran: 0 };
        }

        for (const k of keuanganList) {
          const p = Number(k.PENERIMAAN || 0);
          const e = Number(k.PENGELUARAN || 0);
          const u = String(k.URAIAN || "").toLowerCase().trim();
          const mutasiType = String(k.MUTASI_TYPE || "").toLowerCase().trim();

          const isSetorBank =
            mutasiType === "setor_bank" ||
            u.startsWith("setor bank") ||
            u === "setor ke bank";
          const isTarikBank =
            mutasiType === "tarik_bank" ||
            u.startsWith("tarik bank") ||
            u === "tarik dari bank";

          if (isSetorBank) {
            const nominal = e || p;
            saldoBank += nominal;
            saldoKas -= nominal;
          } else if (isTarikBank) {
            const nominal = p || e;
            saldoBank -= nominal;
            saldoKas += nominal;
          } else {
            totalMasuk += p;
            totalKeluar += e;
            saldoKas += p - e;
          }

          const normDate = normalizeDateString(k.TANGGAL);
          if (normDate && !isSetorBank && !isTarikBank) {
            const txDate = new Date(normDate + "T00:00:00");
            if (!isNaN(txDate.getTime())) {
              const ymKey = `${txDate.getFullYear()}-${String(txDate.getMonth() + 1).padStart(2, "0")}`;
              if (monthlyMap[ymKey]) {
                monthlyMap[ymKey].pemasukan += p;
                monthlyMap[ymKey].pengeluaran += e;
              }
              if (
                txDate.getMonth() === curMonth &&
                txDate.getFullYear() === curYear &&
                (u.includes("iuran") || u.includes("kas"))
              ) {
                iuranBulanIni += p;
              }
            }
          }
        }

        const safeRecentTx = [...keuanganList]
          .sort((a, b) => String(b.TANGGAL || "").localeCompare(String(a.TANGGAL || "")))
          .slice(0, 6)
          .map((t) => ({
            ID_TRANSAKSI: t.ID_TRANSAKSI,
            TANGGAL: t.TANGGAL,
            URAIAN: t.URAIAN,
            JENIS: t.JENIS,
            PENERIMAAN: t.PENERIMAAN,
            PENGELUARAN: t.PENGELUARAN,
          }));

        return res.json({
          success: true,
          stats: {
            totalWarga: activeWarga.length,
            totalKK: uniqueKKs,
            laki,
            perempuan,
            missingBirthDateCount,
            usiaStats: ageGroups.map(({ name, range, laki: l, perempuan: p, jumlah }) => ({
              name,
              range,
              laki: l,
              perempuan: p,
              jumlah,
            })),
            agamaStats: Object.entries(religionCounts)
              .map(([name, value]) => ({ name, value }))
              .sort((a, b) => b.value - a.value),
            statusStats: Object.entries(statusWargaCounts).map(([name, value]) => ({
              name,
              value,
            })),
            hunianStats: Object.entries(hunianCounts).map(([name, value]) => ({
              name,
              value,
            })),
            keuangan: {
              totalMasuk,
              totalKeluar,
              saldoKasTunai: saldoKas,
              saldoBank,
              totalSaldo: saldoKas + saldoBank,
              iuranBulanIni,
              monthlyChart: Object.values(monthlyMap),
              recentTransactions: safeRecentTx,
            },
          },
        });
      }

      if (action === "resetWarga") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang berhak mereset database warga.",
          });
        }
        isWargaReset = true;
        localWargaList = [];
        invalidateWargaCache();
        saveState();
        recordActivityLog(user, "Data Warga", "Reset Database Warga", "Mereset seluruh database warga.");

        syncWithGasAsync("resetWarga", req.body);

        return res.json({ success: true, message: "Semua data warga berhasil direset." });
      }

      if (action === "importWarga" || action === "batchTambahWarga") {
        if (!WARGA_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengimport data warga.",
          });
        }

        const rawItems = req.body.items || req.body.data || [];
        const items = Array.isArray(rawItems) ? rawItems : [];
        if (items.length === 0) {
          return res.status(400).json({
            success: false,
            message: "Tidak ada data warga yang dikirim untuk diimport.",
          });
        }
        if (items.length > 2000) {
          return res.status(400).json({
            success: false,
            message: "Maksimal 2000 baris data warga dalam satu kali import.",
          });
        }

        const validItems: any[] = [];
        let skippedCount = 0;
        items.forEach((it: any, pIdx: number) => {
          if (!it || typeof it !== "object") {
            skippedCount++;
            return;
          }
          const cleanNik = String(it.NIK || "").trim();
          const cleanName = String(it.NAMA_LENGKAP || "").trim();
          if (!/^\d{16}$/.test(cleanNik) || !cleanName) {
            skippedCount++;
            return;
          }
          validItems.push({
            ...it,
            NIK: cleanNik,
            NAMA_LENGKAP: cleanName,
            ID_WARGA:
              it.ID_WARGA || "IMP-" + Math.random().toString(36).substring(2, 10) + "-" + pIdx,
            TANGGAL_LAHIR: normalizeDateString(it.TANGGAL_LAHIR) || it.TANGGAL_LAHIR || "",
            STATUS_WARGA: it.STATUS_WARGA || "Asli",
            KETERANGAN: it.KETERANGAN || "Umum",
            KETERANGAN_TINGGAL: it.KETERANGAN_TINGGAL || "Mukim",
            CREATED_AT: it.CREATED_AT || new Date().toISOString(),
          });
        });

        if (validItems.length === 0) {
          return res.status(400).json({
            success: false,
            message: "Tidak ada data valid untuk diimport (setiap baris wajib memiliki NIK 16 digit dan Nama Lengkap).",
          });
        }

        isWargaReset = false;
        invalidateWargaCache();

        const preparedItems = validItems;

        const existingMap = new Map<string, number>();
        localWargaList.forEach((w: any, idx: number) => {
          if (w.NIK) existingMap.set(String(w.NIK).trim(), idx);
          else if (w.ID_WARGA) existingMap.set(String(w.ID_WARGA).trim(), idx);
        });

        for (const item of preparedItems) {
          const nikKey = item.NIK ? String(item.NIK).trim() : "";
          const idKey = item.ID_WARGA ? String(item.ID_WARGA).trim() : "";
          const targetKey = nikKey || idKey;

          if (targetKey && existingMap.has(targetKey)) {
            const existingIdx = existingMap.get(targetKey)!;
            localWargaList[existingIdx] = { ...localWargaList[existingIdx], ...item };
          } else {
            localWargaList.push(item);
            if (targetKey) existingMap.set(targetKey, localWargaList.length - 1);
          }
        }
        saveState();
        recordActivityLog(user, "Data Warga", "Import Warga", `Mengimport ${preparedItems.length} data warga ke sistem.`);

        for (const citizen of preparedItems) {
          syncWithGasAsync("tambahWarga", { action: "tambahWarga", data: citizen });
        }

        return res.json({
          success: true,
          count: preparedItems.length,
          skippedCount,
          message:
            skippedCount > 0
              ? `Berhasil mengimport ${preparedItems.length} data warga (${skippedCount} baris tidak valid dilewati).`
              : `Berhasil mengimport ${preparedItems.length} data warga ke sistem!`,
        });
      }

      if (action === "getWarga") {
        const list = await loadAllWarga();
        if (OFFICER_ROLES.has(role)) {
          return res.json(list);
        }
        const linkedWargaId = resolveResidentLinkForUser(user);
        const uname = String(user.USERNAME || "").trim();
        const isNikUser = /^\d{16}$/.test(uname);
        const ownRecords = list.filter((w: any) => {
          if (linkedWargaId && String(w.ID_WARGA || "") === linkedWargaId) return true;
          if (isNikUser && String(w.NIK || "").trim() === uname) return true;
          return false;
        });
        return res.json(ownRecords);
      }

      if (action === "tambahWarga" && req.body.data) {
        if (!WARGA_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat menambah data warga.",
          });
        }
        invalidateWargaCache();
        const citizenNik = String(req.body.data.NIK || "").trim();
        if (!citizenNik || !/^\d{16}$/.test(citizenNik)) {
          return res.status(400).json({
            success: false,
            message: "NIK wajib 16 digit angka.",
          });
        }

        const existingDup = localWargaList.find(
          (w: any) => String(w.NIK || "").trim() === citizenNik
        );
        if (existingDup) {
          return res.status(409).json({
            success: false,
            message: `NIK ${citizenNik} sudah terdaftar atas nama ${existingDup.NAMA_LENGKAP || "warga lain"}.`,
          });
        }

        const rawTglLahirAdd = req.body.data.TANGGAL_LAHIR !== undefined ? String(req.body.data.TANGGAL_LAHIR).trim() : "";
        const normTglLahirAdd = rawTglLahirAdd ? normalizeDateString(rawTglLahirAdd) : "";
        if (rawTglLahirAdd && !normTglLahirAdd) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal lahir tidak valid.",
          });
        }

        const newCitizen = {
          ...req.body.data,
          NIK: citizenNik,
          ID_WARGA: req.body.data.ID_WARGA || "W-" + Date.now(),
          TANGGAL_LAHIR: normTglLahirAdd,
          STATUS_WARGA: req.body.data.STATUS_WARGA || "Asli",
          KETERANGAN: req.body.data.KETERANGAN || "Umum",
          KETERANGAN_TINGGAL: req.body.data.KETERANGAN_TINGGAL || "Mukim",
          CREATED_AT: req.body.data.CREATED_AT || new Date().toISOString(),
        };

        deletedWargaKeys.delete(citizenNik);
        deletedWargaKeys.delete(String(newCitizen.ID_WARGA));
        localWargaList.push(newCitizen);
        isWargaReset = false;
        saveState();
        recordActivityLog(user, "Data Warga", "Tambah Warga", `Menambah data warga ${newCitizen.NAMA_LENGKAP} (NIK ${citizenNik}).`);

        syncWithGasAsync("tambahWarga", { action: "tambahWarga", data: newCitizen });

        return res.json({
          success: true,
          message: "Data warga berhasil disimpan.",
          data: newCitizen,
        });
      }

      if (action === "updateWarga" && req.body.id && req.body.data) {
        if (!WARGA_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengubah data warga.",
          });
        }
        invalidateWargaCache();
        const targetId = String(req.body.id).trim();
        const targetNik = req.body.data.NIK ? String(req.body.data.NIK).trim() : "";

        if (targetNik && !/^\d{16}$/.test(targetNik)) {
          return res.status(400).json({
            success: false,
            message: "NIK wajib 16 digit angka.",
          });
        }

        if (req.body.data.TANGGAL_LAHIR !== undefined) {
          const rawTglLahirEdit = String(req.body.data.TANGGAL_LAHIR || "").trim();
          if (rawTglLahirEdit && !normalizeDateString(rawTglLahirEdit)) {
            return res.status(400).json({
              success: false,
              message: "Format tanggal lahir tidak valid.",
            });
          }
        }

        const idx = localWargaList.findIndex(
          (w: any) => w.ID_WARGA && String(w.ID_WARGA).trim() === targetId
        );
        if (idx < 0) {
          return res.status(404).json({
            success: false,
            message: "Data warga tidak ditemukan.",
          });
        }

        if (targetNik) {
          const collision = localWargaList.find(
            (w: any, wIdx: number) =>
              wIdx !== idx && String(w.NIK || "").trim() === targetNik
          );
          if (collision) {
            return res.status(409).json({
              success: false,
              message: `NIK ${targetNik} sudah terdaftar atas nama ${collision.NAMA_LENGKAP || "warga lain"}.`,
            });
          }
        }

        localWargaList[idx] = {
          ...localWargaList[idx],
          ...req.body.data,
          ...(req.body.data.TANGGAL_LAHIR !== undefined
            ? { TANGGAL_LAHIR: String(req.body.data.TANGGAL_LAHIR || "").trim() ? normalizeDateString(req.body.data.TANGGAL_LAHIR) : "" }
            : {}),
          ...(targetNik ? { NIK: targetNik } : {}),
          ID_WARGA: targetId,
        };
        saveState();

        const savedRecord = localWargaList[idx];
        recordActivityLog(user, "Data Warga", "Ubah Warga", `Memperbarui data warga ${savedRecord.NAMA_LENGKAP || targetId}.`);

        syncWithGasAsync("updateWarga", req.body);

        return res.json({
          success: true,
          message: "Data warga berhasil diperbarui.",
          data: savedRecord,
        });
      }

      if (action === "deleteWarga" || action === "hapusWarga") {
        if (!WARGA_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat menghapus data warga.",
          });
        }
        invalidateWargaCache();
        const idToDelete = String(req.body.id || req.query.id || "").trim();
        const nikToDelete = String(req.body.nik || req.query.nik || "").trim();
        if (!idToDelete && !nikToDelete) {
          return res.status(400).json({
            success: false,
            message: "ID warga atau NIK diperlukan untuk menghapus data.",
          });
        }

        const prevLen = localWargaList.length;
        if (idToDelete) deletedWargaKeys.add(idToDelete);
        if (nikToDelete) deletedWargaKeys.add(nikToDelete);

        localWargaList = localWargaList.filter((w: any) => {
          if (idToDelete && String(w.ID_WARGA || "").trim() === idToDelete) return false;
          if (nikToDelete && String(w.NIK || "").trim() === nikToDelete) return false;
          return true;
        });

        if (localWargaList.length >= prevLen) {
          return res.status(404).json({
            success: false,
            message: "Data warga tidak ditemukan.",
          });
        }
        saveState();
        recordActivityLog(user, "Data Warga", "Hapus Warga", `Menghapus data warga ${idToDelete || nikToDelete}.`);

        syncWithGasAsync("deleteWarga", req.body);

        return res.json({
          success: true,
          message: "Data warga berhasil dihapus dari sistem.",
        });
      }

      // 8. AGENDA KEGIATAN RT
      if (action === "getAgenda") {
        const sorted = [...localAgendaList].sort((a, b) =>
          String(b.TANGGAL_MULAI || "").localeCompare(String(a.TANGGAL_MULAI || ""))
        );
        return res.json(sorted);
      }

      if (action === "tambahAgenda") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat menambah agenda kegiatan.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const judul = String(payload.JUDUL || "").trim();
        const tglMulai = normalizeDateString(payload.TANGGAL_MULAI);
        const tglSelesaiRaw = String(payload.TANGGAL_SELESAI || "").trim();
        const tglSelesai = tglSelesaiRaw ? normalizeDateString(tglSelesaiRaw) : "";
        const waktu = String(payload.WAKTU || "").trim();
        const kategori = String(payload.KATEGORI || "Umum").trim();
        const lokasi = String(payload.LOKASI || "").trim();
        const pj = String(payload.PENANGGUNG_JAWAB || "").trim();
        const deskripsi = String(payload.DESKRIPSI || "").trim();
        const allowedStatus = new Set(["Terjadwal", "Berlangsung", "Selesai", "Dibatalkan"]);
        const status = allowedStatus.has(String(payload.STATUS || ""))
          ? String(payload.STATUS)
          : "Terjadwal";

        if (!judul || !tglMulai || !waktu || !lokasi || !pj) {
          return res.status(400).json({
            success: false,
            message: "Judul kegiatan, tanggal mulai, waktu, lokasi, dan penanggungjawab wajib diisi.",
          });
        }
        if (tglSelesaiRaw && !tglSelesai) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal selesai tidak valid.",
          });
        }
        if (tglSelesai && tglSelesai < tglMulai) {
          return res.status(400).json({
            success: false,
            message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
          });
        }

        const newAgenda = {
          ID_AGENDA: payload.ID_AGENDA || "AGD-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          JUDUL: judul,
          TANGGAL_MULAI: tglMulai,
          TANGGAL_SELESAI: tglSelesai || "",
          WAKTU: waktu,
          KATEGORI: kategori,
          LOKASI: lokasi,
          PENANGGUNG_JAWAB: pj,
          DESKRIPSI: deskripsi,
          STATUS: status,
          DIBUAT_OLEH: user.NAMA || user.USERNAME || "Pengurus RT",
          CREATED_AT: new Date().toISOString(),
          UPDATED_AT: new Date().toISOString(),
        };

        localAgendaList.unshift(newAgenda);
        saveAgendaState();
        recordActivityLog(user, "Agenda", "Tambah Agenda", `Menambahkan agenda "${newAgenda.JUDUL}" (${newAgenda.TANGGAL_MULAI}).`);

        return res.json({
          success: true,
          message: "Agenda kegiatan berhasil ditambahkan.",
          data: newAgenda,
        });
      }

      if (action === "updateAgenda") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengubah agenda kegiatan.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = String(payload.ID_AGENDA || payload.id || "").trim();
        const idx = localAgendaList.findIndex((a) => String(a.ID_AGENDA) === id);
        if (idx < 0) {
          return res.status(404).json({
            success: false,
            message: "Data agenda tidak ditemukan.",
          });
        }

        const prev = localAgendaList[idx];
        const tglMulai = payload.TANGGAL_MULAI !== undefined
          ? normalizeDateString(payload.TANGGAL_MULAI)
          : prev.TANGGAL_MULAI;
        const tglSelesaiRawEdit =
          payload.TANGGAL_SELESAI !== undefined ? String(payload.TANGGAL_SELESAI || "").trim() : "";
        const tglSelesai = payload.TANGGAL_SELESAI !== undefined
          ? (tglSelesaiRawEdit ? normalizeDateString(tglSelesaiRawEdit) : "")
          : (prev.TANGGAL_SELESAI || "");

        if (!tglMulai) {
          return res.status(400).json({ success: false, message: "Tanggal mulai tidak valid." });
        }
        if (tglSelesaiRawEdit && !tglSelesai) {
          return res.status(400).json({ success: false, message: "Format tanggal selesai tidak valid." });
        }
        if (tglSelesai && tglSelesai < tglMulai) {
          return res.status(400).json({
            success: false,
            message: "Tanggal selesai tidak boleh lebih awal dari tanggal mulai.",
          });
        }

        const allowedStatus = new Set(["Terjadwal", "Berlangsung", "Selesai", "Dibatalkan"]);
        const nextStatus = payload.STATUS !== undefined && allowedStatus.has(String(payload.STATUS))
          ? String(payload.STATUS)
          : prev.STATUS;

        const updated = {
          ...prev,
          JUDUL: payload.JUDUL !== undefined ? String(payload.JUDUL).trim() || prev.JUDUL : prev.JUDUL,
          TANGGAL_MULAI: tglMulai,
          TANGGAL_SELESAI: tglSelesai,
          WAKTU: payload.WAKTU !== undefined ? String(payload.WAKTU).trim() : prev.WAKTU,
          KATEGORI: payload.KATEGORI !== undefined ? String(payload.KATEGORI).trim() : prev.KATEGORI,
          LOKASI: payload.LOKASI !== undefined ? String(payload.LOKASI).trim() : prev.LOKASI,
          PENANGGUNG_JAWAB: payload.PENANGGUNG_JAWAB !== undefined
            ? String(payload.PENANGGUNG_JAWAB).trim()
            : prev.PENANGGUNG_JAWAB,
          DESKRIPSI: payload.DESKRIPSI !== undefined ? String(payload.DESKRIPSI).trim() : prev.DESKRIPSI,
          STATUS: nextStatus,
          UPDATED_AT: new Date().toISOString(),
        };

        localAgendaList[idx] = updated;
        saveAgendaState();
        recordActivityLog(user, "Agenda", "Ubah Agenda", `Memperbarui agenda "${updated.JUDUL}" (Status: ${updated.STATUS}).`);

        return res.json({
          success: true,
          message: "Agenda kegiatan berhasil diperbarui.",
          data: updated,
        });
      }

      if (action === "deleteAgenda") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat menghapus agenda kegiatan.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_AGENDA || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({ success: false, message: "ID agenda wajib diisi." });
        }
        const target = localAgendaList.find((a) => String(a.ID_AGENDA) === idToDelete);
        if (!target) {
          return res.status(404).json({ success: false, message: "Data agenda tidak ditemukan." });
        }
        localAgendaList = localAgendaList.filter((a) => String(a.ID_AGENDA) !== idToDelete);
        saveAgendaState();
        recordActivityLog(user, "Agenda", "Hapus Agenda", `Menghapus agenda "${target.JUDUL}".`);

        return res.json({ success: true, message: "Agenda kegiatan berhasil dihapus." });
      }

      // 9. INVENTARIS BARANG RT
      if (action === "getInventaris") {
        return res.json(localInventarisList);
      }

      if (action === "tambahInventaris") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat menambahkan barang inventaris.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const namaBarang = String(payload.NAMA_BARANG || "").trim();
        const kategori = String(payload.KATEGORI || "Perlengkapan Umum").trim();
        const jumlahUnit = Number(payload.JUMLAH_UNIT);
        const allowedKondisi = new Set(["Baik", "Rusak Ringan", "Rusak Berat", "Perlu Perbaikan"]);
        const kondisi = allowedKondisi.has(String(payload.KONDISI || ""))
          ? String(payload.KONDISI)
          : "Baik";
        const lokasi = String(payload.LOKASI_PENYIMPANAN || "").trim();
        const keterangan = String(payload.KETERANGAN || "").trim();

        if (!namaBarang || !lokasi || !Number.isInteger(jumlahUnit) || jumlahUnit < 0) {
          return res.status(400).json({
            success: false,
            message: "Nama barang, lokasi penyimpanan, dan jumlah unit (bilangan bulat >= 0) wajib diisi.",
          });
        }

        const fotoValidation = validateBase64Attachment(
          payload.FOTO_BARANG || "",
          ["image/jpeg", "image/jpg", "image/png", "image/webp"],
          8 * 1024 * 1024
        );
        if (fotoValidation.ok === false) {
          return res.status(400).json({ success: false, message: fotoValidation.message });
        }

        const newItem = {
          ID_BARANG: payload.ID_BARANG || "INV-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          NAMA_BARANG: namaBarang,
          KATEGORI: kategori,
          JUMLAH_UNIT: jumlahUnit,
          KONDISI: kondisi,
          LOKASI_PENYIMPANAN: lokasi,
          KETERANGAN: keterangan,
          FOTO_BARANG: fotoValidation.value,
          CREATED_AT: new Date().toISOString(),
          UPDATED_AT: new Date().toISOString(),
        };

        localInventarisList.unshift(newItem);
        saveInventarisState();
        recordActivityLog(user, "Inventaris", "Tambah Barang", `Menambah barang inventaris "${newItem.NAMA_BARANG}" (${newItem.JUMLAH_UNIT} unit).`);

        return res.json({
          success: true,
          message: "Barang inventaris berhasil ditambahkan.",
          data: newItem,
        });
      }

      if (action === "updateInventaris") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat memperbarui barang inventaris.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = String(payload.ID_BARANG || payload.id || "").trim();
        const idx = localInventarisList.findIndex((b) => String(b.ID_BARANG) === id);
        if (idx < 0) {
          return res.status(404).json({ success: false, message: "Barang inventaris tidak ditemukan." });
        }

        const prev = localInventarisList[idx];
        const nextQty = payload.JUMLAH_UNIT !== undefined ? Number(payload.JUMLAH_UNIT) : prev.JUMLAH_UNIT;
        if (!Number.isInteger(nextQty) || nextQty < 0) {
          return res.status(400).json({
            success: false,
            message: "Jumlah unit harus berupa bilangan bulat minimal 0.",
          });
        }

        const activeBorrowed = localPeminjamanList
          .filter((p) => String(p.ID_BARANG || "") === id && p.STATUS_PINJAM === "Dipinjam")
          .reduce((sum, p) => sum + Number(p.JUMLAH_UNIT || 0), 0);
        if (nextQty < activeBorrowed) {
          return res.status(400).json({
            success: false,
            message: `Jumlah unit (${nextQty}) tidak boleh lebih kecil dari unit yang sedang dipinjam (${activeBorrowed} unit).`,
          });
        }

        let nextFoto = prev.FOTO_BARANG || "";
        if (payload.FOTO_BARANG !== undefined) {
          const fotoValidation = validateBase64Attachment(
            payload.FOTO_BARANG || "",
            ["image/jpeg", "image/jpg", "image/png", "image/webp"],
            8 * 1024 * 1024
          );
          if (fotoValidation.ok === false) {
            return res.status(400).json({ success: false, message: fotoValidation.message });
          }
          nextFoto = fotoValidation.value;
        }

        const allowedKondisi = new Set(["Baik", "Rusak Ringan", "Rusak Berat", "Perlu Perbaikan"]);
        const updated = {
          ...prev,
          NAMA_BARANG: payload.NAMA_BARANG !== undefined ? String(payload.NAMA_BARANG).trim() || prev.NAMA_BARANG : prev.NAMA_BARANG,
          KATEGORI: payload.KATEGORI !== undefined ? String(payload.KATEGORI).trim() : prev.KATEGORI,
          JUMLAH_UNIT: nextQty,
          KONDISI: payload.KONDISI !== undefined && allowedKondisi.has(String(payload.KONDISI))
            ? String(payload.KONDISI)
            : prev.KONDISI,
          LOKASI_PENYIMPANAN: payload.LOKASI_PENYIMPANAN !== undefined
            ? String(payload.LOKASI_PENYIMPANAN).trim()
            : prev.LOKASI_PENYIMPANAN,
          KETERANGAN: payload.KETERANGAN !== undefined ? String(payload.KETERANGAN).trim() : (prev.KETERANGAN || ""),
          FOTO_BARANG: nextFoto,
          UPDATED_AT: new Date().toISOString(),
        };

        localInventarisList[idx] = updated;
        saveInventarisState();
        recordActivityLog(user, "Inventaris", "Ubah Barang", `Memperbarui barang "${updated.NAMA_BARANG}" (${updated.JUMLAH_UNIT} unit, ${updated.KONDISI}).`);

        return res.json({
          success: true,
          message: "Data barang inventaris berhasil diperbarui.",
          data: updated,
        });
      }

      if (action === "deleteInventaris") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat menghapus barang inventaris.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_BARANG || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({ success: false, message: "ID barang wajib diisi." });
        }
        const target = localInventarisList.find((b) => String(b.ID_BARANG) === idToDelete);
        if (!target) {
          return res.status(404).json({ success: false, message: "Barang inventaris tidak ditemukan." });
        }
        const activeLoanCount = localPeminjamanList.filter(
          (p) => String(p.ID_BARANG || "") === idToDelete && p.STATUS_PINJAM === "Dipinjam"
        ).length;
        if (activeLoanCount > 0) {
          return res.status(400).json({
            success: false,
            message: "Barang masih memiliki catatan peminjaman aktif dan belum dikembalikan.",
          });
        }

        localInventarisList = localInventarisList.filter((b) => String(b.ID_BARANG) !== idToDelete);
        saveInventarisState();
        recordActivityLog(user, "Inventaris", "Hapus Barang", `Menghapus barang inventaris "${target.NAMA_BARANG}".`);

        return res.json({ success: true, message: "Barang inventaris berhasil dihapus." });
      }

      // 10. PEMINJAMAN INVENTARIS
      if (action === "getPeminjaman") {
        if (OFFICER_ROLES.has(role)) {
          return res.json(localPeminjamanList);
        }
        const safeLoans = localPeminjamanList.map((p: any) => ({
          ID_PEMINJAMAN: p.ID_PEMINJAMAN,
          ID_BARANG: p.ID_BARANG,
          NAMA_BARANG: p.NAMA_BARANG,
          JUMLAH_UNIT: p.JUMLAH_UNIT,
          TANGGAL_PINJAM: p.TANGGAL_PINJAM,
          TANGGAL_KEMBALI: p.TANGGAL_KEMBALI,
          STATUS_PINJAM: p.STATUS_PINJAM,
          NAMA_PEMINJAM: "Dipinjam Warga",
          NO_HP: "",
          KETERANGAN: "",
        }));
        return res.json(safeLoans);
      }

      if (action === "tambahPeminjaman") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat mencatat peminjaman barang inventaris.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const idBarang = String(payload.ID_BARANG || "").trim();
        let namaBarang = String(payload.NAMA_BARANG || "").trim();
        const jumlahUnit = Number(payload.JUMLAH_UNIT);
        const tglPinjamRaw = payload.TANGGAL_PINJAM !== undefined ? String(payload.TANGGAL_PINJAM).trim() : "";
        const tglPinjam = tglPinjamRaw ? normalizeDateString(tglPinjamRaw) : getLocalDateYMD();
        if (tglPinjamRaw && !tglPinjam) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal pinjam tidak valid.",
          });
        }
        const tglKembaliRaw = String(payload.TANGGAL_KEMBALI || "").trim();
        const tglKembali = tglKembaliRaw ? normalizeDateString(tglKembaliRaw) : "";
        if (tglKembaliRaw && !tglKembali) {
          return res.status(400).json({
            success: false,
            message: "Format tanggal kembali tidak valid.",
          });
        }
        const namaPeminjam = String(payload.NAMA_PEMINJAM || "").trim();
        const noHpClean = formatIndonesianPhone(String(payload.NO_HP || ""));
        const keterangan = String(payload.KETERANGAN || "").trim();

        if (!namaPeminjam || (!namaBarang && !idBarang) || !Number.isInteger(jumlahUnit) || jumlahUnit <= 0) {
          return res.status(400).json({
            success: false,
            message: "Nama barang, jumlah unit (> 0), dan nama peminjam wajib diisi.",
          });
        }
        if (!isValidPhoneDigits(noHpClean)) {
          return res.status(400).json({
            success: false,
            message: "Nomor HP peminjam tidak valid (gunakan format Indonesia 08xxx / 628xxx).",
          });
        }
        if (tglKembali && tglKembali < tglPinjam) {
          return res.status(400).json({
            success: false,
            message: "Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.",
          });
        }

        const matchedItem = idBarang
          ? localInventarisList.find((b) => String(b.ID_BARANG) === idBarang)
          : localInventarisList.find(
              (b) => String(b.NAMA_BARANG || "").trim().toLowerCase() === namaBarang.toLowerCase()
            );

        if (matchedItem) {
          namaBarang = matchedItem.NAMA_BARANG;
          const activeBorrowed = localPeminjamanList
            .filter(
              (p) =>
                String(p.ID_BARANG || "") === String(matchedItem.ID_BARANG) &&
                p.STATUS_PINJAM === "Dipinjam"
            )
            .reduce((sum, p) => sum + Number(p.JUMLAH_UNIT || 0), 0);
          const available = Math.max(0, Number(matchedItem.JUMLAH_UNIT || 0) - activeBorrowed);
          if (jumlahUnit > available) {
            return res.status(400).json({
              success: false,
              message: `Stok tersedia untuk "${matchedItem.NAMA_BARANG}" hanya ${available} unit.`,
            });
          }
        }

        const newLoan = {
          ID_PEMINJAMAN: payload.ID_PEMINJAMAN || "PJM-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          ID_BARANG: matchedItem ? String(matchedItem.ID_BARANG) : idBarang,
          NAMA_BARANG: namaBarang,
          JUMLAH_UNIT: jumlahUnit,
          TANGGAL_PINJAM: tglPinjam,
          NAMA_PEMINJAM: namaPeminjam,
          NO_HP: noHpClean,
          TANGGAL_KEMBALI: tglKembali,
          STATUS_PINJAM: "Dipinjam",
          KETERANGAN: keterangan,
          DICATAT_OLEH: user.NAMA || user.USERNAME || "Pengurus RT",
          CREATED_AT: new Date().toISOString(),
          UPDATED_AT: new Date().toISOString(),
        };

        localPeminjamanList.unshift(newLoan);
        savePeminjamanState();
        recordActivityLog(
          user,
          "Inventaris",
          "Catat Peminjaman",
          `${newLoan.NAMA_PEMINJAM} meminjam ${newLoan.NAMA_BARANG} (${newLoan.JUMLAH_UNIT} unit).`
        );

        return res.json({
          success: true,
          message: "Catatan peminjaman inventaris berhasil disimpan.",
          data: newLoan,
        });
      }

      if (action === "updatePeminjaman") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat memperbarui catatan peminjaman.",
          });
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = String(payload.ID_PEMINJAMAN || payload.id || "").trim();
        const idx = localPeminjamanList.findIndex((p) => String(p.ID_PEMINJAMAN) === id);
        if (idx < 0) {
          return res.status(404).json({ success: false, message: "Catatan peminjaman tidak ditemukan." });
        }

        const prev = localPeminjamanList[idx];
        const nextStatus =
          payload.STATUS_PINJAM === "Dikembalikan" || payload.STATUS_PINJAM === "Dipinjam"
            ? payload.STATUS_PINJAM
            : prev.STATUS_PINJAM;
        const nextQty = payload.JUMLAH_UNIT !== undefined ? Number(payload.JUMLAH_UNIT) : prev.JUMLAH_UNIT;
        if (!Number.isInteger(nextQty) || nextQty <= 0) {
          return res.status(400).json({ success: false, message: "Jumlah unit harus lebih dari 0." });
        }

        const tglPinjamRawEdit = payload.TANGGAL_PINJAM !== undefined ? String(payload.TANGGAL_PINJAM || "").trim() : "";
        const tglPinjam = payload.TANGGAL_PINJAM !== undefined
          ? normalizeDateString(tglPinjamRawEdit)
          : prev.TANGGAL_PINJAM;
        if (payload.TANGGAL_PINJAM !== undefined && (!tglPinjamRawEdit || !tglPinjam)) {
          return res.status(400).json({ success: false, message: "Format tanggal pinjam tidak valid." });
        }
        const tglKembaliRawEdit = payload.TANGGAL_KEMBALI !== undefined ? String(payload.TANGGAL_KEMBALI || "").trim() : "";
        let tglKembali = payload.TANGGAL_KEMBALI !== undefined
          ? (tglKembaliRawEdit ? normalizeDateString(tglKembaliRawEdit) : "")
          : (prev.TANGGAL_KEMBALI || "");
        if (tglKembaliRawEdit && !tglKembali) {
          return res.status(400).json({ success: false, message: "Format tanggal kembali tidak valid." });
        }

        if (nextStatus === "Dikembalikan" && !tglKembali) {
          tglKembali = getLocalDateYMD();
        }
        if (tglKembali && tglKembali < tglPinjam) {
          return res.status(400).json({
            success: false,
            message: "Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.",
          });
        }

        let noHpClean = prev.NO_HP;
        if (payload.NO_HP !== undefined) {
          noHpClean = formatIndonesianPhone(String(payload.NO_HP || ""));
          if (!isValidPhoneDigits(noHpClean)) {
            return res.status(400).json({
              success: false,
              message: "Nomor HP peminjam tidak valid.",
            });
          }
        }

        if (nextStatus === "Dipinjam" && prev.ID_BARANG) {
          const item = localInventarisList.find((b) => String(b.ID_BARANG) === String(prev.ID_BARANG));
          if (item) {
            const otherActive = localPeminjamanList
              .filter(
                (p) =>
                  String(p.ID_PEMINJAMAN) !== id &&
                  String(p.ID_BARANG || "") === String(item.ID_BARANG) &&
                  p.STATUS_PINJAM === "Dipinjam"
              )
              .reduce((sum, p) => sum + Number(p.JUMLAH_UNIT || 0), 0);
            const available = Math.max(0, Number(item.JUMLAH_UNIT || 0) - otherActive);
            if (nextQty > available) {
              return res.status(400).json({
                success: false,
                message: `Stok tersedia untuk "${item.NAMA_BARANG}" hanya ${available} unit.`,
              });
            }
          }
        }

        const updated = {
          ...prev,
          NAMA_BARANG: payload.NAMA_BARANG !== undefined ? String(payload.NAMA_BARANG).trim() || prev.NAMA_BARANG : prev.NAMA_BARANG,
          JUMLAH_UNIT: nextQty,
          TANGGAL_PINJAM: tglPinjam,
          NAMA_PEMINJAM: payload.NAMA_PEMINJAM !== undefined ? String(payload.NAMA_PEMINJAM).trim() || prev.NAMA_PEMINJAM : prev.NAMA_PEMINJAM,
          NO_HP: noHpClean,
          TANGGAL_KEMBALI: tglKembali,
          STATUS_PINJAM: nextStatus,
          KETERANGAN: payload.KETERANGAN !== undefined ? String(payload.KETERANGAN).trim() : (prev.KETERANGAN || ""),
          UPDATED_AT: new Date().toISOString(),
        };

        localPeminjamanList[idx] = updated;
        savePeminjamanState();
        recordActivityLog(
          user,
          "Inventaris",
          nextStatus === "Dikembalikan" ? "Pengembalian Barang" : "Ubah Peminjaman",
          `${updated.NAMA_PEMINJAM} - ${updated.NAMA_BARANG} (${updated.JUMLAH_UNIT} unit) status ${updated.STATUS_PINJAM}.`
        );

        return res.json({
          success: true,
          message: "Catatan peminjaman berhasil diperbarui.",
          data: updated,
        });
      }

      if (action === "deletePeminjaman") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat menghapus catatan peminjaman.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_PEMINJAMAN || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({ success: false, message: "ID peminjaman wajib diisi." });
        }
        const target = localPeminjamanList.find((p) => String(p.ID_PEMINJAMAN) === idToDelete);
        if (!target) {
          return res.status(404).json({ success: false, message: "Catatan peminjaman tidak ditemukan." });
        }
        localPeminjamanList = localPeminjamanList.filter((p) => String(p.ID_PEMINJAMAN) !== idToDelete);
        savePeminjamanState();
        recordActivityLog(user, "Inventaris", "Hapus Peminjaman", `Menghapus catatan peminjaman ${target.NAMA_PEMINJAM} (${target.NAMA_BARANG}).`);

        return res.json({ success: true, message: "Catatan peminjaman berhasil dihapus." });
      }

      // 11. STRUKTUR ORGANISASI RT
      if (action === "getStruktur") {
        if (localStrukturList.length === 0) {
          localStrukturList = buildDefaultStrukturFromSettings();
        }
        const sorted = [...localStrukturList].sort(
          (a, b) => Number(a.LEVEL || 9) - Number(b.LEVEL || 9) || Number(a.URUTAN || 99) - Number(b.URUTAN || 99)
        );
        return res.json(sorted);
      }

      if (action === "tambahStruktur") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengubah struktur organisasi.",
          });
        }
        if (localStrukturList.length === 0) {
          localStrukturList = buildDefaultStrukturFromSettings();
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        delete payload.action;

        const nama = String(payload.NAMA || "").trim();
        const jabatan = String(payload.JABATAN || "").trim();
        const levelNum = Number(payload.LEVEL || 3);
        const level = [1, 2, 3, 4].includes(levelNum) ? levelNum : 3;
        const noHpRaw = String(payload.NO_HP || "").trim();
        const noHpClean = noHpRaw ? formatIndonesianPhone(noHpRaw) : "";

        if (!nama || !jabatan) {
          return res.status(400).json({
            success: false,
            message: "Nama pengurus dan jabatan wajib diisi.",
          });
        }
        if (noHpClean && !isValidPhoneDigits(noHpClean)) {
          return res.status(400).json({
            success: false,
            message: "Nomor HP pengurus tidak valid (gunakan format Indonesia 08xxx / 628xxx).",
          });
        }

        const fotoValidation = validateBase64Attachment(
          payload.FOTO || "",
          ["image/jpeg", "image/jpg", "image/png", "image/webp"],
          8 * 1024 * 1024
        );
        if (fotoValidation.ok === false) {
          return res.status(400).json({ success: false, message: fotoValidation.message });
        }

        const newNode = {
          ID_PENGURUS: payload.ID_PENGURUS || "ORG-" + Date.now() + "-" + Math.random().toString(36).slice(2, 5),
          NAMA: nama,
          JABATAN: jabatan,
          BIDANG: String(payload.BIDANG || "").trim(),
          LEVEL: level,
          NO_HP: noHpClean,
          PERIODE: String(payload.PERIODE || `${new Date().getFullYear()} - ${new Date().getFullYear() + 3}`).trim(),
          URUTAN: Number(payload.URUTAN || localStrukturList.length + 1),
          FOTO: fotoValidation.value,
          STATUS: payload.STATUS === "Nonaktif" ? "Nonaktif" : "Aktif",
          TUGAS: String(payload.TUGAS || "").trim(),
          CREATED_AT: new Date().toISOString(),
        };

        localStrukturList.push(newNode);
        saveStrukturState();
        recordActivityLog(user, "Struktur Organisasi", "Tambah Pengurus", `Menambahkan ${newNode.NAMA} sebagai ${newNode.JABATAN}.`);

        return res.json({
          success: true,
          message: "Anggota struktur organisasi berhasil ditambahkan.",
          data: newNode,
        });
      }

      if (action === "updateStruktur") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat mengubah struktur organisasi.",
          });
        }
        if (localStrukturList.length === 0) {
          localStrukturList = buildDefaultStrukturFromSettings();
        }
        const payload = {
          ...(typeof req.body === "object" && req.body !== null ? req.body : {}),
          ...(typeof req.body?.data === "object" && req.body?.data !== null ? req.body.data : {}),
        };
        const id = String(payload.ID_PENGURUS || payload.id || "").trim();
        const idx = localStrukturList.findIndex((s) => String(s.ID_PENGURUS) === id);
        if (idx < 0) {
          return res.status(404).json({ success: false, message: "Data pengurus tidak ditemukan." });
        }

        const prev = localStrukturList[idx];
        let noHpClean = prev.NO_HP || "";
        if (payload.NO_HP !== undefined) {
          const rawHp = String(payload.NO_HP || "").trim();
          noHpClean = rawHp ? formatIndonesianPhone(rawHp) : "";
          if (noHpClean && !isValidPhoneDigits(noHpClean)) {
            return res.status(400).json({ success: false, message: "Nomor HP pengurus tidak valid." });
          }
        }

        let nextFoto = prev.FOTO || "";
        if (payload.FOTO !== undefined) {
          const fotoValidation = validateBase64Attachment(
            payload.FOTO || "",
            ["image/jpeg", "image/jpg", "image/png", "image/webp"],
            8 * 1024 * 1024
          );
          if (fotoValidation.ok === false) {
            return res.status(400).json({ success: false, message: fotoValidation.message });
          }
          nextFoto = fotoValidation.value;
        }

        const levelNum = Number(payload.LEVEL ?? prev.LEVEL);
        const updated = {
          ...prev,
          NAMA: payload.NAMA !== undefined ? String(payload.NAMA).trim() || prev.NAMA : prev.NAMA,
          JABATAN: payload.JABATAN !== undefined ? String(payload.JABATAN).trim() || prev.JABATAN : prev.JABATAN,
          BIDANG: payload.BIDANG !== undefined ? String(payload.BIDANG).trim() : (prev.BIDANG || ""),
          LEVEL: [1, 2, 3, 4].includes(levelNum) ? levelNum : prev.LEVEL,
          NO_HP: noHpClean,
          PERIODE: payload.PERIODE !== undefined ? String(payload.PERIODE).trim() : (prev.PERIODE || ""),
          URUTAN: payload.URUTAN !== undefined ? Number(payload.URUTAN) : prev.URUTAN,
          FOTO: nextFoto,
          STATUS: payload.STATUS === "Nonaktif" ? "Nonaktif" : payload.STATUS === "Aktif" ? "Aktif" : prev.STATUS,
          TUGAS: payload.TUGAS !== undefined ? String(payload.TUGAS).trim() : (prev.TUGAS || ""),
        };

        localStrukturList[idx] = updated;
        saveStrukturState();
        recordActivityLog(user, "Struktur Organisasi", "Ubah Pengurus", `Memperbarui posisi ${updated.NAMA} (${updated.JABATAN}).`);

        return res.json({
          success: true,
          message: "Data pengurus berhasil diperbarui.",
          data: updated,
        });
      }

      if (action === "deleteStruktur") {
        if (!SETTINGS_EDITOR_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin, Ketua RT, dan Sekretaris yang dapat menghapus anggota struktur organisasi.",
          });
        }
        const idToDelete = String(req.body?.id || req.body?.ID_PENGURUS || req.query?.id || "").trim();
        if (!idToDelete) {
          return res.status(400).json({ success: false, message: "ID pengurus wajib diisi." });
        }
        const target = localStrukturList.find((s) => String(s.ID_PENGURUS) === idToDelete);
        if (!target) {
          return res.status(404).json({ success: false, message: "Data pengurus tidak ditemukan." });
        }
        localStrukturList = localStrukturList.filter((s) => String(s.ID_PENGURUS) !== idToDelete);
        saveStrukturState();
        recordActivityLog(user, "Struktur Organisasi", "Hapus Pengurus", `Menghapus ${target.NAMA} (${target.JABATAN}) dari struktur organisasi.`);

        return res.json({ success: true, message: "Data pengurus berhasil dihapus dari struktur." });
      }

      // 12. LOG AKTIVITAS SISTEM
      if (action === "getActivityLogs") {
        if (!OFFICER_ROLES.has(role)) {
          return res.status(403).json({
            success: false,
            message: "Hanya Pengurus RT yang dapat mengakses Log Aktivitas sistem.",
          });
        }
        return res.json(localActivityLogs);
      }

      if (action === "clearActivityLogs") {
        if (role !== "admin") {
          return res.status(403).json({
            success: false,
            message: "Hanya Admin yang dapat membersihkan riwayat Log Aktivitas.",
          });
        }
        localActivityLogs = [];
        recordActivityLog(user, "Log Aktivitas", "Bersihkan Log", "Admin membersihkan riwayat log aktivitas sistem.");
        return res.json({
          success: true,
          message: "Riwayat log aktivitas berhasil dibersihkan.",
        });
      }

      return res.status(400).json({
        success: false,
        message: `Aksi "${action || "kosong"}" tidak dikenali.`,
      });
    } catch (error: any) {
      console.error("[PROXY ERROR]:", error.message);
      return res.status(500).json({
        success: false,
        message: "Terjadi kesalahan saat memproses permintaan.",
        error: error.message,
      });
    }
  });

  // --- WHATSAPP BOT LOGIC (DYNAMIC SETTINGS + SURAT TRACKING) ---
  function processBotIncomingMessage(incomingMsg: string, _senderPhone: string = ""): string {
    const rawText = (incomingMsg || "").trim();
    const cleanText = rawText.toUpperCase();
    const rt = localSettings.RT || "004";
    const rw = localSettings.RW || "003";
    const kel = localSettings.KELURAHAN_DESA || "Kutabanjarnegara";
    const kec = localSettings.KECAMATAN || "Banjarnegara";
    const kab = localSettings.KABUPATEN_KOTA || "Banjarnegara";
    const prov = localSettings.PROVINSI || "Jawa Tengah";

    // Handle "CEK SURAT <NoSurat/NIK>"
    if (cleanText.startsWith("CEK SURAT ") && rawText.length > 10) {
      const query = rawText.slice(10).trim().toLowerCase();
      const matched = localSuratList.find(
        (s: any) =>
          (s.NOMOR_SURAT && String(s.NOMOR_SURAT).trim().toLowerCase() === query) ||
          (s.ID_SURAT && String(s.ID_SURAT).trim().toLowerCase() === query) ||
          (/^\d{16}$/.test(query) && String(s.NIK || "").trim() === query)
      );
      if (matched) {
        const nama = String(matched.NAMA_PEMOHON || matched.NAMA_LENGKAP || "Warga");
        const maskedNama = nama
          .split(/\s+/)
          .map((part) => (part.length <= 2 ? part : part[0] + "***"))
          .join(" ");
        const cleanSenderPhone = formatIndonesianPhone(_senderPhone || "");
        const applicantPhone = formatIndonesianPhone(matched.HP_WHATSAPP || matched.NO_WA || "");
        const isApplicantSender = Boolean(cleanSenderPhone && applicantPhone && cleanSenderPhone === applicantPhone);
        return (
          `📄 *HASIL PELACAKAN SURAT RT ${rt} / RW ${rw}*\n\n` +
          `• *No. Surat:* ${matched.NOMOR_SURAT || matched.ID_SURAT}\n` +
          `• *Jenis Surat:* ${matched.JENIS_SURAT || "Pengantar"}\n` +
          `• *Pemohon:* ${maskedNama}\n` +
          `• *Status:* *${String(matched.STATUS || "Proses").toUpperCase()}*\n` +
          (isApplicantSender && matched.CATATAN ? `• *Catatan Pengurus:* ${matched.CATATAN}\n` : "") +
          `\n_Masuk ke Portal Warga RT untuk melihat rincian lengkap surat Anda._`
        );
      }
      return (
        `🔍 *SURAT TIDAK DITEMUKAN*\n\n` +
        `Nomor surat atau NIK "${rawText.slice(10).trim()}" tidak ditemukan dalam arsip RT ${rt} / RW ${rw}.\n` +
        `Pastikan nomor pengajuan (contoh: *SRT/2026/1234*) atau 16 digit NIK sesuai dengan pengajuan Anda.`
      );
    }

    if (cleanText.includes("CEK IURAN") || cleanText === "IURAN" || cleanText === "TAGIHAN") {
      const tarifEntries = Object.entries(localSettings.TARIF_IURAN || {}).filter(
        ([k, v]) => k && Number(v) > 0
      );
      const tarifLines =
        tarifEntries.length > 0
          ? tarifEntries
              .map(([k, v]) => `• ${k}: ${formatRupiahServer(Number(v))} / bulan`)
              .join("\n")
          : "• Iuran Bulanan: Hubungi Bendahara RT";
      const totalStandar = tarifEntries.reduce((acc, [, v]) => acc + Number(v || 0), 0);
      const rekeningInfo = String(localSettings.REKENING_RT || "").trim();

      return (
        `💳 *INFORMASI IURAN KAS RT ${rt} / RW ${rw}*\n\n` +
        `Halo Bapak/Ibu Warga RT,\n\n` +
        `*Rincian Tarif Iuran Terdaftar:*\n` +
        `${tarifLines}\n` +
        (totalStandar > 0 ? `• Total Akumulasi Semua Item: ${formatRupiahServer(totalStandar)} / bulan\n` : "") +
        `• Batas Waktu: Tanggal 10 setiap bulan\n\n` +
        (rekeningInfo
          ? `*Rekening Pembayaran RT:*\n• ${rekeningInfo}\n\n`
          : "") +
        `_Kirimkan bukti pembayaran kepada Bendahara RT (${localSettings.BENDAHARA || "Bendahara RT"}) untuk pencatatan di sistem._`
      );
    }

    if (cleanText.startsWith("STATUS SURAT") || cleanText === "SURAT") {
      return (
        `📄 *STATUS PERSURATAN WARGA RT ${rt} / RW ${rw}*\n\n` +
        `Untuk mengecek status surat Anda, balas dengan format:\n` +
        `*CEK SURAT <Nomor Surat / NIK 16 digit>*\n\n` +
        `Contoh: *CEK SURAT SRT/2026/1024*\n\n` +
        `_Surat yang telah disetujui berstatus SELESAI dan dapat langsung dicetak dari Portal RT._`
      );
    }

    if (
      cleanText.includes("AJUKAN SURAT") ||
      cleanText === "BIKIN SURAT" ||
      cleanText === "BUAT SURAT"
    ) {
      return (
        `📝 *PENGAJUAN SURAT MANDIRI RT ${rt} / RW ${rw}*\n\n` +
        `Jenis surat yang dapat diajukan secara online:\n` +
        `1. Surat Pengantar KTP / KK Baru\n` +
        `2. Surat Keterangan Domisili Warga\n` +
        `3. Surat Keterangan Usaha (SKU)\n` +
        `4. Surat Keterangan Tidak Mampu (SKTM)\n` +
        `5. Surat Pengantar Nikah (NA)\n\n` +
        `*Cara Pengajuan:*\n` +
        `Buka portal web RT pada menu *Persuratan* -> Klik *Ajukan Surat Baru*. Surat akan diverifikasi oleh Sekretaris/Ketua RT dalam 1x24 jam.`
      );
    }

    if (
      cleanText.includes("PENGADUAN") ||
      cleanText.includes("LAPOR") ||
      cleanText.includes("KOMPLAIN")
    ) {
      return (
        `📢 *LAYANAN PENGADUAN & ASPIRASI RT ${rt} / RW ${rw}*\n\n` +
        `Sampaikan laporan fasilitas, keamanan, atau kebersihan melalui Portal RT menu *Pengaduan Warga*, atau kirim format:\n` +
        `*LAPOR: [Kategori] - [Lokasi] - [Isi Laporan]*\n\n` +
        `Contoh: *LAPOR: Lampu Jalan - Depan Blok B3 - Lampu padam sejak semalam*`
      );
    }

    if (
      cleanText.includes("JADWAL RONDA") ||
      cleanText.includes("RONDA") ||
      cleanText.includes("KEAMANAN")
    ) {
      return (
        `🛡️ *JADWAL SISKAMLING & KEAMANAN RT ${rt} / RW ${rw}*\n\n` +
        `• Patroli Malam Warga: Pukul 22.00 - 04.00 WIB\n` +
        `• Portal & Pos Ronda: Diadakan bergiliran sesuai kelompok KK per hari\n` +
        `• Kondisi Darurat Keamanan: Segera hubungi Ketua RT (${localSettings.KETUA_RT || "Ketua RT"}: ${localSettings.HP_KETUA_RT || localSettings.NOMOR_HP || "-"})`
      );
    }

    if (
      cleanText.includes("INFO RT") ||
      cleanText.includes("KONTAK") ||
      cleanText.includes("PENGURUS") ||
      cleanText.includes("BANTUAN") ||
      cleanText === "MENU" ||
      cleanText === "HELP"
    ) {
      return (
        `🏢 *PROFIL & PENGURUS RT ${rt} / RW ${rw}*\n\n` +
        `• Alamat: ${localSettings.ALAMAT_LENGKAP || "-"}\n` +
        `• Kelurahan / Kecamatan: ${kel}, ${kec}\n` +
        `• Kabupaten / Provinsi: ${kab}, ${prov}\n\n` +
        `*Kontak Resmi Pengurus:*\n` +
        `• Ketua RT (${localSettings.KETUA_RT || "-"}): ${localSettings.HP_KETUA_RT || localSettings.NOMOR_HP || "-"}\n` +
        `• Sekretaris (${localSettings.SEKRETARIS || "-"}): ${localSettings.HP_SEKRETARIS || "-"}\n` +
        `• Bendahara (${localSettings.BENDAHARA || "-"}): ${localSettings.HP_BENDAHARA || "-"}\n\n` +
        `_Sekretariat melayani setiap hari pukul 16:00 - 21:00 WIB._`
      );
    }

    return (
      `🤖 *LAYANAN WHATSAPP BOT RESMI RT ${rt} / RW ${rw}*\n\n` +
      `Halo! Saya asisten virtual RT. Balas pesan ini dengan mengetik salah satu kata kunci:\n\n` +
      `• *CEK IURAN* -> Cek info tarif dan rekening kas RT\n` +
      `• *CEK SURAT <Nomor>* -> Lacak status permohonan surat\n` +
      `• *AJUKAN SURAT* -> Tata cara pengajuan surat pengantar\n` +
      `• *PENGADUAN* -> Format laporan fasilitas & keluhan\n` +
      `• *JADWAL RONDA* -> Informasi siskamling & darurat\n` +
      `• *INFO RT* -> Kontak pengurus dan alamat sekretariat\n\n` +
      `_Ketik pilihan Anda (contoh: *CEK IURAN*) untuk melanjutkan._`
    );
  }

  // 1. Webhook endpoint for Fonnte incoming messages (external webhook)
  app.post("/api/fonnte-webhook", async (req, res) => {
    try {
      const ip = req.ip || "unknown";
      const rl = webhookRateLimiter(`webhook:${ip}`);
      if (!rl.allowed) {
        return res.status(429).json({ status: false, message: "Too many requests" });
      }

      const configuredSecret = String(
        process.env.FONNTE_WEBHOOK_SECRET || localSettings?.FONNTE_WEBHOOK_SECRET || ""
      ).trim();
      if (!configuredSecret) {
        return res.status(403).json({
          status: false,
          message: "Webhook secret belum dikonfigurasi oleh Administrator RT.",
        });
      }
      const providedSecret = String(
        req.headers["x-webhook-secret"] || req.query.secret || req.body?.secret || ""
      );
      const aBuf = Buffer.from(configuredSecret, "utf-8");
      const bBuf = Buffer.from(providedSecret, "utf-8");
      if (aBuf.length !== bBuf.length || !crypto.timingSafeEqual(aBuf, bBuf)) {
        return res.status(403).json({ status: false, message: "Forbidden" });
      }

      const sender = req.body.sender || req.body.from || "";
      const message = String(req.body.message || req.body.text || "").trim();
      const cleanSender = formatIndonesianPhone(sender);

      if (!message) {
        return res.json({ status: true, message: "No message received" });
      }

      const replyText = processBotIncomingMessage(message, cleanSender);
      const fonnteToken =
        cachedFonnteToken || localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || "";
      let sent = false;
      if (fonnteToken && cleanSender && cleanSender.length >= 10) {
        try {
          const sendRes = await sendFonnteMessage(cleanSender, replyText, fonnteToken);
          sent = Boolean(sendRes?.success);
        } catch (sendErr: any) {
          console.warn("[FONNTE WEBHOOK] Gagal membalas pesan:", sendErr?.message || sendErr);
        }
      }

      return res.json({
        status: true,
        sent,
        reply: replyText,
        sender: cleanSender,
      });
    } catch (err: any) {
      return res.status(500).json({ status: false, error: err.message });
    }
  });

  // 2. Broadcast endpoint
  app.post(
    "/api/fonnte/broadcast",
    requireAuth,
    requireRole(OFFICER_ROLES),
    async (req, res) => {
      const { targets, message, token, recipients, bulan, nominal, tanggal, kegiatan, lokasi } =
        req.body;
      const activeToken =
        token && !String(token).startsWith("••••")
          ? String(token).trim()
          : cachedFonnteToken || localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || "";

      if (activeToken) {
        cachedFonnteToken = activeToken;
      }

      if (!message || !String(message).trim()) {
        return res
          .status(400)
          .json({ success: false, message: "Pesan broadcast tidak boleh kosong." });
      }

      let targetList: Array<{ target: string; recipientName: string }> = [];
      if (Array.isArray(recipients) && recipients.length > 0) {
        targetList = recipients
          .map((r: any) => ({
            target: formatIndonesianPhone(r.target || r.hp || r.HP_WHATSAPP || ""),
            recipientName: r.recipientName || r.nama || r.NAMA_LENGKAP || "Warga RT",
          }))
          .filter((r) => r.target && r.target.length >= 10);
      } else if (Array.isArray(targets) && targets.length > 0) {
        targetList = targets
          .map((t: any, idx: number) => ({
            target: formatIndonesianPhone(t),
            recipientName: `Warga #${idx + 1}`,
          }))
          .filter((r) => r.target && r.target.length >= 10);
      }

      if (targetList.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Tidak ada nomor WhatsApp warga yang valid (format 628xxx).",
        });
      }

      const defaultMonth =
        bulan ||
        new Date().toLocaleDateString("id-ID", { month: "long", year: "numeric" });
      const defaultDate =
        tanggal ||
        new Date().toLocaleDateString("id-ID", {
          day: "numeric",
          month: "long",
          year: "numeric",
        });

      const rekeningBroadcast =
        String(localSettings.REKENING_RT || "").trim() ||
        `Hubungi Bendahara RT (${localSettings.BENDAHARA || "Bendahara RT"})`;

      const sapaanWaktu = getTimeBasedGreetingServer(localSettings);
      const enqueuedJobs: WhatsAppQueueJob[] = [];
      for (const item of targetList) {
        const rendered = replaceMessageVariables(message, {
          sapaan_waktu: sapaanWaktu,
          sapaan: sapaanWaktu,
          nama: item.recipientName,
          nama_warga: item.recipientName,
          rt: localSettings.RT || "004",
          rw: localSettings.RW || "003",
          bulan: defaultMonth,
          nominal: nominal || "Rp 40.000",
          tanggal: defaultDate,
          rekening: rekeningBroadcast,
          rekening_rt: rekeningBroadcast,
          kegiatan: kegiatan || "Kerja Bakti / Rapat Warga",
          nama_kegiatan: kegiatan || "Kerja Bakti / Rapat Warga",
          lokasi: lokasi || "Balai RT / Lingkungan RT",
        });

        const job: WhatsAppQueueJob = {
          id: "JOB-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
          target: item.target,
          recipientName: item.recipientName,
          message: rendered,
          status: "pending",
          retryCount: 0,
          maxRetries: 3,
          createdAt: new Date().toISOString(),
          type: "broadcast",
          dismissedAlert: false,
        };
        whatsappQueue.unshift(job);
        enqueuedJobs.push(job);
      }
      saveQueue();
      setImmediate(processWhatsAppQueue);
      recordActivityLog(
        (req as any).user,
        "WhatsApp",
        "Broadcast WA",
        `Menjadwalkan broadcast WhatsApp ke ${targetList.length} penerima.`
      );

      return res.json({
        success: true,
        total: targetList.length,
        count: targetList.length,
        message: `${targetList.length} pesan broadcast berhasil dijadwalkan ke antrean pengiriman background dengan proteksi Auto-Retry.`,
        jobs: enqueuedJobs,
      });
    }
  );

  // 3. Direct custom notification endpoint
  app.post(
    "/api/fonnte/send-notification",
    requireAuth,
    requireRole(OFFICER_ROLES),
    async (req, res) => {
      const { target, message, token, recipientName } = req.body;
      const activeToken =
        token && !String(token).startsWith("••••")
          ? String(token).trim()
          : cachedFonnteToken || localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || "";

      const cleanTarget = formatIndonesianPhone(target);
      if (!isValidPhoneDigits(cleanTarget)) {
        return res.status(400).json({
          success: false,
          message: "Nomor WhatsApp tujuan tidak valid (minimal 10 digit format Indonesia).",
        });
      }

      if (!message || !String(message).trim()) {
        return res.status(400).json({ success: false, message: "Pesan tidak boleh kosong." });
      }

      const result = await sendFonnteMessage(cleanTarget, message, activeToken);
      recordActivityLog(
        (req as any).user,
        "WhatsApp",
        "Kirim Notifikasi Langsung",
        `Mengirim pesan langsung ke ${recipientName || cleanTarget} (${result.success ? "Terkirim" : "Masuk Antrean"}).`
      );
      if (!result.success) {
        const queuedJob = enqueueMessage(
          cleanTarget,
          recipientName || "Warga RT",
          message,
          "notifikasi_langsung"
        );
        return res.json({
          success: false,
          queued: true,
          jobId: queuedJob?.id,
          message: `Pengiriman langsung gagal (${result.error}). Pesan otomatis dimasukkan ke Antrean Auto-Retry.`,
        });
      }

      return res.json(result);
    }
  );

  // 4. Test Bot Simulator endpoint
  app.post(
    "/api/fonnte/test-bot",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { message, sender } = req.body;
      const responseText = processBotIncomingMessage(message, sender || "6281234567890");
      return res.json({
        success: true,
        message,
        reply: responseText,
      });
    }
  );

  // 4b. Real-time Fonnte Device Status Endpoint
  app.all(
    "/api/fonnte/device-status",
    requireAuth,
    requireRole(OFFICER_ROLES),
    async (req, res) => {
      const tokenParam = String((req.query?.token as string) || req.body?.token || "").trim();
      const token =
        tokenParam && !tokenParam.startsWith("••••")
          ? tokenParam
          : (cachedFonnteToken || localSettings?.TOKEN_FONNTE || process.env.FONNTE_TOKEN || "").trim();

      if (!token) {
        return res.json({
          success: true,
          hasToken: false,
          online: false,
          status: "unconfigured",
          device_status: "unconfigured",
          message: "Token Fonnte belum dikonfigurasi di menu Pengaturan.",
        });
      }

      try {
        const fonnteResponse = await axios.post(
          "https://api.fonnte.com/device",
          {},
          {
            headers: { Authorization: token },
            timeout: 9000,
            validateStatus: () => true,
          }
        );

        if (
          fonnteResponse.status === 200 &&
          fonnteResponse.data &&
          fonnteResponse.data.status !== false
        ) {
          const rawStatus = String(fonnteResponse.data.device_status || "").toLowerCase();
          const isOnline = rawStatus === "connect" || rawStatus === "connected";

          return res.json({
            success: true,
            hasToken: true,
            online: isOnline,
            status: isOnline ? "online" : "offline",
            device_status:
              fonnteResponse.data.device_status || (isOnline ? "connect" : "disconnect"),
            device: fonnteResponse.data.device || "",
            name: fonnteResponse.data.name || "Perangkat WhatsApp RT",
            expired: fonnteResponse.data.expired || null,
            quota: fonnteResponse.data.quota || fonnteResponse.data.messages || null,
            package: fonnteResponse.data.package || null,
            message: isOnline
              ? "Perangkat WhatsApp Terhubung & Siap Mengirim Pesan"
              : "Perangkat Fonnte Terputus (Scan QR Diperlukan di Dashboard Fonnte)",
          });
        }
        const reason =
          fonnteResponse.data?.reason ||
          fonnteResponse.data?.message ||
          `HTTP ${fonnteResponse.status}: Perangkat terputus atau token tidak valid.`;
        return res.json({
          success: true,
          hasToken: true,
          online: false,
          status: "offline",
          device_status: fonnteResponse.data?.device_status || "disconnect",
          message: reason,
        });
      } catch (err: any) {
        return res.json({
          success: false,
          hasToken: true,
          online: false,
          status: "error",
          device_status: "error",
          message: `Koneksi ke server Fonnte gagal: ${err.message}`,
        });
      }
    }
  );

  // 5-10. WhatsApp Queue Management Endpoints
  app.get(
    "/api/fonnte/queue",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const requestedLimit = Number(req.query?.limit || 300);
      const limit = Number.isFinite(requestedLimit)
        ? Math.min(Math.max(20, Math.round(requestedLimit)), 500)
        : 300;
      const stats = {
        total: whatsappQueue.length,
        pending: whatsappQueue.filter((i) => i.status === "pending").length,
        sending: whatsappQueue.filter((i) => i.status === "sending").length,
        sent: whatsappQueue.filter((i) => i.status === "sent").length,
        retrying: whatsappQueue.filter((i) => i.status === "retrying").length,
        failed: whatsappQueue.filter((i) => i.status === "failed").length,
        alertsCount: whatsappQueue.filter((i) => i.status === "failed" && !i.dismissedAlert).length,
      };
      const alerts = whatsappQueue.filter((i) => i.status === "failed" && !i.dismissedAlert);

      return res.json({
        success: true,
        items: whatsappQueue.slice(0, limit),
        totalStored: whatsappQueue.length,
        truncated: whatsappQueue.length > limit,
        stats,
        alerts,
      });
    }
  );

  app.post(
    "/api/fonnte/queue/add",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { items, token } = req.body;
      if (token && typeof token === "string" && token.trim() && !token.startsWith("••••")) {
        cachedFonnteToken = token.trim();
      }
      if (!Array.isArray(items) || items.length === 0) {
        return res.status(400).json({ success: false, message: "Daftar pesan tidak boleh kosong." });
      }

      const newJobs: WhatsAppQueueJob[] = [];
      for (const it of items) {
        const cleanTarget = formatIndonesianPhone(it.target || "");
        if (!isValidPhoneDigits(cleanTarget)) continue;
        const job: WhatsAppQueueJob = {
          id: "JOB-" + Date.now() + "-" + Math.random().toString(36).substring(2, 7),
          target: cleanTarget,
          recipientName: it.recipientName || "Warga RT",
          message: it.message || "",
          status: "pending",
          retryCount: 0,
          maxRetries: 3,
          createdAt: new Date().toISOString(),
          type: it.type || "broadcast",
          dismissedAlert: false,
        };
        whatsappQueue.unshift(job);
        newJobs.push(job);
      }
      saveQueue();
      setImmediate(processWhatsAppQueue);

      return res.json({
        success: true,
        count: newJobs.length,
        message: `${newJobs.length} pesan berhasil dimasukkan ke antrean pengiriman background.`,
      });
    }
  );

  app.post(
    "/api/fonnte/queue/retry",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { id } = req.body;
      let count = 0;
      const now = Date.now();
      whatsappQueue.forEach((item) => {
        if (!id || item.id === id) {
          const isStuckSending =
            item.status === "sending" &&
            now - new Date(item.lastAttempt || item.createdAt || 0).getTime() > 120000;
          if (item.status === "failed" || item.status === "retrying" || isStuckSending) {
            item.status = "pending";
            item.retryCount = 0;
            item.nextRetryAt = Date.now();
            item.dismissedAlert = false;
            item.error = undefined;
            count++;
          }
        }
      });
      saveQueue();
      setImmediate(processWhatsAppQueue);

      return res.json({
        success: true,
        count,
        message:
          count > 0
            ? `${count} pesan telah dijadwalkan ulang untuk dicoba kirim kembali.`
            : "Tidak ada pesan gagal yang perlu dijadwalkan ulang.",
      });
    }
  );

  app.post(
    "/api/fonnte/queue/clear",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { filter } = req.body;
      const prev = whatsappQueue.length;
      if (filter === "all") {
        whatsappQueue = [];
        saveQueue();
        return res.json({ success: true, message: `Semua (${prev}) antrean telah dikosongkan.` });
      }
      if (filter === "failed") {
        whatsappQueue = whatsappQueue.filter((i) => i.status !== "failed");
        saveQueue();
        return res.json({
          success: true,
          message: `${prev - whatsappQueue.length} pesan gagal telah dibersihkan.`,
        });
      }
      whatsappQueue = whatsappQueue.filter((i) => i.status !== "sent" && i.status !== "failed");
      saveQueue();
      return res.json({
        success: true,
        message: `${prev - whatsappQueue.length} riwayat pesan (terkirim & gagal) telah dibersihkan.`,
      });
    }
  );

  app.post(
    "/api/fonnte/queue/delete",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { id } = req.body;
      if (!id) return res.status(400).json({ success: false, message: "ID pesan diperlukan." });
      const prev = whatsappQueue.length;
      whatsappQueue = whatsappQueue.filter((i) => i.id !== id);
      saveQueue();
      return res.json({
        success: true,
        message:
          prev !== whatsappQueue.length
            ? "Pesan berhasil dihapus dari antrean."
            : "Pesan tidak ditemukan.",
      });
    }
  );

  app.post(
    "/api/fonnte/alerts/dismiss",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { id } = req.body;
      if (id) {
        const target = whatsappQueue.find((i) => i.id === id);
        if (target) target.dismissedAlert = true;
      } else {
        whatsappQueue.forEach((i) => {
          if (i.status === "failed") i.dismissedAlert = true;
        });
      }
      saveQueue();
      return res.json({ success: true, message: "Notifikasi alert berhasil ditutup." });
    }
  );

  app.post(
    "/api/fonnte/queue/simulate-failure",
    requireAuth,
    requireRole(OFFICER_ROLES),
    (req, res) => {
      const { target, recipientName, message } = req.body;
      const cleanTarget = formatIndonesianPhone(target || "081298765432");
      const job: WhatsAppQueueJob = {
        id: "SIM-" + Date.now() + "-" + Math.random().toString(36).substring(2, 6),
        target: cleanTarget || "6281298765432",
        recipientName: recipientName || "Bpk. Hendra (Simulasi Pengurus)",
        message:
          message ||
          `Pemberitahuan Undangan Rapat Warga RT ${localSettings.RT || "004"} (Simulasi Pengujian Auto-Retry)`,
        status: "failed",
        retryCount: 3,
        maxRetries: 3,
        lastAttempt: new Date().toISOString(),
        error: "Batas percobaan (3x) terlampaui: Perangkat WhatsApp offline / Nomor tidak terdaftar",
        createdAt: new Date().toISOString(),
        type: "broadcast",
        dismissedAlert: false,
      };
      whatsappQueue.unshift(job);
      saveQueue();
      return res.json({
        success: true,
        job,
        message:
          "Simulasi pesan gagal (batas 3x percobaan terlampaui) berhasil dibuat untuk menguji alert Dashboard.",
      });
    }
  );

  // 11. Gemini Chatbot Endpoint (Protected & Model-Safe)
  const ai = new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: {
      headers: {
        "User-Agent": "aistudio-build",
      },
    },
  });

  app.post("/api/gemini/chat", requireAuth, async (req, res) => {
    try {
      const actor = (req as any).user;
      const rl = geminiRateLimiter(`gemini-chat:${actor?.ID_USER || req.ip || "anon"}`);
      if (!rl.allowed) {
        return res.status(429).json({
          success: false,
          message: `Terlalu banyak permintaan ke asisten AI. Silakan tunggu ${rl.retryAfterSec} detik.`,
        });
      }

      const { messages, roleId, model: requestedModel } = req.body;

      if (!Array.isArray(messages) || messages.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Daftar percakapan tidak boleh kosong.",
        });
      }
      if (messages.length > 40) {
        return res.status(400).json({
          success: false,
          message: "Riwayat percakapan melebihi batas 40 pesan dalam satu sesi.",
        });
      }

      if (!process.env.GEMINI_API_KEY) {
        return res.status(503).json({
          success: false,
          message: "Layanan asisten AI sedang tidak tersedia (API key server belum aktif).",
        });
      }

      const rt = localSettings.RT || "004";
      const rw = localSettings.RW || "003";
      const kel = localSettings.KELURAHAN_DESA || "Kutabanjarnegara";
      const kec = localSettings.KECAMATAN || "Banjarnegara";
      const kab = localSettings.KABUPATEN_KOTA || "Banjarnegara";

      const rolePresets: Record<
        string,
        { roleName: string; defaultModel: string; prompt: string }
      > = {
        administrasi: {
          roleName: "Asisten Administrasi & Layanan Warga",
          defaultModel: "gemini-3.8-flash",
          prompt: `Anda adalah Asisten Administrasi RT & Layanan Warga untuk Rukun Tetangga (RT) ${rt} / RW ${rw}, Kelurahan ${kel}, Kecamatan ${kec}, Kabupaten ${kab}.
Pengurus RT saat ini:
- Ketua RT: ${localSettings.KETUA_RT || "Efendi Sutoyo"}
- Sekretaris RT: ${localSettings.SEKRETARIS || "Sarwono"}
- Bendahara RT: ${localSettings.BENDAHARA || "Mukhlisin"}

Tugas utama Anda:
1. Membantu warga dan pengurus perihal persyaratan surat (Surat Keterangan Pengantar KTP, KK, Domisili, SKU, SKTM, Pengantar Nikah NA).
2. Menjelaskan mekanisme iuran RT, penanganan pengaduan lingkungan, keamanan ronda, dan kebersihan.
3. Jawab dengan sopan, ramah, solutif, berbahasa Indonesia yang baik dan rapi.`,
        },
        "penyusun-surat": {
          roleName: "Penyusun Draf Surat & Broadcast WhatsApp",
          defaultModel: "gemini-3.8-flash",
          prompt: `Anda adalah Ahli Penyusunan Draf Surat Resmi, Pengumuman Warga, dan Pesan Siaran (Broadcast) WhatsApp untuk RT ${rt} / RW ${rw}.
Tugas Anda:
1. Membuat draf pesan WhatsApp yang komunikatif dan sopan dengan formatting WhatsApp (*tebal*, _miring_, poin •).
2. Menyisipkan tag variabel dinamis seperti {nama}, {bulan}, {nominal}, {tanggal}, {kegiatan}, {lokasi}, dan {rekening} agar langsung dapat digunakan di fitur Broadcast WA.
3. Membuat draf surat permohonan resmi, undangan rapat warga, dan notulen.`,
        },
        "konsultan-regulasi": {
          roleName: "Konsultan Regulasi & Problem Solver RT/RW",
          defaultModel: "gemini-4-hydrogen",
          prompt: `Anda adalah Konsultan Ahli Tata Kelola RT/RW, Regulasi Kemasyarakatan, Mediasi Perselisihan Warga, dan Solusi Kebijakan Lingkungan untuk RT ${rt} / RW ${rw}.
Tugas Anda:
1. Menganalisis masalah kompleks kemasyarakatan (batas pekarangan, parkir lingkungan, kebisingan, pengelolaan sampah).
2. Memberikan rekomendasi berlandaskan musyawarah mufakat, tata tertib RT, dan regulasi pemerintah daerah.
3. Gunakan penalaran terstruktur, objektif, dan adil bagi seluruh pihak.`,
        },
        cepat: {
          roleName: "Asisten Tanya Jawab Kilat",
          defaultModel: "gemini-3.1-flash-lite",
          prompt: `Anda adalah Asisten Kilat RT ${rt} / RW ${rw}. Jawablah secara singkat, to the point, padat, dan jelas tanpa basa-basi panjang.`,
        },
      };

      const selectedRole = rolePresets[roleId] || rolePresets["administrasi"];
      const allowedModels = new Set([
        "gemini-4-hydrogen",
        "gemini-3.8-flash",
        "gemini-3.1-flash-lite",
        "gemini-3.5-flash",
      ]);

      const initialModel =
        requestedModel && allowedModels.has(requestedModel)
          ? requestedModel
          : selectedRole.defaultModel;
      const systemInstruction = selectedRole.prompt;

      for (const m of messages) {
        const textVal = String(m?.text || m?.content || "").trim();
        if (textVal.length > 4000) {
          return res.status(400).json({
            success: false,
            message: "Panjang setiap pesan maksimal 4.000 karakter.",
          });
        }
      }

      // Filter empty turns and guarantee conversation ends with a user turn
      const contents = messages
        .filter((m: any) => String(m?.text || m?.content || "").trim().length > 0)
        .slice(-30)
        .map((m: any) => ({
          role: m.role === "model" || m.role === "assistant" ? "model" : "user",
          parts: [{ text: String(m.text || m.content || "").trim() }],
        }));

      if (contents.length === 0) {
        return res.status(400).json({
          success: false,
          message: "Pesan tidak boleh kosong.",
        });
      }

      const callModel = async (modelId: string) => {
        const config: Record<string, any> = { systemInstruction };
        if (!modelId.startsWith("gemini-4")) {
          config.temperature = 0.7;
        }
        return ai.models.generateContent({
          model: modelId,
          contents,
          config,
        });
      };

      let usedModel = initialModel;
      let response;
      try {
        response = await callModel(usedModel);
      } catch (primaryErr: any) {
        if (usedModel !== "gemini-3.8-flash") {
          console.warn(
            `[GEMINI CHAT] Primary model ${usedModel} failed (${primaryErr.message}), falling back to gemini-3.8-flash`
          );
          usedModel = "gemini-3.8-flash";
          response = await callModel(usedModel);
        } else {
          throw primaryErr;
        }
      }

      return res.json({
        success: true,
        text: response.text || "",
        model: usedModel,
        roleId: roleId || "administrasi",
        roleName: selectedRole.roleName,
      });
    } catch (err: any) {
      console.error("[GEMINI CHAT EXCEPTION]:", err.message);
      const isQuota =
        String(err.message || "").includes("429") ||
        String(err.message || "").includes("RESOURCE_EXHAUSTED");
      return res.status(isQuota ? 429 : 500).json({
        success: false,
        message: isQuota
          ? "Kuota layanan AI sedang sibuk. Silakan coba lagi sebentar atau pilih mode Asisten Cepat."
          : "Gagal memproses permintaan ke asisten AI. Silakan coba lagi.",
      });
    }
  });

  app.post(
    "/api/gemini/extract-kk",
    requireAuth,
    requireRole(WARGA_EDITOR_ROLES),
    async (req, res) => {
      try {
        const actor = (req as any).user;
        const rl = geminiRateLimiter(`gemini-extract:${actor?.ID_USER || req.ip || "anon"}`);
        if (!rl.allowed) {
          return res.status(429).json({
            success: false,
            message: `Terlalu banyak permintaan ekstraksi dokumen. Silakan tunggu ${rl.retryAfterSec} detik.`,
          });
        }
        const { fileBase64, mimeType, fileName } = req.body || {};
        if (!fileBase64 || typeof fileBase64 !== "string") {
          return res.status(400).json({
            success: false,
            message: "Berkas gambar atau PDF Kartu Keluarga wajib diunggah.",
          });
        }

        let normalizedMime = String(mimeType || "").trim().toLowerCase();
        if (normalizedMime === "image/jpg") normalizedMime = "image/jpeg";
        const allowedMimes = new Set([
          "image/jpeg",
          "image/png",
          "image/webp",
          "image/heic",
          "image/heif",
          "application/pdf",
        ]);
        if (!allowedMimes.has(normalizedMime)) {
          return res.status(400).json({
            success: false,
            message: "Format berkas tidak didukung. Gunakan gambar (JPG, PNG, WEBP) atau PDF.",
          });
        }

        const cleanBase64 = fileBase64.replace(/^data:[^;]+;base64,/i, "").replace(/\s+/g, "");
        if (!cleanBase64) {
          return res.status(400).json({
            success: false,
            message: "Isi berkas tidak valid atau kosong.",
          });
        }

        const decodedBytes = Buffer.byteLength(cleanBase64, "base64");
        const maxBytes = 15 * 1024 * 1024; // 15MB raw limit
        if (decodedBytes > maxBytes) {
          return res.status(400).json({
            success: false,
            message: "Ukuran berkas terlalu besar (maksimal 15 MB).",
          });
        }

        if (!process.env.GEMINI_API_KEY) {
          return res.status(503).json({
            success: false,
            message:
              "Layanan ekstraksi Kartu Keluarga belum aktif. Pastikan GEMINI_API_KEY telah dikonfigurasi di Settings > Secrets.",
          });
        }

        const responseSchema = {
          type: Type.OBJECT,
          properties: {
            isValidKK: { type: Type.BOOLEAN },
            notes: { type: Type.STRING },
            kk: {
              type: Type.OBJECT,
              properties: {
                NOMOR_KK: { type: Type.STRING },
                ALAMAT: { type: Type.STRING },
                RT: { type: Type.STRING },
                RW: { type: Type.STRING },
                DESA_KELURAHAN: { type: Type.STRING },
                KECAMATAN: { type: Type.STRING },
                KABUPATEN_KOTA: { type: Type.STRING },
                PROVINSI: { type: Type.STRING },
              },
              required: [
                "NOMOR_KK",
                "ALAMAT",
                "RT",
                "RW",
                "DESA_KELURAHAN",
                "KECAMATAN",
                "KABUPATEN_KOTA",
                "PROVINSI",
              ],
            },
            members: {
              type: Type.ARRAY,
              items: {
                type: Type.OBJECT,
                properties: {
                  NIK: { type: Type.STRING },
                  NAMA_LENGKAP: { type: Type.STRING },
                  JENIS_KELAMIN: { type: Type.STRING },
                  TEMPAT_LAHIR: { type: Type.STRING },
                  TANGGAL_LAHIR: { type: Type.STRING },
                  AGAMA: { type: Type.STRING },
                  PENDIDIKAN: { type: Type.STRING },
                  PEKERJAAN: { type: Type.STRING },
                  GOLONGAN_DARAH: { type: Type.STRING },
                  STATUS_PERKAWINAN: { type: Type.STRING },
                  HUBUNGAN_KELUARGA: { type: Type.STRING },
                  KEWARGANEGARAAN: { type: Type.STRING },
                  NOMOR_PASPOR: { type: Type.STRING },
                  NOMOR_KITAS_KITAP: { type: Type.STRING },
                  NAMA_AYAH: { type: Type.STRING },
                  NAMA_IBU: { type: Type.STRING },
                },
                required: [
                  "NIK",
                  "NAMA_LENGKAP",
                  "JENIS_KELAMIN",
                  "TEMPAT_LAHIR",
                  "TANGGAL_LAHIR",
                  "AGAMA",
                  "HUBUNGAN_KELUARGA",
                ],
              },
            },
          },
          required: ["isValidKK", "kk", "members"],
        };

        const systemInstruction = `Anda adalah sistem ekstraksi data dokumen Kartu Keluarga (KK) Republik Indonesia (Dukcapil) dengan tingkat akurasi tinggi.
Tugas Anda:
1. Baca seluruh informasi header Kartu Keluarga: Nomor KK (16 digit), Alamat, RT, RW, Desa/Kelurahan, Kecamatan, Kabupaten/Kota, Provinsi.
2. Baca seluruh baris anggota keluarga pada tabel atas (Nama Lengkap, NIK, Jenis Kelamin, Tempat Lahir, Tanggal Lahir, Agama, Pendidikan, Jenis Pekerjaan, Golongan Darah) dan gabungkan dengan baris nomor urut yang sama pada tabel bawah (Status Perkawinan, Status Hubungan Dalam Keluarga, Kewarganegaraan, No. Paspor, No. KITAS/KITAP, Nama Ayah, Nama Ibu).
3. Aturan normalisasi ketat:
   - NOMOR_KK dan NIK: hanya angka (16 digit bila terbaca jelas).
   - JENIS_KELAMIN: hanya "Laki-laki" atau "Perempuan".
   - TANGGAL_LAHIR: konversi ke format ISO YYYY-MM-DD (misal 20-05-1985 menjadi 1985-05-20).
   - KEWARGANEGARAAN: "WNI" atau "WNA".
   - GOLONGAN_DARAH: "A", "B", "AB", "O", atau "TIDAK TAHU".
   - AGAMA: "Islam", "Kristen", "Katolik", "Hindu", "Buddha", "Konghucu", atau "Kepercayaan".
   - STATUS_PERKAWINAN: "Belum Kawin", "Kawin", "Cerai Hidup", atau "Cerai Mati".
   - HUBUNGAN_KELUARGA: "Kepala Keluarga", "Istri", "Anak", "Menantu", "Cucu", "Orang Tua", "Famili Lain", "Pembantu", atau "Lainnya".
   - Jangan pernah mengarang data anggota keluarga yang tidak tercantum di dokumen. Jika kolom bernilai "-" atau kosong, isi string kosong "".
   - Jika berkas bukan Kartu Keluarga atau tidak terbaca sama sekali, set isValidKK=false dan jelaskan alasannya pada notes.`;

        const promptText = `Ekstrak seluruh data Kartu Keluarga (header KK dan semua anggota keluarga) dari berkas "${String(fileName || "kartu-keluarga")}" berikut menjadi JSON sesuai skema.`;

        const invokeExtraction = async (modelId: string) => {
          return ai.models.generateContent({
            model: modelId,
            contents: {
              parts: [
                {
                  inlineData: {
                    mimeType: normalizedMime,
                    data: cleanBase64,
                  },
                },
                { text: promptText },
              ],
            },
            config: {
              systemInstruction,
              responseMimeType: "application/json",
              responseSchema,
            },
          });
        };

        let response;
        try {
          response = await invokeExtraction("gemini-4-hydrogen");
        } catch (primaryErr: any) {
          const msg = String(primaryErr?.message || "");
          if (msg.includes("429") || msg.includes("RESOURCE_EXHAUSTED")) {
            throw primaryErr;
          }
          console.warn(
            `[GEMINI EXTRACT KK] Primary model gemini-4-hydrogen failed (${msg}), falling back to gemini-3.8-flash`
          );
          response = await invokeExtraction("gemini-3.8-flash");
        }

        const rawText = response.text || "";
        let parsed: any;
        try {
          parsed = JSON.parse(rawText);
        } catch {
          return res.status(422).json({
            success: false,
            message: "Hasil pembacaan dokumen tidak valid. Pastikan foto atau PDF Kartu Keluarga terlihat jelas.",
          });
        }

        const normalizeGender = (val: any) => {
          const s = String(val || "").trim().toLowerCase();
          if (s === "p" || s.includes("perempuan") || s.includes("wanita")) return "Perempuan";
          return "Laki-laki";
        };

        const normalizeAgama = (val: any) => {
          const s = String(val || "").trim().toLowerCase();
          if (s.includes("islam")) return "Islam";
          if (s.includes("katolik")) return "Katolik";
          if (s.includes("kristen") || s.includes("protestan")) return "Kristen";
          if (s.includes("hindu")) return "Hindu";
          if (s.includes("buddh") || s.includes("budh")) return "Buddha";
          if (s.includes("konghucu") || s.includes("khonghucu")) return "Konghucu";
          if (s.includes("kepercayaan")) return "Kepercayaan";
          return "Islam";
        };

        const normalizePendidikan = (val: any) => {
          const raw = String(val || "").trim();
          const s = raw.toLowerCase().replace(/\s+/g, " ");
          if (!s || s === "-") return "Tamat SD/Sederajat";
          if (s.includes("tidak") && s.includes("belum")) return "Tidak/Belum Sekolah";
          if (s.includes("belum tamat sd")) return "Belum Tamat SD/Sederajat";
          if (s.includes("tamat sd")) return "Tamat SD/Sederajat";
          if (s.includes("sltp") || s.includes("smp")) return "SLTP/Sederajat";
          if (s.includes("slta") || s.includes("sma") || s.includes("smk")) return "SLTA/Sederajat";
          if (s.includes("diploma i/ii") || s.includes("diploma i ") || s === "d1" || s === "d2") return "Diploma I/II";
          if (s.includes("diploma iii") || s.includes("akademi") || s.includes("sarjana muda") || s === "d3")
            return "Akademi/Diploma III/Sarjana Muda";
          if (s.includes("diploma iv") || s.includes("strata i") || s === "s1" || s === "d4")
            return "Diploma IV/Strata I";
          if (s.includes("strata ii") || s === "s2") return "Strata II";
          if (s.includes("strata iii") || s === "s3") return "Strata III";
          return raw;
        };

        const normalizePekerjaan = (val: any) => {
          const raw = String(val || "").trim();
          const s = raw.toLowerCase().replace(/\s+/g, " ");
          if (!s || s === "-") return "Belum/Tidak Bekerja";
          if (s.includes("belum") || s.includes("tidak bekerja")) return "Belum/Tidak Bekerja";
          if (s.includes("pelajar") || s.includes("mahasiswa")) return "Pelajar/Mahasiswa";
          if (s.includes("rumah tangga") || s === "irt") return "Mengurus Rumah Tangga";
          if (s.includes("pensiun")) return "Pensiunan";
          if (s.includes("pegawai negeri") || s === "pns" || s === "asn") return "Pegawai Negeri Sipil";
          if (s.includes("tentara") || s === "tni") return "Tentara Nasional Indonesia";
          if (s.includes("kepolisian") || s === "polri") return "Kepolisian RI";
          if (s.includes("perdagangan") || s.includes("pedagang")) return "Perdagangan";
          if (s.includes("petani") || s.includes("pekebun")) return "Petani/Pekebun";
          if (s.includes("peternak")) return "Peternak";
          if (s.includes("nelayan")) return "Nelayan/Perikanan";
          if (s.includes("bumn") || s.includes("bumd")) return "Karyawan BUMN";
          if (s.includes("swasta")) return "Karyawan Swasta";
          if (s.includes("wiraswasta") || s.includes("wirausaha")) return "Wiraswasta";
          if (s.includes("buruh")) return "Buruh Harian Lepas";
          if (s.includes("guru")) return "Guru";
          if (s.includes("dosen")) return "Dosen";
          if (s.includes("kesehatan") || s.includes("dokter") || s.includes("perawat") || s.includes("bidan"))
            return "Tenaga Kesehatan";
          if (s.includes("sopir") || s.includes("pengemudi")) return "Sopir";
          if (s.includes("perangkat desa")) return "Perangkat Desa";
          return raw;
        };

        const normalizeGolDarah = (val: any) => {
          const s = String(val || "").trim().toUpperCase();
          if (["A", "B", "AB", "O"].includes(s)) return s;
          return "TIDAK TAHU";
        };

        const normalizeKawin = (val: any) => {
          const s = String(val || "").trim().toLowerCase();
          if (s.includes("belum")) return "Belum Kawin";
          if (s.includes("cerai hidup")) return "Cerai Hidup";
          if (s.includes("cerai mati")) return "Cerai Mati";
          if (s.includes("kawin")) return "Kawin";
          return "Belum Kawin";
        };

        const normalizeHubungan = (val: any) => {
          const s = String(val || "").trim().toLowerCase();
          if (s.includes("kepala")) return "Kepala Keluarga";
          if (s.includes("istri")) return "Istri";
          if (s.includes("anak")) return "Anak";
          if (s.includes("menantu")) return "Menantu";
          if (s.includes("cucu")) return "Cucu";
          if (s.includes("orang tua")) return "Orang Tua";
          if (s.includes("famili")) return "Famili Lain";
          if (s.includes("pembantu")) return "Pembantu";
          return "Lainnya";
        };

        const padRtRw = (val: any) => {
          const digits = String(val || "").replace(/\D/g, "");
          if (!digits) return "";
          return digits.length <= 3 ? digits.padStart(3, "0") : digits;
        };

        const rawKk = parsed?.kk || {};
        const cleanKk = {
          NOMOR_KK: String(rawKk.NOMOR_KK || "").replace(/\D/g, ""),
          ALAMAT: String(rawKk.ALAMAT || "").trim(),
          RT: padRtRw(rawKk.RT),
          RW: padRtRw(rawKk.RW),
          DESA_KELURAHAN: String(rawKk.DESA_KELURAHAN || "").trim(),
          KECAMATAN: String(rawKk.KECAMATAN || "").trim(),
          KABUPATEN_KOTA: String(rawKk.KABUPATEN_KOTA || "").trim(),
          PROVINSI: String(rawKk.PROVINSI || "").trim(),
        };

        const rawMembers = Array.isArray(parsed?.members) ? parsed.members : [];
        const cleanMembers = rawMembers
          .filter((m: any) => m && String(m.NAMA_LENGKAP || "").trim().length > 0)
          .map((m: any) => {
            const cleanField = (v: any) => {
              const s = String(v || "").trim();
              return s === "-" ? "" : s;
            };
            const kew = String(m.KEWARGANEGARAAN || "").trim().toUpperCase();
            return {
              NIK: String(m.NIK || "").replace(/\D/g, ""),
              NAMA_LENGKAP: String(m.NAMA_LENGKAP || "").trim().replace(/\s+/g, " "),
              JENIS_KELAMIN: normalizeGender(m.JENIS_KELAMIN),
              TEMPAT_LAHIR: cleanField(m.TEMPAT_LAHIR),
              TANGGAL_LAHIR: normalizeDateString(m.TANGGAL_LAHIR) || "",
              AGAMA: normalizeAgama(m.AGAMA),
              PENDIDIKAN: normalizePendidikan(m.PENDIDIKAN),
              PEKERJAAN: normalizePekerjaan(m.PEKERJAAN),
              GOLONGAN_DARAH: normalizeGolDarah(m.GOLONGAN_DARAH),
              STATUS_PERKAWINAN: normalizeKawin(m.STATUS_PERKAWINAN),
              HUBUNGAN_KELUARGA: normalizeHubungan(m.HUBUNGAN_KELUARGA),
              KEWARGANEGARAAN: kew === "WNA" ? "WNA" : "WNI",
              NOMOR_PASPOR: cleanField(m.NOMOR_PASPOR),
              NOMOR_KITAS_KITAP: cleanField(m.NOMOR_KITAS_KITAP),
              NAMA_AYAH: cleanField(m.NAMA_AYAH),
              NAMA_IBU: cleanField(m.NAMA_IBU),
            };
          });

        if (parsed?.isValidKK === false && cleanMembers.length === 0) {
          return res.status(422).json({
            success: false,
            message:
              parsed?.notes ||
              "Dokumen tidak dikenali sebagai Kartu Keluarga atau teks tidak terbaca dengan jelas.",
          });
        }

        if (cleanMembers.length === 0 && !cleanKk.NOMOR_KK) {
          return res.status(422).json({
            success: false,
            message:
              "Tidak ada data Kartu Keluarga yang berhasil dibaca. Coba unggah foto/PDF yang lebih jelas dan tidak terpotong.",
          });
        }

        return res.json({
          success: true,
          notes: String(parsed?.notes || "").trim(),
          kk: cleanKk,
          members: cleanMembers,
        });
      } catch (err: any) {
        console.error("[GEMINI EXTRACT KK EXCEPTION]:", err?.message || err);
        const errMsg = String(err?.message || "");
        const isQuota = errMsg.includes("429") || errMsg.includes("RESOURCE_EXHAUSTED");
        return res.status(isQuota ? 429 : 500).json({
          success: false,
          message: isQuota
            ? "Kuota layanan AI sedang sibuk. Silakan coba lagi dalam beberapa saat."
            : "Gagal mengekstrak data Kartu Keluarga. Pastikan gambar atau PDF jelas dan tidak buram.",
        });
      }
    }
  );

  // Explicit 404 JSON handler for unmatched API routes so SPA fallback never returns HTML 200
  app.all("/api/*", (_req, res) => {
    return res.status(404).json({
      success: false,
      message: "Endpoint API tidak ditemukan.",
    });
  });

  // Vite middleware for development
  if (process.env.NODE_ENV !== "production") {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(
      express.static(distPath, {
        maxAge: "7d",
        setHeaders: (res, filePath) => {
          if (filePath.includes(`${path.sep}assets${path.sep}`)) {
            res.setHeader("Cache-Control", "public, max-age=31536000, immutable");
          }
        },
      })
    );
    app.get("*", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.use((err: any, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (!err) return next();
    if (res.headersSent) return next(err);

    if (err?.type === "entity.parse.failed" || (err instanceof SyntaxError && "body" in err)) {
      return res.status(400).json({
        success: false,
        message: "Format JSON pada permintaan tidak valid.",
      });
    }

    if (err?.type === "entity.too.large" || err?.status === 413) {
      return res.status(413).json({
        success: false,
        message: "Ukuran berkas atau payload melebihi batas maksimal (25 MB).",
      });
    }

    console.error("[EXPRESS ERROR]:", err?.message || err);
    return res.status(typeof err?.status === "number" ? err.status : 500).json({
      success: false,
      message: "Terjadi kesalahan internal pada server.",
    });
  });

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
  });
}

startServer();
