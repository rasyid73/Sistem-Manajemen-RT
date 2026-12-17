/* eslint-disable @typescript-eslint/no-explicit-any */

let inMemoryAuthToken: string | null = null;

export function setAuthToken(token: string | null) {
  inMemoryAuthToken = token || null;
}

export function getAuthToken(): string | null {
  return inMemoryAuthToken;
}

function buildHeaders(extra: Record<string, string> = {}): Record<string, string> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...extra,
  };
  if (inMemoryAuthToken) {
    headers['Authorization'] = `Bearer ${inMemoryAuthToken}`;
  }
  return headers;
}

async function requestJson(
  url: string,
  options: RequestInit = {},
  isAuthEndpoint = false,
  timeoutMs = 25000
): Promise<any> {
  const response = await fetch(url, {
    credentials: 'include',
    signal: AbortSignal.timeout(timeoutMs),
    ...options,
    headers: buildHeaders(
      (options.headers as Record<string, string>) || {}
    ),
  }).catch((err) => {
    if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
      throw new Error('Permintaan ke server melebihi batas waktu. Periksa koneksi Anda.');
    }
    throw new Error(`Koneksi gagal: "${err.message}". Pastikan server aktif.`);
  });

  if (response.status === 401 && !isAuthEndpoint) {
    inMemoryAuthToken = null;
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('rt_unauthorized'));
    }
  }

  let data: any = null;
  const rawText = await response.text().catch(() => '');
  if (rawText) {
    try {
      data = JSON.parse(rawText);
    } catch {
      data = { message: rawText.substring(0, 300) };
    }
  } else {
    data = { message: `HTTP error! status: ${response.status}` };
  }

  if (!response.ok) {
    const msg = data?.message || `HTTP error! status: ${response.status}`;
    const detail = data?.details ? ` | Details: ${JSON.stringify(data.details)}` : '';
    throw new Error(`${msg}${detail}`);
  }

  return data;
}

const READ_CACHE_TTL_MS = 8000;
const readCache = new Map<string, { data: any; expiresAt: number }>();
const inFlightGets = new Map<string, Promise<any>>();

export function invalidateApiCache(prefix?: string) {
  if (!prefix) {
    readCache.clear();
    inFlightGets.clear();
    return;
  }
  for (const key of readCache.keys()) {
    if (key.startsWith(prefix)) readCache.delete(key);
  }
  for (const key of inFlightGets.keys()) {
    if (key.startsWith(prefix)) inFlightGets.delete(key);
  }
}

function buildGetCacheKey(action: string, params: Record<string, any>): string {
  const entries = Object.entries(params || {})
    .filter(([, v]) => v !== undefined)
    .sort(([a], [b]) => a.localeCompare(b));
  return `${action}:${JSON.stringify(entries)}`;
}

export const api = {
  setAuthToken,
  getAuthToken,
  invalidateCache: invalidateApiCache,

  async getAuthStatus() {
    return requestJson('/api/auth/status', { method: 'GET' }, true);
  },

  async setupAdmin(payload: { nama: string; username: string; password: string }) {
    invalidateApiCache();
    const res = await requestJson(
      '/api/auth/setup-admin',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      true
    );
    if (res?.token) setAuthToken(res.token);
    return res;
  },

  async login(payload: { username: string; password: string }) {
    invalidateApiCache();
    const res = await requestJson(
      '/api/auth/login',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      true
    );
    if (res?.token) setAuthToken(res.token);
    return res;
  },

  async register(payload: { nama: string; username: string; password: string }) {
    invalidateApiCache();
    const res = await requestJson(
      '/api/auth/register',
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
      true
    );
    if (res?.token) setAuthToken(res.token);
    return res;
  },

  async logout() {
    invalidateApiCache();
    try {
      await requestJson('/api/auth/logout', { method: 'POST' }, true);
    } finally {
      setAuthToken(null);
    }
  },

  async fetch(action: string, params: any = {}, fetchOptions?: { forceRefresh?: boolean }) {
    const isRead = action.startsWith('get');
    const method = isRead ? 'GET' : 'POST';

    if (isRead) {
      const cacheKey = buildGetCacheKey(action, params);
      if (!fetchOptions?.forceRefresh) {
        const cached = readCache.get(cacheKey);
        if (cached && cached.expiresAt > Date.now()) {
          return cached.data;
        }
        const pending = inFlightGets.get(cacheKey);
        if (pending) {
          return pending;
        }
      } else {
        readCache.delete(cacheKey);
      }

      const queryParams = new URLSearchParams({ action, ...params });
      const url = `/api/proxy?${queryParams.toString()}`;
      const promise = requestJson(url, {
        method: 'GET',
        headers: { 'Content-Type': 'application/json' },
      })
        .then((data) => {
          if (data && data.error) {
            console.warn(`[API Warning] ${action}: ${data.error}`);
            return [];
          }
          readCache.set(cacheKey, {
            data,
            expiresAt: Date.now() + READ_CACHE_TTL_MS,
          });
          return data;
        })
        .finally(() => {
          inFlightGets.delete(cacheKey);
        });

      inFlightGets.set(cacheKey, promise);
      return promise;
    }

    const data = await requestJson('/api/proxy', {
      method,
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ action, ...params }),
    });

    // Any mutating action invalidates cached reads so subsequent views stay fresh
    invalidateApiCache();

    if (data && data.error) {
      console.warn(`[API Warning] ${action}: ${data.error}`);
    }

    return data;
  },

  async testFonnte(token: string, useSaved = false) {
    try {
      return await requestJson('/api/test-fonnte', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: token.trim(), useSaved }),
      });
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Gagal menghubungi server pengujian Fonnte.',
      };
    }
  },

  async getFonnteDeviceStatus(token?: string) {
    try {
      const url = token
        ? `/api/fonnte/device-status?token=${encodeURIComponent(token)}`
        : '/api/fonnte/device-status';
      return await requestJson(url, { method: 'GET' });
    } catch (err: any) {
      return {
        success: false,
        online: false,
        status: 'error',
        message: err.message || 'Gagal memeriksa status Fonnte.',
      };
    }
  },

  async sendFonnteNotification(payload: { target: string; message: string; token?: string; recipientName?: string }) {
    try {
      return await requestJson('/api/fonnte/send-notification', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal mengirim notifikasi WhatsApp.' };
    }
  },

  async sendFonnteBroadcast(payload: {
    targets?: string[];
    recipients?: Array<{ target: string; recipientName: string }>;
    message: string;
    token?: string;
    bulan?: string;
    nominal?: string;
    tanggal?: string;
    kegiatan?: string;
    lokasi?: string;
  }) {
    try {
      return await requestJson('/api/fonnte/broadcast', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal mengirim broadcast WhatsApp.' };
    }
  },

  async testBotCommand(message: string, sender?: string) {
    try {
      return await requestJson('/api/fonnte/test-bot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message, sender }),
      });
    } catch (err: any) {
      return { success: false, reply: 'Gagal memproses pesan bot: ' + err.message };
    }
  },

  async getWhatsAppQueue() {
    try {
      return await requestJson('/api/fonnte/queue', { method: 'GET' });
    } catch (err: any) {
      return {
        success: false,
        error: err?.message || 'Gagal memuat antrean WhatsApp dari server.',
        items: [],
        stats: { total: 0, pending: 0, sending: 0, sent: 0, retrying: 0, failed: 0, alertsCount: 0 },
        alerts: [],
      };
    }
  },

  async enqueueWhatsAppMessages(
    items: Array<{ target: string; recipientName: string; message: string; type?: string }>,
    token?: string
  ) {
    try {
      return await requestJson('/api/fonnte/queue/add', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ items, token }),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal menambahkan pesan ke antrean.' };
    }
  },

  async retryWhatsAppQueue(id?: string) {
    try {
      return await requestJson('/api/fonnte/queue/retry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal menjadwalkan ulang pesan.' };
    }
  },

  async clearWhatsAppQueue(filter: 'completed' | 'failed' | 'all' = 'completed') {
    try {
      return await requestJson('/api/fonnte/queue/clear', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ filter }),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal membersihkan antrean.' };
    }
  },

  async deleteWhatsAppQueueItem(id: string) {
    try {
      return await requestJson('/api/fonnte/queue/delete', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal menghapus pesan.' };
    }
  },

  async dismissWhatsAppAlert(id?: string) {
    try {
      return await requestJson('/api/fonnte/alerts/dismiss', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id }),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal menutup notifikasi alert.' };
    }
  },

  async simulateWhatsAppFailure(data?: { target?: string; recipientName?: string; message?: string }) {
    try {
      return await requestJson('/api/fonnte/queue/simulate-failure', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(data || {}),
      });
    } catch (err: any) {
      return { success: false, message: err.message || 'Gagal membuat simulasi error.' };
    }
  },

  async deletePengaduan(id: string) {
    return this.fetch('deletePengaduan', { id, ID_PENGADUAN: id });
  },

  async deleteSurat(id: string) {
    return this.fetch('deleteSurat', { id, ID_SURAT: id });
  },

  async sendGeminiChat(params: {
    messages: Array<{ role: 'user' | 'model'; text: string }>;
    roleId?: string;
    model?: string;
  }) {
    try {
      return await requestJson(
        '/api/gemini/chat',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        },
        false,
        60000
      );
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Gagal menghubungi asisten Gemini AI.',
      };
    }
  },

  async extractWargaFromKK(params: {
    fileBase64: string;
    mimeType: string;
    fileName?: string;
  }) {
    try {
      return await requestJson(
        '/api/gemini/extract-kk',
        {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(params),
        },
        false,
        120000
      );
    } catch (err: any) {
      return {
        success: false,
        message: err.message || 'Gagal mengekstrak data Kartu Keluarga.',
      };
    }
  },
};
