import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { 
  Settings, 
  Save, 
  MapPin, 
  Users, 
  Building2, 
  ShieldCheck, 
  Loader2, 
  Smartphone, 
  Plus, 
  Trash2, 
  Key, 
  X, 
  Zap, 
  Info,
  CheckCircle2,
  XCircle,
  AlertCircle,
  HelpCircle,
  ExternalLink,
  Image as ImageIcon,
  RotateCcw,
  Upload,
  Clock,
  MessageSquare,
  Edit2,
  Copy,
  Check,
  KeyRound
} from 'lucide-react';
import { api } from '../services/api';
import { Setting, User } from '../types';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { cn } from '../lib/utils';
import { formatIndonesianPhone, isValidIndonesianPhone, validateIndonesianPhone } from '../utils/phoneHelper';
import { validateFonnteToken, sanitizeFonnteToken } from '../utils/fonnteValidator';
import { SuratKopLogo } from '../components/OfficialLogo';
import { compressImageFile } from '../utils/imageHelper';
import {
  DEFAULT_WA_GREETING_CONFIG,
  renderWhatsAppPersonalGreeting,
  getJakartaHour,
  getTimePeriodLabel,
} from '../utils/whatsappGreeting';
import {
  DEFAULT_THEME_ID,
  THEME_PRESETS,
  normalizeThemeId,
} from '../utils/themeHelper';

const GREETING_PERIOD_PRESETS = {
  WA_GREETING_PAGI: [
    'Selamat Pagi',
    "Assalamu'alaikum, Selamat Pagi",
    'Sugeng Enjang',
    'Salam Sejahtera, Selamat Pagi',
  ],
  WA_GREETING_SIANG: [
    'Selamat Siang',
    "Assalamu'alaikum, Selamat Siang",
    'Sugeng Siang',
    'Salam Sejahtera, Selamat Siang',
  ],
  WA_GREETING_SORE: [
    'Selamat Sore',
    "Assalamu'alaikum, Selamat Sore",
    'Sugeng Sonten',
    'Salam Sejahtera, Selamat Sore',
  ],
  WA_GREETING_MALAM: [
    'Selamat Malam',
    "Assalamu'alaikum, Selamat Malam",
    'Sugeng Dalu',
  ],
} as const;

const PREVIEW_SAMPLE_DATES: Record<'pagi' | 'siang' | 'sore' | 'malam', Date> = {
  pagi: new Date('2026-06-01T01:00:00Z'), // 08:00 WIB
  siang: new Date('2026-06-01T05:00:00Z'), // 12:00 WIB
  sore: new Date('2026-06-01T09:00:00Z'), // 16:00 WIB
  malam: new Date('2026-06-01T13:00:00Z'), // 20:00 WIB
};

const DEFAULT_SETTINGS: Setting = {
  ID_SETTING: '1',
  RT: '004',
  RW: '003',
  KELURAHAN_DESA: 'Kutabanjarnegara',
  KECAMATAN: 'Banjarnegara',
  KABUPATEN_KOTA: 'Banjarnegara',
  PROVINSI: 'Jawa Tengah',
  KETUA_RT: 'Efendi Sutoyo',
  SEKRETARIS: 'Sarwono',
  BENDAHARA: 'Mukhlisin',
  ALAMAT_LENGKAP: 'Jl. Jend. Sudirman, Gang Kebaon',
  NOMOR_HP: '628123456789',
  REKENING_RT: '',
  TOKEN_FONNTE: '',
  FONNTE_WEBHOOK_SECRET: '',
  HAS_WEBHOOK_SECRET: false,
  THEME: DEFAULT_THEME_ID,
  ...DEFAULT_WA_GREETING_CONFIG,
};

export default function SettingPage({ user }: { user: User }) {
  const canEditSettings = ['admin', 'ketua', 'sekretaris'].includes((user?.ROLE || '').toLowerCase());
  const canViewUsers = ['admin', 'ketua', 'sekretaris'].includes((user?.ROLE || '').toLowerCase());
  const canManageUsers = (user?.ROLE || '').toLowerCase() === 'admin';
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [settings, setSettings] = useState<Setting>(DEFAULT_SETTINGS);
  const [users, setUsers] = useState<User[]>([]);
  const [message, setMessage] = useState<{ type: 'success' | 'error', text: string } | null>(null);

  const [newUser, setNewUser] = useState({ NAMA: '', USERNAME: '', PASSWORD: '', ROLE: 'warga' });
  const [isUserModalOpen, setIsUserModalOpen] = useState(false);
  const [editingUser, setEditingUser] = useState<User | null>(null);
  const [editUserForm, setEditUserForm] = useState({
    NAMA: '',
    ROLE: 'warga',
    STATUS: 'Aktif' as 'Aktif' | 'Nonaktif',
    PASSWORD: '',
  });
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);
  const [clearTokenRequested, setClearTokenRequested] = useState(false);
  const [clearWebhookSecretRequested, setClearWebhookSecretRequested] = useState(false);

  const [showFonnteToken, setShowFonnteToken] = useState(false);
  const [showWebhookSecret, setShowWebhookSecret] = useState(false);
  const [copiedWebhookUrl, setCopiedWebhookUrl] = useState(false);
  const [testingFonnte, setTestingFonnte] = useState(false);
  const [previewPeriod, setPreviewPeriod] = useState<'auto' | 'pagi' | 'siang' | 'sore' | 'malam'>('auto');
  const [fonnteTestResult, setFonnteTestResult] = useState<{
    status: 'success' | 'error';
    message: string;
    timestamp?: Date;
  } | null>(null);
  const [autoSaveState, setAutoSaveState] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'warning' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });

  const [pwdForm, setPwdForm] = useState({ currentPassword: '', newPassword: '', confirmPassword: '' });
  const [changingPassword, setChangingPassword] = useState(false);
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const hasHydratedRef = useRef(false);
  const lastSavedSnapshotRef = useRef<string>('');
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const settingsRef = useRef<Setting>(DEFAULT_SETTINGS);
  const clearTokenRequestedRef = useRef(false);
  const clearWebhookSecretRequestedRef = useRef(false);
  const canEditSettingsRef = useRef(canEditSettings);

  useEffect(() => {
    settingsRef.current = settings;
  }, [settings]);

  useEffect(() => {
    clearTokenRequestedRef.current = clearTokenRequested;
  }, [clearTokenRequested]);

  useEffect(() => {
    clearWebhookSecretRequestedRef.current = clearWebhookSecretRequested;
  }, [clearWebhookSecretRequested]);

  useEffect(() => {
    canEditSettingsRef.current = canEditSettings;
  }, [canEditSettings]);

  const isMaskedToken = (settings?.TOKEN_FONNTE || '').startsWith('••••');
  const isMaskedWebhookSecret = (settings?.FONNTE_WEBHOOK_SECRET || '').startsWith('••••');

  const fonnteValidation = useMemo(() => {
    if (isMaskedToken) {
      return { isValid: true, status: 'valid' as const, message: 'Token API Fonnte sudah tersimpan aman di server.', sanitized: '', charCount: 0, hasWhitespace: false };
    }
    return validateFonnteToken(settings?.TOKEN_FONNTE || '');
  }, [settings?.TOKEN_FONNTE, isMaskedToken]);

  const handlePasteToken = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText) {
      const sanitized = sanitizeFonnteToken(pastedText);
      setClearTokenRequested(false);
      if (sanitized !== pastedText || isMaskedToken) {
        e.preventDefault();
        setSettings(prev => prev ? { ...prev, TOKEN_FONNTE: sanitized } : prev);
        if (fonnteTestResult) setFonnteTestResult(null);
      }
    }
  };

  const handleTestFonnte = async () => {
    const rawToken = settings?.TOKEN_FONNTE || '';
    if (!rawToken && !settings?.HAS_TOKEN_FONNTE) {
      setFonnteTestResult({
        status: 'error',
        message: 'Masukkan Token API Fonnte terlebih dahulu.'
      });
      return;
    }

    if (!isMaskedToken && rawToken) {
      const validation = validateFonnteToken(rawToken);
      if (!validation.isValid) {
        setFonnteTestResult({
          status: 'error',
          message: validation.message
        });
        return;
      }
    }

    try {
      setTestingFonnte(true);
      setFonnteTestResult(null);
      const tokenToSend = isMaskedToken ? '' : validateFonnteToken(rawToken).sanitized;
      const res = await api.testFonnte(tokenToSend, isMaskedToken);
      if (res.success) {
        setFonnteTestResult({
          status: 'success',
          message: res.message || 'Koneksi Fonnte berhasil! Perangkat terhubung dan siap digunakan untuk notifikasi otomatis.',
          timestamp: new Date()
        });
      } else {
        setFonnteTestResult({
          status: 'error',
          message: res.message || 'Koneksi Fonnte ditolak. Pastikan token valid dan status perangkat di Fonnte sudah berstatus "Connected" (sudah scan QR WA).',
          timestamp: new Date()
        });
      }
    } catch (err: any) {
      setFonnteTestResult({
        status: 'error',
        message: err.message || 'Gagal menghubungi server pengujian Fonnte.',
        timestamp: new Date()
      });
    } finally {
      setTestingFonnte(false);
    }
  };

  const buildSettingsSnapshot = useCallback((s: Setting, clearTok: boolean, clearWebhook = false) => {
    return JSON.stringify({
      ...s,
      HAS_TOKEN_FONNTE: undefined,
      HAS_WEBHOOK_SECRET: undefined,
      __clearTok: clearTok,
      __clearWebhook: clearWebhook,
    });
  }, []);

  const validateAndBuildPayload = useCallback(
    (
      candidate: Setting,
      clearTok: boolean,
      clearWebhook = false
    ): { ok: true; payload: any } | { ok: false; reason: string } => {
      const cleanPhone = candidate.NOMOR_HP ? formatIndonesianPhone(candidate.NOMOR_HP) : '';
      if (candidate.NOMOR_HP && !isValidIndonesianPhone(cleanPhone)) {
        return {
          ok: false,
          reason: validateIndonesianPhone(candidate.NOMOR_HP) || 'Nomor HP Official RT belum valid (628xxx).',
        };
      }

      const officerPhones: Array<{ key: 'HP_KETUA_RT' | 'HP_SEKRETARIS' | 'HP_BENDAHARA'; label: string }> = [
        { key: 'HP_KETUA_RT', label: 'No. WA Ketua RT' },
        { key: 'HP_SEKRETARIS', label: 'No. WA Sekretaris' },
        { key: 'HP_BENDAHARA', label: 'No. WA Bendahara' },
      ];
      const normalizedOfficerPhones: Record<string, string> = {};
      for (const op of officerPhones) {
        const raw = String((candidate as any)[op.key] || '').trim();
        if (raw) {
          const cleaned = formatIndonesianPhone(raw);
          if (!isValidIndonesianPhone(cleaned)) {
            return {
              ok: false,
              reason: `${op.label} belum valid (format 08xxx / 628xxx).`,
            };
          }
          normalizedOfficerPhones[op.key] = cleaned;
        } else {
          normalizedOfficerPhones[op.key] = '';
        }
      }

      const rawToken = String(candidate.TOKEN_FONNTE || '').trim();
      const maskedTok = rawToken.startsWith('••••');
      if (rawToken && !maskedTok && !validateFonnteToken(rawToken).isValid) {
        return {
          ok: false,
          reason: 'Token Fonnte belum lengkap/valid untuk disimpan otomatis.',
        };
      }

      const rawWebhookSecret = String(candidate.FONNTE_WEBHOOK_SECRET || '').trim();
      const payload: any = {
        ...candidate,
        ...normalizedOfficerPhones,
        NOMOR_HP: cleanPhone,
        TOKEN_FONNTE: rawToken,
        FONNTE_WEBHOOK_SECRET: rawWebhookSecret,
      };
      delete payload.HAS_TOKEN_FONNTE;
      delete payload.HAS_WEBHOOK_SECRET;

      if (clearTok) {
        payload.CLEAR_TOKEN_FONNTE = true;
        payload.TOKEN_FONNTE = '';
      }
      if (clearWebhook) {
        payload.CLEAR_WEBHOOK_SECRET = true;
        payload.FONNTE_WEBHOOK_SECRET = '';
      }
      return { ok: true, payload };
    },
    []
  );

  const persistSettings = useCallback(
    async (
      candidate: Setting,
      options: { clearTok?: boolean; clearWebhook?: boolean; manual?: boolean; savedText?: string } = {}
    ) => {
      if (!canEditSettings) return false;
      const clearTok = options.clearTok ?? clearTokenRequestedRef.current;
      const clearWebhook = options.clearWebhook ?? clearWebhookSecretRequestedRef.current;
      const built = validateAndBuildPayload(candidate, clearTok, clearWebhook);

      if ('reason' in built) {
        if (options.manual) {
          setMessage({ type: 'error', text: built.reason });
        } else {
          setAutoSaveState({ status: 'warning', text: built.reason });
        }
        return false;
      }

      const snap = buildSettingsSnapshot(candidate, clearTok, clearWebhook);
      if (!options.manual && snap === lastSavedSnapshotRef.current) {
        return true;
      }

      try {
        if (options.manual) setSaving(true);
        setAutoSaveState({ status: 'saving', text: 'Menyimpan otomatis...' });
        if (options.manual) setMessage(null);

        if (built.payload.THEME) {
          localStorage.setItem('rt_theme', built.payload.THEME);
        }

        const res: any = await api.fetch('updateSettings', built.payload);
        if (res && res.success === false) {
          throw new Error(res.message || 'Gagal menyimpan pengaturan');
        }

        lastSavedSnapshotRef.current = buildSettingsSnapshot(candidate, false, false);
        setClearTokenRequested(false);
        clearTokenRequestedRef.current = false;
        setClearWebhookSecretRequested(false);
        clearWebhookSecretRequestedRef.current = false;

        if (typeof window !== 'undefined') {
          window.dispatchEvent(new Event('storage'));
          window.dispatchEvent(new CustomEvent('rt_settings_updated', { detail: built.payload }));
        }

        setAutoSaveState({
          status: 'saved',
          text: options.savedText || 'Tersimpan otomatis',
        });

        if (options.manual) {
          await fetchData();
          setMessage({ type: 'success', text: 'Pengaturan RT berhasil disimpan ke server!' });
          setTimeout(() => setMessage(null), 3500);
        }
        return true;
      } catch (error: any) {
        console.error('Error saving settings:', error);
        const errMsg = error?.message || 'Gagal menyimpan pengaturan ke server.';
        setAutoSaveState({ status: 'error', text: errMsg });
        if (options.manual) {
          setMessage({ type: 'error', text: errMsg });
        }
        return false;
      } finally {
        if (options.manual) setSaving(false);
      }
    },
    [buildSettingsSnapshot, canEditSettings, validateAndBuildPayload]
  );

  useEffect(() => {
    fetchData();
    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
      if (hasHydratedRef.current && canEditSettingsRef.current) {
        const candidate = settingsRef.current;
        const clearTok = clearTokenRequestedRef.current;
        const clearWebhook = clearWebhookSecretRequestedRef.current;
        const snap = buildSettingsSnapshot(candidate, clearTok, clearWebhook);
        if (snap !== lastSavedSnapshotRef.current) {
          const built = validateAndBuildPayload(candidate, clearTok, clearWebhook);
          if ('payload' in built) {
            lastSavedSnapshotRef.current = buildSettingsSnapshot(candidate, false, false);
            void api.fetch('updateSettings', built.payload).catch(() => {});
          }
        }
      }
    };
  }, [buildSettingsSnapshot, validateAndBuildPayload]);

  async function fetchData() {
    try {
      setLoading(true);
      const [settingsData, usersData] = await Promise.all([
        api.fetch('getSettings', {}, { forceRefresh: true }),
        canViewUsers ? api.fetch('getUsers').catch(() => []) : Promise.resolve([])
      ]);
      if (Array.isArray(settingsData) && settingsData.length > 0) {
        const s = settingsData[0];
        const normalizedTheme = normalizeThemeId(s.THEME);
        const merged = { ...DEFAULT_SETTINGS, ...s, THEME: normalizedTheme };
        setSettings(merged);
        settingsRef.current = merged;
        lastSavedSnapshotRef.current = buildSettingsSnapshot(merged, false, false);
        localStorage.setItem('rt_theme', normalizedTheme);
      } else {
        lastSavedSnapshotRef.current = buildSettingsSnapshot(DEFAULT_SETTINGS, false, false);
      }
      hasHydratedRef.current = true;
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (error) {
      console.error('Error fetching data:', error);
      setMessage({ type: 'error', text: 'Gagal memuat konfigurasi sistem.' });
    } finally {
      setLoading(false);
    }
  }

  // Debounced auto-save whenever settings change after initial hydration
  useEffect(() => {
    if (!hasHydratedRef.current || !canEditSettings || loading) return;
    const snap = buildSettingsSnapshot(settings, clearTokenRequested, clearWebhookSecretRequested);
    if (snap === lastSavedSnapshotRef.current) return;

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(() => {
      persistSettings(settingsRef.current, {
        clearTok: clearTokenRequestedRef.current,
        clearWebhook: clearWebhookSecretRequestedRef.current,
      });
    }, 650);

    return () => {
      if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    };
  }, [
    settings,
    clearTokenRequested,
    clearWebhookSecretRequested,
    canEditSettings,
    loading,
    buildSettingsSnapshot,
    persistSettings,
  ]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    await persistSettings(settings, {
      clearTok: clearTokenRequested,
      clearWebhook: clearWebhookSecretRequested,
      manual: true,
    });
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'TOKEN_FONNTE') {
      setClearTokenRequested(false);
    }
    if (name === 'FONNTE_WEBHOOK_SECRET') {
      setClearWebhookSecretRequested(false);
    }
    setSettings(prev => ({ ...prev, [name]: value }));
  };

  const handleAddUser = async () => {
    if (!newUser.NAMA.trim() || !newUser.USERNAME.trim() || !newUser.PASSWORD) {
      setMessage({ type: 'error', text: 'Semua kolom akun pengguna wajib diisi.' });
      return;
    }
    if (newUser.PASSWORD.length < 6) {
      setMessage({ type: 'error', text: 'Password akun pengguna minimal 6 karakter.' });
      return;
    }
    try {
      setSaving(true);
      const res: any = await api.fetch('tambahUser', { data: newUser });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menambah user');
      }
      setIsUserModalOpen(false);
      setNewUser({ NAMA: '', USERNAME: '', PASSWORD: '', ROLE: 'warga' });
      const usersData = await api.fetch('getUsers');
      setUsers(Array.isArray(usersData) ? usersData : []);
      setMessage({ type: 'success', text: 'Akun pengguna baru berhasil ditambahkan.' });
      setTimeout(() => setMessage(null), 3500);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Gagal menambah akun pengguna.' });
    } finally {
      setSaving(false);
    }
  };

  const openEditUserModal = (target: User) => {
    setEditingUser(target);
    setEditUserForm({
      NAMA: target.NAMA || '',
      ROLE: String(target.ROLE || 'warga').toLowerCase(),
      STATUS: String(target.STATUS || 'Aktif').toLowerCase() === 'nonaktif' ? 'Nonaktif' : 'Aktif',
      PASSWORD: '',
    });
  };

  const handleUpdateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingUser) return;
    if (!editUserForm.NAMA.trim()) {
      setMessage({ type: 'error', text: 'Nama lengkap pengguna wajib diisi.' });
      return;
    }
    if (editUserForm.PASSWORD && editUserForm.PASSWORD.length < 6) {
      setMessage({ type: 'error', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    try {
      setSaving(true);
      const res: any = await api.fetch('updateUser', {
        id: editingUser.ID_USER,
        data: {
          NAMA: editUserForm.NAMA.trim(),
          ROLE: editUserForm.ROLE,
          STATUS: editUserForm.STATUS,
          ...(editUserForm.PASSWORD ? { PASSWORD: editUserForm.PASSWORD } : {}),
        },
      });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal memperbarui akun pengguna.');
      }
      setEditingUser(null);
      const usersData = await api.fetch('getUsers');
      setUsers(Array.isArray(usersData) ? usersData : []);
      setMessage({ type: 'success', text: 'Data akun pengguna berhasil diperbarui.' });
      setTimeout(() => setMessage(null), 3500);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Gagal memperbarui akun pengguna.' });
    } finally {
      setSaving(false);
    }
  };

  const handleChangeOwnPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);
    if (!pwdForm.currentPassword || !pwdForm.newPassword) {
      setPwdFeedback({ type: 'error', text: 'Password saat ini dan password baru wajib diisi.' });
      return;
    }
    if (pwdForm.newPassword.length < 6) {
      setPwdFeedback({ type: 'error', text: 'Password baru minimal 6 karakter.' });
      return;
    }
    if (pwdForm.newPassword !== pwdForm.confirmPassword) {
      setPwdFeedback({ type: 'error', text: 'Konfirmasi password baru tidak cocok.' });
      return;
    }
    try {
      setChangingPassword(true);
      const res: any = await api.fetch('changePassword', {
        currentPassword: pwdForm.currentPassword,
        newPassword: pwdForm.newPassword,
      });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal mengubah password.');
      }
      setPwdForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setPwdFeedback({ type: 'success', text: res?.message || 'Password akun Anda berhasil diperbarui.' });
    } catch (error: any) {
      setPwdFeedback({ type: 'error', text: error?.message || 'Gagal mengubah password.' });
    } finally {
      setChangingPassword(false);
    }
  };

  const handleDeleteUser = async (id: string) => {
    try {
      setSaving(true);
      const res: any = await api.fetch('deleteUser', { id });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menghapus user');
      }
      setDeleteConfirmUser(null);
      const usersData = await api.fetch('getUsers');
      setUsers(Array.isArray(usersData) ? usersData : []);
      setMessage({ type: 'success', text: 'Akun pengguna berhasil dihapus.' });
      setTimeout(() => setMessage(null), 3500);
    } catch (error: any) {
      setMessage({ type: 'error', text: error.message || 'Gagal menghapus akun pengguna.' });
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="animate-spin text-brand-primary" size={32} />
      </div>
    );
  }

  const activeThemeId = normalizeThemeId(settings?.THEME);

  const handleThemeSelect = (themeId: string) => {
    if (!canEditSettings) return;
    const normalized = normalizeThemeId(themeId);
    // 1. Instantly apply theme to DOM root
    document.documentElement.setAttribute('data-theme', normalized);
    // 2. Save to localStorage for immediate persistence
    localStorage.setItem('rt_theme', normalized);
    // 3. Broadcast custom event to update App layout and other components
    window.dispatchEvent(new CustomEvent('rt_theme_change', { detail: normalized }));
    // 4. Update state in Setting page and trigger immediate persist
    const nextSettings = { ...(settings || DEFAULT_SETTINGS), THEME: normalized };
    setSettings(nextSettings);
    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    void persistSettings(nextSettings, { savedText: 'Tema otomatis tersimpan' });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      <div className="flex flex-wrap items-center justify-between gap-3 mb-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Settings size={23} className="text-brand-primary" />
            Konfigurasi Sistem RT.ID
          </h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Kelola Identitas, Pengurus, dan Akses Pengguna</p>
        </div>

        {canEditSettings && (
          <div className="flex items-center gap-2 text-xs">
            {autoSaveState.status === 'saving' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-700 font-semibold border border-slate-200">
                <Loader2 size={13} className="animate-spin text-brand-primary" />
                <span>{autoSaveState.text}</span>
              </span>
            )}
            {autoSaveState.status === 'saved' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 font-semibold border border-emerald-200">
                <CheckCircle2 size={13} className="text-emerald-600" />
                <span>{autoSaveState.text}</span>
              </span>
            )}
            {autoSaveState.status === 'warning' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-50 text-amber-800 font-semibold border border-amber-200">
                <AlertCircle size={13} className="text-amber-600" />
                <span>{autoSaveState.text}</span>
              </span>
            )}
            {autoSaveState.status === 'error' && (
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-50 text-rose-700 font-semibold border border-rose-200">
                <XCircle size={13} className="text-rose-600" />
                <span>{autoSaveState.text}</span>
              </span>
            )}
            {autoSaveState.status === 'idle' && (
              <span className="text-[11px] font-medium text-slate-500">
                Perubahan & unggahan logo tersimpan otomatis
              </span>
            )}
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Form Settings */}
        <form onSubmit={handleSubmit} className="lg:col-span-2 space-y-6">
          {message && (
            <motion.div 
              initial={{ opacity: 0, y: -10 }}
              animate={{ opacity: 1, y: 0 }}
              className={`p-4 rounded-lg text-xs font-bold uppercase tracking-wider ${
                message.type === 'success' ? 'bg-emerald-50 text-emerald-700 border border-emerald-100' : 'bg-red-50 text-red-700 border border-red-100'
              }`}
            >
              {message.text}
            </motion.div>
          )}

          {/* Visual & Tema - Gradient Studies Palette */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-500 flex items-center gap-2">
                  <Zap size={14} className="text-brand-primary" />
                  Pilih Tema Warna & Gradien
                </h3>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  Otomatis diterapkan pada sidebar, tombol utama, dan aksen antarmuka.
                </p>
              </div>
              <span className="text-[10px] font-bold text-brand-primary bg-slate-50 border border-slate-200 px-2.5 py-1 rounded uppercase tracking-wider">
                Aktif: {THEME_PRESETS.find((t) => t.id === activeThemeId)?.name || 'Reef'}
              </span>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              {THEME_PRESETS.map((t) => {
                const isSelected = activeThemeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    disabled={!canEditSettings}
                    onClick={() => handleThemeSelect(t.id)}
                    className={cn(
                      'group text-left rounded-xl border p-2.5 transition-all focus:outline-none cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed',
                      isSelected
                        ? 'border-brand-primary bg-slate-50/80 ring-2 ring-brand-primary/20 shadow-sm'
                        : 'border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/40'
                    )}
                  >
                    <div
                      className="h-10 w-full rounded-lg border border-black/5 shadow-inner relative overflow-hidden"
                      style={{ background: t.bannerGradient }}
                    >
                      {isSelected && (
                        <span className="absolute right-1.5 top-1.5 w-4 h-4 rounded-full bg-white text-slate-900 flex items-center justify-center shadow-xs">
                          <CheckCircle2 size={12} />
                        </span>
                      )}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <p className="text-xs font-bold text-slate-900 truncate">
                          {t.name}
                        </p>
                        <p className="text-[10px] text-slate-400 font-mono">
                          {t.studyNumber}
                        </p>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        {t.stops.map((hex) => (
                          <span
                            key={hex}
                            className="w-2.5 h-2.5 rounded-sm border border-black/10"
                            style={{ backgroundColor: hex }}
                            title={hex}
                          />
                        ))}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {/* Alamat & Wilayah */}
            <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm space-y-6">
              <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                <MapPin size={16} className="text-brand-primary" />
                Identitas Wilayah
              </h3>
              
              <div className="grid grid-cols-2 gap-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">RT</label>
                  <input 
                    type="text" 
                    name="RT"
                    value={settings?.RT || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                    placeholder="01"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">RW</label>
                  <input 
                    type="text" 
                    name="RW"
                    value={settings?.RW || ''}
                    onChange={handleChange}
                    className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                    placeholder="05"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Kelurahan / Desa</label>
                <input 
                  type="text" 
                  name="KELURAHAN_DESA"
                  value={settings?.KELURAHAN_DESA || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Kecamatan</label>
                <input 
                  type="text" 
                  name="KECAMATAN"
                  value={settings?.KECAMATAN || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Kabupaten / Kota</label>
                <input 
                  type="text" 
                  name="KABUPATEN_KOTA"
                  value={settings?.KABUPATEN_KOTA || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                />
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Provinsi</label>
                <input 
                  type="text" 
                  name="PROVINSI"
                  value={settings?.PROVINSI || ''}
                  onChange={handleChange}
                  className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                />
              </div>
            </div>

            {/* Logo KOP Surat (Logo Bisa Diganti) */}
            <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex justify-between items-center">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                  <ImageIcon size={16} className="text-brand-primary" />
                  Logo KOP Surat Resmi
                </h3>
                <span className="text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                  Logo Bisa Diganti
                </span>
              </div>
              <p className="text-xs text-slate-500">
                Logo ini akan dicantumkan di bagian kepala surat (KOP Surat) Surat Keterangan / Pengantar RT.
              </p>

              <div className="flex flex-col sm:flex-row items-center gap-6 p-4 bg-slate-50 rounded-xl border border-slate-200">
                <div className="w-24 h-28 bg-white p-2 rounded-xl border border-slate-200 shadow-xs flex items-center justify-center shrink-0">
                  <SuratKopLogo 
                    logoUrl={settings?.LOGO_KOP_SURAT} 
                    className="w-20 h-24 object-contain"
                  />
                </div>

                <div className="flex-1 space-y-3 text-center sm:text-left">
                  <div>
                    <h4 className="text-xs font-bold text-slate-800 uppercase tracking-wide">
                      {settings?.LOGO_KOP_SURAT ? 'Logo Khusus Aktif' : 'Lambang Daerah Standar (Banjarnegara)'}
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      {settings?.LOGO_KOP_SURAT 
                        ? 'Logo khusus Anda telah tersimpan dan digunakan di seluruh dokumen persuratan.' 
                        : 'Menggunakan lambang resmi Kabupaten Banjarnegara. Anda dapat mengunggah logo kelurahan / RT khusus.'}
                    </p>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 justify-center sm:justify-start">
                    <label className="flex items-center gap-1.5 px-4 py-2 bg-brand-primary text-white rounded-lg hover:bg-brand-hover text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs transition-colors">
                      <Upload size={14} />
                      <span>Unggah Logo Baru</span>
                      <input
                        type="file"
                        accept="image/*"
                        className="hidden"
                        onChange={async (e) => {
                          const file = e.target.files?.[0];
                          if (!file) return;
                          if (file.size > 5 * 1024 * 1024) {
                            setMessage({ type: 'error', text: 'Ukuran file logo maksimal 5MB' });
                            return;
                          }
                          try {
                            const b64 = await compressImageFile(file, 450, 0.85);
                            const nextSettings = { ...settingsRef.current, LOGO_KOP_SURAT: b64 };
                            setSettings(nextSettings);
                            try {
                              localStorage.setItem('rt_kop_surat_logo', b64);
                            } catch {}
                            if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
                            await persistSettings(nextSettings, { savedText: 'Logo KOP Surat otomatis tersimpan' });
                          } catch {
                            setMessage({ type: 'error', text: 'Gagal memproses gambar logo.' });
                          }
                        }}
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>

            <div className="space-y-6">
              {/* Struktur Pengurus */}
              <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm space-y-6">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                  <ShieldCheck size={16} className="text-brand-primary" />
                  Struktur Pengurus RT (Penerima Notifikasi WA)
                </h3>

                <div className="space-y-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Ketua RT</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="relative">
                        <input 
                          type="text" 
                          name="KETUA_RT"
                          placeholder="Nama Ketua RT"
                          value={settings?.KETUA_RT || ''}
                          onChange={handleChange}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                        />
                        <Users className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                      <div className="relative">
                        <input 
                          type="text" 
                          name="HP_KETUA_RT"
                          placeholder="No. WA Ketua RT (628xxx)"
                          value={settings?.HP_KETUA_RT || ''}
                          onChange={handleChange}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-xs font-mono text-slate-800"
                        />
                        <Smartphone className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Sekretaris</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="relative">
                        <input 
                          type="text" 
                          name="SEKRETARIS"
                          placeholder="Nama Sekretaris"
                          value={settings?.SEKRETARIS || ''}
                          onChange={handleChange}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                        />
                        <Users className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                      <div className="relative">
                        <input 
                          type="text" 
                          name="HP_SEKRETARIS"
                          placeholder="No. WA Sekretaris (628xxx)"
                          value={settings?.HP_SEKRETARIS || ''}
                          onChange={handleChange}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-xs font-mono text-slate-800"
                        />
                        <Smartphone className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">Bendahara</label>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <div className="relative">
                        <input 
                          type="text" 
                          name="BENDAHARA"
                          placeholder="Nama Bendahara"
                          value={settings?.BENDAHARA || ''}
                          onChange={handleChange}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                        />
                        <Users className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                      <div className="relative">
                        <input 
                          type="text" 
                          name="HP_BENDAHARA"
                          placeholder="No. WA Bendahara (628xxx)"
                          value={settings?.HP_BENDAHARA || ''}
                          onChange={handleChange}
                          onBlur={(e) => {
                            if (e.target.value) {
                              const formatted = formatIndonesianPhone(e.target.value);
                              setSettings(prev => prev ? { ...prev, HP_BENDAHARA: formatted } : prev);
                            }
                          }}
                          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-xs font-mono text-slate-800"
                        />
                        <Smartphone className="absolute left-3 top-2.5 text-slate-400" size={16} />
                      </div>
                    </div>
                  </div>

                  <div className="space-y-1.5 pt-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                      Nomor Rekening Kas RT (Opsional)
                    </label>
                    <input
                      type="text"
                      name="REKENING_RT"
                      placeholder="Contoh: Bank BRI No. xxxx a.n Kas RT 004"
                      value={settings?.REKENING_RT || ''}
                      onChange={handleChange}
                      className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-xs font-medium text-slate-800"
                    />
                  </div>
                </div>
              </div>

              {/* Alamat Kantor */}
              <div className="bg-brand-sidebar-gradient p-8 rounded-xl text-white shadow-lg relative overflow-hidden">
                <div className="relative z-10">
                  <h4 className="text-sm font-bold mb-3 flex items-center gap-2 uppercase tracking-widest text-brand-sidebar-text">
                      <Building2 size={16} />
                      Catatan Alamat
                  </h4>
                  <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-brand-sidebar-text/90 uppercase tracking-wider ml-1">Alamat Lengkap Kantor / Pos RT</label>
                      <textarea 
                        name="ALAMAT_LENGKAP"
                        value={settings?.ALAMAT_LENGKAP || ''}
                        onChange={handleChange}
                        rows={3}
                        className="w-full px-4 py-3 bg-white/10 border border-white/20 rounded-lg focus:ring-1 focus:ring-white/60 outline-none text-xs font-medium text-white placeholder-white/60"
                        placeholder="Masukkan alamat lengkap RT..."
                      />
                  </div>
                </div>
                <Building2 size={120} className="absolute -right-10 -bottom-10 opacity-10 text-white" />
              </div>
            </div>
          </div>

          {/* WhatsApp Integration */}
          <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm space-y-6">
            <div className="flex items-center justify-between">
              <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                <Smartphone size={16} className="text-brand-primary" />
                Konfigurasi Notifikasi WhatsApp
              </h3>
              <div className="flex items-center gap-2 px-3 py-1 bg-emerald-50 text-emerald-700 rounded-full border border-emerald-100">
                <Zap size={12} className="animate-pulse" />
                <span className="text-[10px] font-black uppercase tracking-widest">Powered by Fonnte</span>
              </div>
            </div>
            
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Nomor HP Official RT (Format 628xxx)</label>
                  {settings?.NOMOR_HP && (
                    <span className={cn(
                      "text-[9px] font-mono px-1.5 py-0.5 rounded font-bold",
                      isValidIndonesianPhone(settings.NOMOR_HP) 
                        ? "text-emerald-700 bg-emerald-50 border border-emerald-200" 
                        : "text-amber-700 bg-amber-50 border border-amber-200"
                    )}>
                      {isValidIndonesianPhone(settings.NOMOR_HP) ? '✓ Valid (628xxx)' : 'Format Fonnte 628xxx'}
                    </span>
                  )}
                </div>
                <div className="relative">
                  <input 
                    type="text" 
                    name="NOMOR_HP"
                    value={settings?.NOMOR_HP || ''}
                    onChange={(e) => {
                      const val = e.target.value;
                      setSettings(prev => prev ? { ...prev, NOMOR_HP: val } : null);
                    }}
                    onBlur={(e) => {
                      if (e.target.value) {
                        const formatted = formatIndonesianPhone(e.target.value);
                        setSettings(prev => prev ? { ...prev, NOMOR_HP: formatted } : null);
                      }
                    }}
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                    placeholder="Contoh: 08123456789 atau 628123456789"
                  />
                  <Smartphone className="absolute left-3 top-2.5 text-slate-400" size={16} />
                </div>
                <p className="text-[10px] text-slate-400 ml-1">
                  Otomatis diformat ke standar WhatsApp Indonesia (628xxx) untuk pengiriman notifikasi API Fonnte.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Fonnte API Token
                  </label>
                  {settings?.TOKEN_FONNTE ? (
                    <span className={cn(
                      "text-[9px] font-mono px-2 py-0.5 rounded font-bold transition-all border",
                      fonnteValidation.status === 'valid'
                        ? "text-emerald-700 bg-emerald-50 border-emerald-300"
                        : fonnteValidation.status === 'warning'
                        ? "text-amber-700 bg-amber-50 border-amber-300"
                        : "text-rose-700 bg-rose-50 border-rose-300"
                    )}>
                      {fonnteValidation.status === 'valid' ? '✓ Regex Valid' : 'Regex Belum Cocok'} ({fonnteValidation.charCount} Karakter)
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono text-slate-400">
                      Wajib Diisi untuk WA Otomatis
                    </span>
                  )}
                </div>

                <div className="relative">
                  <input 
                    type={showFonnteToken ? "text" : "password"} 
                    name="TOKEN_FONNTE"
                    value={settings?.TOKEN_FONNTE || ''}
                    onPaste={handlePasteToken}
                    onFocus={() => {
                      if (isMaskedToken) {
                        setSettings(prev => ({ ...prev, TOKEN_FONNTE: '' }));
                      }
                    }}
                    onChange={(e) => {
                      handleChange(e);
                      if (fonnteTestResult) setFonnteTestResult(null);
                    }}
                    className={cn(
                      "w-full pl-10 pr-24 py-2.5 bg-slate-50 border rounded-lg focus:ring-1 outline-none text-sm font-mono text-slate-800 transition-colors",
                      fonnteValidation.status === 'valid' 
                        ? "border-emerald-400 focus:ring-emerald-500 bg-emerald-50/10" 
                        : fonnteValidation.status === 'error'
                        ? "border-rose-400 focus:ring-rose-500 bg-rose-50/10"
                        : fonnteValidation.status === 'warning'
                        ? "border-amber-400 focus:ring-amber-500 bg-amber-50/10"
                        : "border-slate-200 focus:ring-brand-primary"
                    )}
                    placeholder="Tempel (Paste) Token API dari Dashboard Fonnte"
                  />
                  <ShieldCheck className="absolute left-3 top-2.5 text-slate-400" size={16} />
                  
                  <div className="absolute right-2 top-1.5 flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() => setShowFonnteToken(!showFonnteToken)}
                      className="p-1.5 text-slate-400 hover:text-brand-primary transition-colors rounded cursor-pointer"
                      title={showFonnteToken ? "Sembunyikan Token" : "Tampilkan Token"}
                    >
                      {showFonnteToken ? <X size={15} /> : <Key size={15} />}
                    </button>
                    
                    <button
                      type="button"
                      onClick={handleTestFonnte}
                      disabled={testingFonnte}
                      className="px-2.5 py-1 bg-brand-primary hover:bg-brand-hover text-white rounded text-[10px] font-bold uppercase tracking-wider transition-all disabled:opacity-50 flex items-center gap-1 shadow-xs cursor-pointer"
                      title="Uji Koneksi Fonnte"
                    >
                      {testingFonnte ? (
                        <Loader2 size={12} className="animate-spin" />
                      ) : (
                        <Zap size={12} />
                      )}
                      <span>{testingFonnte ? 'Menguji...' : 'Tes'}</span>
                    </button>
                  </div>
                </div>

                {/* Real-time Regex Format Validation Warnings & Feedback */}
                {settings?.TOKEN_FONNTE ? (
                  <div className="text-[10px] ml-1 pt-0.5 space-y-1">
                    {fonnteValidation.status === 'valid' && (
                      <div className="text-emerald-700 bg-emerald-50/80 p-2 rounded-lg border border-emerald-200 flex items-start gap-1.5">
                        <CheckCircle2 size={13} className="shrink-0 mt-0.5 text-emerald-600" />
                        <span className="font-medium leading-tight">
                          {fonnteValidation.message}
                        </span>
                      </div>
                    )}
                    {fonnteValidation.status === 'warning' && (
                      <div className="text-amber-800 bg-amber-50/80 p-2 rounded-lg border border-amber-200 flex items-start justify-between gap-1.5">
                        <div className="flex items-start gap-1.5">
                          <AlertCircle size={13} className="shrink-0 mt-0.5 text-amber-600" />
                          <span className="font-medium leading-tight">
                            {fonnteValidation.message}
                          </span>
                        </div>
                        {fonnteValidation.hasWhitespace && (
                          <button
                            type="button"
                            onClick={() => {
                              setSettings(prev => prev ? { ...prev, TOKEN_FONNTE: fonnteValidation.sanitized } : null);
                              if (fonnteTestResult) setFonnteTestResult(null);
                            }}
                            className="shrink-0 ml-2 px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            Bersihkan Spasi
                          </button>
                        )}
                      </div>
                    )}
                    {fonnteValidation.status === 'error' && (
                      <div className="text-rose-700 bg-rose-50/80 p-2 rounded-lg border border-rose-200 flex items-start gap-1.5">
                        <XCircle size={13} className="shrink-0 mt-0.5 text-rose-600" />
                        <span className="font-medium leading-tight">
                          {fonnteValidation.message}
                        </span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400 ml-1">
                    Dapatkan token dari akun Fonnte di menu <strong>Device</strong>. Saat ditempel (paste), token akan divalidasi format regex secara instan.
                  </p>
                )}
                {(isMaskedToken || settings?.HAS_TOKEN_FONNTE) && !clearTokenRequested && canEditSettings && (
                  <div className="flex justify-end pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setClearTokenRequested(true);
                        setSettings(prev => ({ ...prev, TOKEN_FONNTE: '', HAS_TOKEN_FONNTE: false }));
                        setFonnteTestResult(null);
                      }}
                      className="text-[10px] font-bold text-rose-600 hover:text-rose-700 underline cursor-pointer"
                    >
                      Hapus Token Tersimpan
                    </button>
                  </div>
                )}
              </div>
            </div>

            {/* Visual Feedback: Green Check or Red Cross */}
            <AnimatePresence>
              {fonnteTestResult && (
                <motion.div
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -5 }}
                  className={cn(
                    "p-4 rounded-xl border flex items-start gap-3.5 transition-all shadow-xs",
                    fonnteTestResult.status === 'success'
                      ? "bg-emerald-50/90 border-emerald-300 text-emerald-900"
                      : "bg-rose-50/90 border-rose-300 text-rose-900"
                  )}
                >
                  {fonnteTestResult.status === 'success' ? (
                    <div className="w-8 h-8 rounded-full bg-emerald-100 border border-emerald-300 text-emerald-700 flex items-center justify-center shrink-0 mt-0.5">
                      <CheckCircle2 size={20} className="text-emerald-600 animate-in zoom-in" />
                    </div>
                  ) : (
                    <div className="w-8 h-8 rounded-full bg-rose-100 border border-rose-300 text-rose-700 flex items-center justify-center shrink-0 mt-0.5">
                      <XCircle size={20} className="text-rose-600 animate-in zoom-in" />
                    </div>
                  )}

                  <div className="space-y-1 flex-1">
                    <div className="flex items-center justify-between">
                      <p className="font-bold text-xs uppercase tracking-wider flex items-center gap-1.5">
                        {fonnteTestResult.status === 'success' ? (
                          <span className="text-emerald-800">✓ Koneksi Fonnte Berhasil Terhubung</span>
                        ) : (
                          <span className="text-rose-800">✗ Koneksi Fonnte Gagal</span>
                        )}
                      </p>
                      {fonnteTestResult.timestamp && (
                        <span className="text-[10px] opacity-60">
                          {fonnteTestResult.timestamp.toLocaleTimeString()}
                        </span>
                      )}
                    </div>

                    <p className="text-xs leading-relaxed opacity-90 font-medium">
                      {fonnteTestResult.message}
                    </p>

                    {fonnteTestResult.status === 'error' && (
                      <div className="pt-2 flex items-center gap-2">
                        <Link
                          to="/whatsapp"
                          className="inline-flex items-center gap-1 px-3 py-1 bg-rose-600 hover:bg-rose-700 text-white rounded text-[10px] font-bold uppercase tracking-wider transition-colors"
                        >
                          <HelpCircle size={11} />
                          <span>Buka Panduan Setup WhatsApp</span>
                        </Link>
                      </div>
                    )}
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Pengaturan Secret Webhook Bot WhatsApp */}
            {canEditSettings && (
              <div className="p-4 bg-slate-50 border border-slate-200 rounded-xl space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h4 className="text-[11px] font-black uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                      <ShieldCheck size={14} className="text-brand-primary" />
                      Secret Webhook Bot WhatsApp (Fonnte)
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Melindungi endpoint balasan otomatis bot warga agar hanya menerima pesan terverifikasi dari Fonnte.
                    </p>
                  </div>
                  <span
                    className={cn(
                      'text-[10px] font-bold px-2.5 py-0.5 rounded border',
                      (isMaskedWebhookSecret || settings?.HAS_WEBHOOK_SECRET || (settings?.FONNTE_WEBHOOK_SECRET || '').trim().length > 0) && !clearWebhookSecretRequested
                        ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                        : 'bg-amber-50 text-amber-800 border-amber-200'
                    )}
                  >
                    {(isMaskedWebhookSecret || settings?.HAS_WEBHOOK_SECRET || (settings?.FONNTE_WEBHOOK_SECRET || '').trim().length > 0) && !clearWebhookSecretRequested
                      ? 'Secret Aktif'
                      : 'Belum Diatur'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Webhook Secret Key
                    </label>
                    <div className="relative">
                      <input
                        type={showWebhookSecret ? 'text' : 'password'}
                        name="FONNTE_WEBHOOK_SECRET"
                        value={settings?.FONNTE_WEBHOOK_SECRET || ''}
                        onFocus={() => {
                          if (isMaskedWebhookSecret) {
                            setSettings((prev) => ({ ...prev, FONNTE_WEBHOOK_SECRET: '' }));
                          }
                        }}
                        onChange={handleChange}
                        placeholder="Buat kode acak aman (mis. rt04-bot-secret-2026)"
                        className="w-full pl-9 pr-10 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none"
                      />
                      <Key size={14} className="absolute left-3 top-2.5 text-slate-400" />
                      <button
                        type="button"
                        onClick={() => setShowWebhookSecret((prev) => !prev)}
                        className="absolute right-2.5 top-2 text-slate-400 hover:text-brand-primary cursor-pointer"
                        title={showWebhookSecret ? 'Sembunyikan Secret' : 'Tampilkan Secret'}
                      >
                        {showWebhookSecret ? <X size={14} /> : <Key size={14} />}
                      </button>
                    </div>
                    {(isMaskedWebhookSecret || settings?.HAS_WEBHOOK_SECRET) && !clearWebhookSecretRequested && (
                      <div className="flex justify-end">
                        <button
                          type="button"
                          onClick={() => {
                            setClearWebhookSecretRequested(true);
                            setSettings((prev) => ({
                              ...prev,
                              FONNTE_WEBHOOK_SECRET: '',
                              HAS_WEBHOOK_SECRET: false,
                            }));
                          }}
                          className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus Secret Webhook
                        </button>
                      </div>
                    )}
                  </div>

                  <div className="space-y-1">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      URL Endpoint Webhook Fonnte
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={
                          typeof window !== 'undefined'
                            ? `${window.location.origin}/api/fonnte-webhook`
                            : '/api/fonnte-webhook'
                        }
                        className="flex-1 px-3 py-2 bg-white border border-slate-200 rounded-lg text-[11px] font-mono text-slate-600 outline-none"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          if (typeof window === 'undefined' || !navigator.clipboard) return;
                          const url = `${window.location.origin}/api/fonnte-webhook`;
                          void navigator.clipboard.writeText(url).then(() => {
                            setCopiedWebhookUrl(true);
                            setTimeout(() => setCopiedWebhookUrl(false), 2000);
                          });
                        }}
                        className="px-2.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 text-[10px] font-bold flex items-center gap-1 cursor-pointer shrink-0"
                        title="Salin URL Webhook"
                      >
                        {copiedWebhookUrl ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                        <span>{copiedWebhookUrl ? 'Tersalin' : 'Salin'}</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-slate-500 leading-relaxed">
                      Kirim secret lewat header <code className="font-mono text-slate-700">x-webhook-secret</code> atau parameter <code className="font-mono text-slate-700">?secret=...</code> pada URL webhook di Dashboard Fonnte.
                    </p>
                  </div>
                </div>
              </div>
            )}

            {/* Sapaan Otomatis Sesuai Waktu */}
            <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-200">
                <div className="flex items-start gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center shrink-0">
                    <Clock size={16} />
                  </div>
                  <div>
                    <h4 className="text-xs font-black text-slate-800 uppercase tracking-wider">
                      Pengaturan Sapaan Otomatis (Pagi, Siang, Sore, Malam · WIB)
                    </h4>
                    <p className="text-[11px] text-slate-500 mt-0.5">
                      Pilih opsi sapaan atau ketik khusus untuk notifikasi surat, pengaduan, iuran, dan tag <code className="font-mono text-brand-primary">&#123;sapaan_waktu&#125;</code> di broadcast.
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={!canEditSettings}
                    onClick={() =>
                      setSettings((prev) => ({
                        ...prev,
                        WA_AUTO_GREETING_ENABLED: prev.WA_AUTO_GREETING_ENABLED === false,
                      }))
                    }
                    className={cn(
                      "px-3 py-1.5 rounded-lg text-[11px] font-bold border transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50",
                      settings?.WA_AUTO_GREETING_ENABLED !== false
                        ? "bg-brand-primary text-white border-brand-primary"
                        : "bg-white text-slate-600 border-slate-300"
                    )}
                  >
                    {settings?.WA_AUTO_GREETING_ENABLED !== false ? 'Aktif Otomatis' : 'Nonaktif (Halo Standar)'}
                  </button>
                  {canEditSettings && (
                    <button
                      type="button"
                      onClick={() =>
                        setSettings((prev) => ({
                          ...prev,
                          ...DEFAULT_WA_GREETING_CONFIG,
                        }))
                      }
                      className="px-2.5 py-1.5 rounded-lg text-[11px] font-bold border border-slate-200 bg-white text-slate-600 hover:bg-slate-100 flex items-center gap-1 cursor-pointer whitespace-nowrap"
                      title="Kembalikan teks sapaan standar"
                    >
                      <RotateCcw size={12} />
                      <span>Reset</span>
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
                {([
                  {
                    key: 'WA_GREETING_PAGI',
                    label: 'Opsi Sapaan Pagi',
                    windowLabel: '04:00 – 10:59',
                    placeholder: 'Selamat Pagi',
                    defaultValue: DEFAULT_WA_GREETING_CONFIG.WA_GREETING_PAGI,
                  },
                  {
                    key: 'WA_GREETING_SIANG',
                    label: 'Opsi Sapaan Siang',
                    windowLabel: '11:00 – 14:59',
                    placeholder: 'Selamat Siang',
                    defaultValue: DEFAULT_WA_GREETING_CONFIG.WA_GREETING_SIANG,
                  },
                  {
                    key: 'WA_GREETING_SORE',
                    label: 'Opsi Sapaan Sore',
                    windowLabel: '15:00 – 17:59',
                    placeholder: 'Selamat Sore',
                    defaultValue: DEFAULT_WA_GREETING_CONFIG.WA_GREETING_SORE,
                  },
                  {
                    key: 'WA_GREETING_MALAM',
                    label: 'Opsi Sapaan Malam',
                    windowLabel: '18:00 – 03:59',
                    placeholder: 'Selamat Malam',
                    defaultValue: DEFAULT_WA_GREETING_CONFIG.WA_GREETING_MALAM,
                  },
                ] as const).map((period) => {
                  const currentVal = settings?.[period.key] ?? period.defaultValue;
                  const disabled = !canEditSettings || settings?.WA_AUTO_GREETING_ENABLED === false;
                  const presets = GREETING_PERIOD_PRESETS[period.key];
                  return (
                    <div key={period.key} className="p-3 bg-white border border-slate-200 rounded-lg space-y-2">
                      <div className="flex items-center justify-between gap-2">
                        <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider">
                          {period.label}
                        </label>
                        <span className="font-mono text-[10px] text-slate-400">
                          {period.windowLabel} WIB
                        </span>
                      </div>
                      <input
                        type="text"
                        name={period.key}
                        disabled={disabled}
                        value={currentVal}
                        onChange={handleChange}
                        placeholder={period.placeholder}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none disabled:opacity-50"
                      />
                      <div className="flex flex-wrap gap-1.5">
                        {presets.map((option) => {
                          const isChosen = String(currentVal).trim() === option;
                          return (
                            <button
                              key={option}
                              type="button"
                              disabled={disabled}
                              onClick={() =>
                                setSettings((prev) => ({
                                  ...prev,
                                  [period.key]: option,
                                }))
                              }
                              className={cn(
                                'px-2 py-1 rounded text-[10px] font-semibold border transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed',
                                isChosen
                                  ? 'bg-brand-primary text-white border-brand-primary'
                                  : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                              )}
                            >
                              {option}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="space-y-1.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Format Kalimat Pembuka Personalisasi
                  </label>
                  <span className="text-[10px] text-slate-500 font-mono">
                    Variabel: &#123;sapaan_waktu&#125;, &#123;nama&#125;
                  </span>
                </div>
                <input
                  type="text"
                  name="WA_GREETING_TEMPLATE"
                  disabled={!canEditSettings || settings?.WA_AUTO_GREETING_ENABLED === false}
                  value={settings?.WA_GREETING_TEMPLATE ?? DEFAULT_WA_GREETING_CONFIG.WA_GREETING_TEMPLATE}
                  onChange={handleChange}
                  placeholder="{sapaan_waktu} Bapak/Ibu *{nama}*,"
                  className="w-full px-3 py-2 bg-white border border-slate-200 rounded-lg text-xs font-mono text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none disabled:opacity-50"
                />
              </div>

              <div className="p-3.5 bg-white border border-slate-200 rounded-lg space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
                    <MessageSquare size={13} className="text-brand-primary" />
                    <span>
                      Pratinjau Sapaan (
                      {previewPeriod === 'auto'
                        ? `Waktu Sekarang: ${getTimePeriodLabel(getJakartaHour()).toUpperCase()}`
                        : previewPeriod.toUpperCase()}{' '}
                      WIB)
                    </span>
                  </p>
                  <div className="flex flex-wrap items-center gap-1">
                    {([
                      { id: 'auto', label: 'Saat Ini' },
                      { id: 'pagi', label: 'Pagi' },
                      { id: 'siang', label: 'Siang' },
                      { id: 'sore', label: 'Sore' },
                      { id: 'malam', label: 'Malam' },
                    ] as const).map((tab) => (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setPreviewPeriod(tab.id)}
                        className={cn(
                          'px-2 py-0.5 rounded text-[10px] font-bold border transition-colors cursor-pointer',
                          previewPeriod === tab.id
                            ? 'bg-brand-primary text-white border-brand-primary'
                            : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                        )}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                </div>
                <p className="text-xs font-semibold text-slate-800 break-words bg-slate-50 border border-slate-100 rounded-lg px-3 py-2">
                  {renderWhatsAppPersonalGreeting(
                    settings,
                    'Bpk. Ahmad Fauzi',
                    previewPeriod === 'auto' ? new Date() : PREVIEW_SAMPLE_DATES[previewPeriod]
                  )}
                </p>
              </div>
            </div>

            <div className="p-4 bg-emerald-50 border border-emerald-100 rounded-lg flex items-start justify-between gap-4">
              <div className="flex items-start gap-3">
                <Info size={16} className="text-emerald-600 mt-0.5 shrink-0" />
                <div className="space-y-1">
                  <p className="text-[10px] text-emerald-800 font-bold uppercase tracking-widest leading-normal">
                    Penyambung Bot WhatsApp & Gateway
                  </p>
                  <p className="text-[10px] text-emerald-700 font-medium leading-relaxed uppercase tracking-tight">
                    Sistem mengirim notifikasi otomatis untuk: Pengajuan Surat Masuk, Pengaduan Warga, dan Konfirmasi Iuran jika token valid dan perangkat WhatsApp aktif di Fonnte.
                  </p>
                </div>
              </div>

              <Link
                to="/whatsapp"
                className="shrink-0 inline-flex items-center gap-1 px-3 py-1.5 bg-white border border-emerald-200 text-emerald-800 hover:bg-emerald-100/50 rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors shadow-2xs"
              >
                <span>Lihat Panduan Setup</span>
                <ExternalLink size={11} />
              </Link>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4">
            {canEditSettings ? (
              <>
                <span className="text-xs text-slate-500 flex items-center gap-1.5">
                  {autoSaveState.status === 'saving' ? (
                    <>
                      <Loader2 size={14} className="animate-spin text-brand-primary" />
                      <span>Menyimpan perubahan otomatis...</span>
                    </>
                  ) : autoSaveState.status === 'saved' ? (
                    <>
                      <CheckCircle2 size={14} className="text-emerald-600" />
                      <span className="text-emerald-700 font-semibold">{autoSaveState.text}</span>
                    </>
                  ) : (
                    <span>Semua perubahan otomatis tersimpan ke server tanpa perlu klik Simpan.</span>
                  )}
                </span>
                <button 
                  type="submit" 
                  disabled={saving}
                  className="flex items-center gap-2 px-6 py-3 bg-brand-primary text-white rounded-lg hover:bg-brand-hover transition-all shadow-sm text-xs font-bold uppercase tracking-widest disabled:opacity-70 cursor-pointer"
                >
                  {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
                  {saving ? 'Menyimpan...' : 'Simpan Sekarang'}
                </button>
              </>
            ) : (
              <div className="px-6 py-3 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-bold uppercase tracking-[0.2em] italic border border-slate-200">
                Mode Lihat Saja (Hanya Admin / Ketua RT / Sekretaris yang dapat mengubah konfigurasi)
              </div>
            )}
          </div>
        </form>

        {/* User Management & Own Password */}
        <div className="space-y-6">
          <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm flex flex-col">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                  <Key size={16} className="text-brand-primary" />
                  Kelola Pengguna
                </h3>
                {canManageUsers && (
                  <button 
                    type="button"
                    onClick={() => setIsUserModalOpen(true)}
                    className="p-2 bg-brand-primary/5 text-brand-primary rounded-lg hover:bg-brand-primary/10 transition-colors cursor-pointer"
                    title="Tambah Akun"
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>

            <div className="space-y-3 flex-1 overflow-y-auto max-h-[520px] pr-2">
              {Array.isArray(users) && users.map(u => {
                const isInactive = String(u.STATUS || 'Aktif').toLowerCase() === 'nonaktif';
                return (
                  <div key={u.ID_USER} className="p-4 bg-slate-50 border border-slate-100 rounded-lg group hover:border-brand-primary/30 transition-all">
                    <div className="flex items-center justify-between gap-2 mb-2">
                       <p className="text-xs font-black text-slate-800 uppercase tracking-tight italic truncate">{u.NAMA}</p>
                       <div className="flex items-center gap-1.5 shrink-0">
                         {isInactive && (
                           <span className="text-[8px] font-black uppercase tracking-wider px-1.5 py-0.5 rounded bg-rose-100 text-rose-700 border border-rose-200">
                             Nonaktif
                           </span>
                         )}
                         <p className={cn(
                           "text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded shadow-sm",
                           u.ROLE === 'admin' ? "bg-slate-900 text-brand-primary" : "bg-brand-primary/10 text-brand-primary"
                         )}>{u.ROLE}</p>
                       </div>
                    </div>
                    <div className="flex items-center justify-between">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Username</p>
                        <p className="text-[10px] font-black text-slate-600">{u.USERNAME}</p>
                      </div>
                      {canManageUsers && (
                        <div className="flex items-center gap-1 opacity-100 sm:opacity-0 sm:group-hover:opacity-100 transition-opacity">
                          <button
                            type="button"
                            onClick={() => openEditUserModal(u)}
                            className="p-1.5 text-slate-400 hover:text-brand-primary hover:bg-slate-200/60 rounded transition-all cursor-pointer"
                            title="Ubah pengguna / reset password"
                          >
                            <Edit2 size={14} />
                          </button>
                          {u.ROLE !== 'admin' && (
                            <button 
                              type="button"
                              onClick={() => setDeleteConfirmUser(u)}
                              className="p-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 rounded transition-all cursor-pointer"
                              title="Hapus akun pengguna"
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>

            <div className="mt-6 p-4 bg-orange-50 border border-orange-100 rounded-lg">
               <p className="text-[9px] text-orange-700 font-bold uppercase tracking-widest leading-relaxed">
                 Hati-hati dalam menghapus akun. Akun Admin utama tidak bisa dihapus untuk alasan keamanan.
               </p>
            </div>
          </div>

          {/* Ganti Password Saya */}
          <form onSubmit={handleChangeOwnPassword} className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center gap-2">
              <KeyRound size={16} className="text-brand-primary" />
              <h3 className="text-xs font-black uppercase tracking-widest text-slate-600">
                Ganti Password Saya
              </h3>
            </div>
            <p className="text-[11px] text-slate-500">
              Perbarui password akun <strong>{user?.USERNAME}</strong> secara berkala untuk keamanan.
            </p>

            {pwdFeedback && (
              <div
                className={cn(
                  'p-2.5 rounded-lg border text-xs font-semibold flex items-center gap-2',
                  pwdFeedback.type === 'success'
                    ? 'bg-emerald-50 border-emerald-200 text-emerald-700'
                    : 'bg-rose-50 border-rose-200 text-rose-700'
                )}
              >
                {pwdFeedback.type === 'success' ? <CheckCircle2 size={14} /> : <AlertCircle size={14} />}
                <span>{pwdFeedback.text}</span>
              </div>
            )}

            <div className="space-y-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Password Saat Ini
                </label>
                <input
                  type="password"
                  value={pwdForm.currentPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, currentPassword: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none"
                  placeholder="••••••••"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Password Baru (min. 6 karakter)
                </label>
                <input
                  type="password"
                  value={pwdForm.newPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, newPassword: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none"
                  placeholder="Minimal 6 karakter"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Konfirmasi Password Baru
                </label>
                <input
                  type="password"
                  value={pwdForm.confirmPassword}
                  onChange={(e) => setPwdForm({ ...pwdForm, confirmPassword: e.target.value })}
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:ring-1 focus:ring-brand-primary outline-none"
                  placeholder="Ulangi password baru"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={changingPassword}
              className="w-full py-2.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-bold uppercase tracking-wider flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              {changingPassword && <Loader2 size={14} className="animate-spin" />}
              <span>{changingPassword ? 'Memperbarui...' : 'Perbarui Password'}</span>
            </button>
          </form>
        </div>
      </div>

      {/* User Modal */}
      <AnimatePresence>
        {isUserModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => !saving && setIsUserModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-md bg-white rounded-xl shadow-2xl overflow-hidden"
            >
                  <div className="bg-brand-primary/10 p-6 flex justify-between items-center text-brand-sidebar">
                <h3 className="text-sm font-black uppercase tracking-widest italic flex items-center gap-2">
                   <Plus size={18} className="text-brand-primary" />
                   Tambah Akun Pengguna
                </h3>
                <button onClick={() => setIsUserModalOpen(false)} className="p-1.5 hover:bg-brand-primary/10 rounded-lg">
                  <X size={20} />
                </button>
              </div>
              
              <div className="p-8 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">Nama Lengkap</label>
                  <input 
                    value={newUser.NAMA}
                    onChange={(e) => setNewUser({...newUser, NAMA: e.target.value})}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">Username</label>
                  <input 
                    value={newUser.USERNAME}
                    onChange={(e) => setNewUser({...newUser, USERNAME: e.target.value})}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">Password</label>
                  <input 
                    type="password"
                    value={newUser.PASSWORD}
                    onChange={(e) => setNewUser({...newUser, PASSWORD: e.target.value})}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">Role</label>
                  <select 
                    value={newUser.ROLE}
                    onChange={(e) => setNewUser({...newUser, ROLE: e.target.value})}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  >
                    <option value="warga">Warga</option>
                    <option value="ketua">Ketua</option>
                    <option value="sekretaris">Sekretaris</option>
                    <option value="bendahara">Bendahara</option>
                    <option value="admin">Admin</option>
                  </select>
                </div>
              </div>

              <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-4">
                <button 
                  onClick={() => setIsUserModalOpen(false)}
                  className="flex-1 py-3 rounded-lg border border-slate-200 text-slate-500 font-bold text-[10px] uppercase tracking-widest hover:bg-white"
                >
                  BATAL
                </button>
                <button 
                  onClick={handleAddUser}
                  className="flex-1 py-3 rounded-lg bg-brand-primary text-white font-bold hover:bg-brand-hover transition-all text-xs uppercase tracking-widest shadow-lg shadow-brand-primary/20"
                >
                  SIMPAN
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Edit User Modal */}
      <AnimatePresence>
        {editingUser && (
          <div className="fixed inset-0 z-[65] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !saving && setEditingUser(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.form
              onSubmit={handleUpdateUser}
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              className="relative w-full max-w-md bg-white rounded-xl shadow-2xl overflow-hidden z-10"
            >
              <div className="bg-brand-primary/10 p-6 flex justify-between items-center text-brand-sidebar">
                <h3 className="text-sm font-black uppercase tracking-widest italic flex items-center gap-2">
                  <Edit2 size={16} className="text-brand-primary" />
                  Ubah Akun Pengguna
                </h3>
                <button
                  type="button"
                  onClick={() => setEditingUser(null)}
                  className="p-1.5 hover:bg-brand-primary/10 rounded-lg cursor-pointer"
                >
                  <X size={20} />
                </button>
              </div>

              <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                    Username
                  </label>
                  <input
                    type="text"
                    readOnly
                    value={editingUser.USERNAME}
                    className="w-full p-3 bg-slate-100 border border-slate-200 rounded-lg text-sm font-bold text-slate-500 outline-none"
                  />
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                    Nama Lengkap
                  </label>
                  <input
                    type="text"
                    required
                    value={editUserForm.NAMA}
                    onChange={(e) => setEditUserForm({ ...editUserForm, NAMA: e.target.value })}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  />
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                      Role
                    </label>
                    <select
                      value={editUserForm.ROLE}
                      disabled={String(editingUser.ID_USER) === String(user?.ID_USER)}
                      onChange={(e) => setEditUserForm({ ...editUserForm, ROLE: e.target.value })}
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800 disabled:opacity-60"
                    >
                      <option value="warga">Warga</option>
                      <option value="ketua">Ketua</option>
                      <option value="sekretaris">Sekretaris</option>
                      <option value="bendahara">Bendahara</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                      Status Akun
                    </label>
                    <select
                      value={editUserForm.STATUS}
                      disabled={String(editingUser.ID_USER) === String(user?.ID_USER)}
                      onChange={(e) =>
                        setEditUserForm({
                          ...editUserForm,
                          STATUS: e.target.value === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
                        })
                      }
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800 disabled:opacity-60"
                    >
                      <option value="Aktif">Aktif</option>
                      <option value="Nonaktif">Nonaktif</option>
                    </select>
                  </div>
                </div>
                <div className="space-y-1.5">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                    Reset Password (Opsional, min. 6 karakter)
                  </label>
                  <input
                    type="password"
                    value={editUserForm.PASSWORD}
                    onChange={(e) => setEditUserForm({ ...editUserForm, PASSWORD: e.target.value })}
                    placeholder="Biarkan kosong jika tidak diganti"
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg focus:ring-1 focus:ring-brand-primary outline-none text-sm font-bold text-slate-800"
                  />
                </div>
              </div>

              <div className="p-6 bg-slate-50 border-t border-slate-100 flex gap-4">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setEditingUser(null)}
                  className="flex-1 py-3 rounded-lg border border-slate-200 text-slate-500 font-bold text-[10px] uppercase tracking-widest hover:bg-white cursor-pointer"
                >
                  BATAL
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="flex-1 py-3 rounded-lg bg-brand-primary text-white font-bold hover:bg-brand-hover transition-all text-xs uppercase tracking-widest shadow-lg shadow-brand-primary/20 cursor-pointer disabled:opacity-60"
                >
                  {saving ? 'MENYIMPAN...' : 'SIMPAN'}
                </button>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* Delete User Confirmation Modal */}
      <AnimatePresence>
        {deleteConfirmUser && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !saving && setDeleteConfirmUser(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 space-y-4 border border-rose-100 z-10"
            >
              <div className="w-11 h-11 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <Trash2 size={20} />
              </div>
              <div className="text-center space-y-1">
                <h3 className="text-base font-bold text-slate-800">Hapus Akun Pengguna?</h3>
                <p className="text-xs text-slate-500">
                  Akun <strong>{deleteConfirmUser.NAMA}</strong> ({deleteConfirmUser.USERNAME}) akan dihapus dari akses sistem.
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => setDeleteConfirmUser(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold uppercase tracking-wider hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleDeleteUser(deleteConfirmUser.ID_USER)}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50"
                >
                  {saving ? 'Menghapus...' : 'Ya, Hapus'}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
