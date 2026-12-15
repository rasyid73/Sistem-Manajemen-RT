import React, { useState, useEffect, useMemo } from 'react';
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
  Upload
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
  THEME: 'emerald'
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
  const [deleteConfirmUser, setDeleteConfirmUser] = useState<User | null>(null);
  const [clearTokenRequested, setClearTokenRequested] = useState(false);

  const [showFonnteToken, setShowFonnteToken] = useState(false);
  const [testingFonnte, setTestingFonnte] = useState(false);
  const [fonnteTestResult, setFonnteTestResult] = useState<{
    status: 'success' | 'error';
    message: string;
    timestamp?: Date;
  } | null>(null);

  const isMaskedToken = (settings?.TOKEN_FONNTE || '').startsWith('••••');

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

  useEffect(() => {
    fetchData();
  }, []);

  async function fetchData() {
    try {
      setLoading(true);
      const [settingsData, usersData] = await Promise.all([
        api.fetch('getSettings'),
        canViewUsers ? api.fetch('getUsers').catch(() => []) : Promise.resolve([])
      ]);
      if (Array.isArray(settingsData) && settingsData.length > 0) {
        const s = settingsData[0];
        setSettings(prev => ({ ...prev, ...s }));
        if (s.THEME) {
          localStorage.setItem('rt_theme', s.THEME);
        }
      }
      setUsers(Array.isArray(usersData) ? usersData : []);
    } catch (error) {
      console.error('Error fetching data:', error);
      setMessage({ type: 'error', text: 'Gagal memuat konfigurasi sistem.' });
    } finally {
      setLoading(false);
    }
  }

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!settings) return;

    const cleanPhone = formatIndonesianPhone(settings.NOMOR_HP || '');
    if (settings.NOMOR_HP && !isValidIndonesianPhone(cleanPhone)) {
      const err = validateIndonesianPhone(settings.NOMOR_HP);
      setMessage({ type: 'error', text: err || 'Nomor HP Official tidak valid. Harus format Indonesia (628xxx).' });
      return;
    }

    const officerPhones: Array<{ key: 'HP_KETUA_RT' | 'HP_SEKRETARIS' | 'HP_BENDAHARA'; label: string }> = [
      { key: 'HP_KETUA_RT', label: 'No. WA Ketua RT' },
      { key: 'HP_SEKRETARIS', label: 'No. WA Sekretaris' },
      { key: 'HP_BENDAHARA', label: 'No. WA Bendahara' },
    ];
    const normalizedOfficerPhones: Record<string, string> = {};
    for (const op of officerPhones) {
      const raw = String((settings as any)[op.key] || '').trim();
      if (raw) {
        const cleaned = formatIndonesianPhone(raw);
        if (!isValidIndonesianPhone(cleaned)) {
          setMessage({ type: 'error', text: `${op.label} tidak valid. Gunakan format Indonesia (08xxx / 628xxx).` });
          return;
        }
        normalizedOfficerPhones[op.key] = cleaned;
      } else {
        normalizedOfficerPhones[op.key] = '';
      }
    }

    const rawToken = (settings.TOKEN_FONNTE || '').trim();
    const payload: any = {
      ...settings,
      ...normalizedOfficerPhones,
      NOMOR_HP: cleanPhone,
      TOKEN_FONNTE: rawToken
    };
    if (clearTokenRequested) {
      payload.CLEAR_TOKEN_FONNTE = true;
      payload.TOKEN_FONNTE = '';
    }

    try {
      setSaving(true);
      setMessage(null);

      if (payload.THEME) {
        localStorage.setItem('rt_theme', payload.THEME);
      }

      const res: any = await api.fetch('updateSettings', payload);
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan pengaturan');
      }
      setClearTokenRequested(false);
      await fetchData();
      setMessage({ type: 'success', text: 'Pengaturan RT berhasil disimpan ke server!' });
      window.dispatchEvent(new Event('storage'));
      setTimeout(() => setMessage(null), 3500);
    } catch (error: any) {
      console.error('Error saving settings:', error);
      setMessage({ type: 'error', text: error.message || 'Gagal menyimpan pengaturan ke server.' });
    } finally {
      setSaving(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    if (name === 'TOKEN_FONNTE') {
      setClearTokenRequested(false);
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

  const themes = [
    { id: 'emerald', name: 'Emerald Green', color: '#059669' },
    { id: 'blue', name: 'Ocean Blue', color: '#2563eb' },
    { id: 'indigo', name: 'Royal Indigo', color: '#4f46e5' },
    { id: 'rose', name: 'Sweet Rose', color: '#e11d48' },
    { id: 'amber', name: 'Golden Amber', color: '#d97706' },
    { id: 'slate', name: 'Modern Slate', color: '#475569' },
  ];

  const handleThemeSelect = (themeId: string) => {
    if (!canEditSettings) return;
    // 1. Instantly apply theme to DOM root
    document.documentElement.setAttribute('data-theme', themeId);
    // 2. Save to localStorage for immediate persistence
    localStorage.setItem('rt_theme', themeId);
    // 3. Broadcast custom event to update App layout and other components
    window.dispatchEvent(new CustomEvent('rt_theme_change', { detail: themeId }));
    // 4. Update state in Setting page
    setSettings(prev => prev ? { ...prev, THEME: themeId } : null);
    // 5. Persist to backend/sheet in background without needing user to click "Simpan"
    api.fetch('updateSettings', { ...(settings || {}), THEME: themeId }).catch(err => {
      console.warn('[THEME] Background auto-save warning:', err);
    });
  };

  return (
    <div className="max-w-6xl mx-auto space-y-8 pb-12">
      <div className="flex items-center justify-between mb-2">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <Settings size={23} className="text-brand-primary" />
            Konfigurasi Sistem RT.ID
          </h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">Kelola Identitas, Pengurus, dan Akses Pengguna</p>
        </div>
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

          {/* Visual & Tema - Compact Minimal */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
            <div className="flex items-center justify-between">
              <h3 className="text-[9px] font-black uppercase tracking-[0.2em] text-slate-400 flex items-center gap-2">
                <Zap size={14} className="text-brand-primary" />
                Pilih Tema Warna
              </h3>
              <span className="text-[9px] font-bold text-emerald-600 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full uppercase tracking-wider">
                Otomatis Berubah Saat Dipilih
              </span>
            </div>
            
            <div className="flex flex-wrap gap-5">
              {themes.map((t) => (
                <button
                  key={t.id}
                  type="button"
                  disabled={!canEditSettings}
                  onClick={() => handleThemeSelect(t.id)}
                  className="group flex flex-col items-center gap-1.5 transition-all focus:outline-none disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  <div 
                    className={cn(
                      "w-8 h-8 rounded-full shadow-inner border transition-all",
                      (settings?.THEME || 'emerald') === t.id 
                        ? "border-brand-primary ring-2 ring-brand-primary/20 scale-110 shadow-md" 
                        : "border-black/5 hover:scale-105"
                    )}
                    style={{ backgroundColor: t.color }}
                  />
                  <span className={cn(
                    "text-[8px] font-black uppercase tracking-tight transition-colors",
                    (settings?.THEME || 'emerald') === t.id ? "text-brand-primary font-bold" : "text-slate-400 group-hover:text-slate-600"
                  )}>
                    {t.name.split(' ')[0]}
                  </span>
                </button>
              ))}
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
                    <label className="flex items-center gap-1.5 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 text-xs font-bold uppercase tracking-wider cursor-pointer shadow-xs transition-colors">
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
                            setSettings(prev => ({ ...prev, LOGO_KOP_SURAT: b64 }));
                            try {
                              localStorage.setItem('rt_kop_surat_logo', b64);
                            } catch {}
                          } catch {
                            setMessage({ type: 'error', text: 'Gagal memproses gambar logo.' });
                          }
                        }}
                      />
                    </label>

                    {settings?.LOGO_KOP_SURAT && (
                      <button
                        type="button"
                        onClick={() => {
                          setSettings(prev => prev ? { ...prev, LOGO_KOP_SURAT: '' } : null);
                          try {
                            localStorage.removeItem('rt_kop_surat_logo');
                          } catch {}
                        }}
                        className="flex items-center gap-1.5 px-3 py-2 bg-white text-slate-700 border border-slate-200 rounded-lg hover:bg-slate-100 text-xs font-bold uppercase tracking-wider cursor-pointer"
                        title="Kembalikan ke lambang daerah standar"
                      >
                        <RotateCcw size={14} />
                        <span>Reset Logo Standar</span>
                      </button>
                    )}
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
              <div className="bg-emerald-950 p-8 rounded-xl text-white shadow-lg shadow-emerald-900/20 relative overflow-hidden">
                <div className="relative z-10">
                  <h4 className="text-sm font-bold mb-3 flex items-center gap-2 uppercase tracking-widest text-emerald-400">
                      <Building2 size={16} />
                      Catatan Alamat
                  </h4>
                  <div className="space-y-1.5">
                      <label className="text-[10px] font-bold text-emerald-500 uppercase tracking-wider ml-1">Alamat Lengkap Kantor / Pos RT</label>
                      <textarea 
                        name="ALAMAT_LENGKAP"
                        value={settings?.ALAMAT_LENGKAP || ''}
                        onChange={handleChange}
                        rows={3}
                        className="w-full px-4 py-3 bg-emerald-900/50 border border-emerald-800 rounded-lg focus:ring-1 focus:ring-emerald-500 outline-none text-xs font-medium text-emerald-100 placeholder-emerald-800"
                        placeholder="Masukkan alamat lengkap RT..."
                      />
                  </div>
                </div>
                <Building2 size={120} className="absolute -right-10 -bottom-10 opacity-5 text-emerald-100" />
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

          <div className="flex justify-end pt-4">
            {canEditSettings ? (
              <button 
                type="submit" 
                disabled={saving}
                className="flex items-center gap-2 px-8 py-3.5 bg-brand-primary text-white rounded-lg hover:bg-brand-hover transition-all shadow-lg shadow-brand-primary/20 text-xs font-bold uppercase tracking-widest disabled:opacity-70"
              >
                {saving ? <Loader2 className="animate-spin" size={18} /> : <Save size={18} />}
                {saving ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            ) : (
              <div className="px-6 py-3 bg-slate-100 text-slate-400 rounded-lg text-[10px] font-bold uppercase tracking-[0.2em] italic border border-slate-200">
                Mode Lihat Saja (Hanya Admin / Ketua RT / Sekretaris yang dapat mengubah konfigurasi)
              </div>
            )}
          </div>
        </form>

        {/* User Management */}
        <div className="space-y-6">
          <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm flex flex-col h-full">
              <div className="flex items-center justify-between mb-6">
                <h3 className="text-xs font-black uppercase tracking-widest text-slate-400 flex items-center gap-2">
                  <Key size={16} className="text-brand-primary" />
                  Kelola Pengguna
                </h3>
                {canManageUsers && (
                  <button 
                    onClick={() => setIsUserModalOpen(true)}
                    className="p-2 bg-brand-primary/5 text-brand-primary rounded-lg hover:bg-brand-primary/10 transition-colors"
                    title="Tambah Akun"
                  >
                    <Plus size={16} />
                  </button>
                )}
              </div>

            <div className="space-y-3 flex-1 overflow-y-auto max-h-[600px] pr-2">
              {Array.isArray(users) && users.map(u => (
                <div key={u.ID_USER} className="p-4 bg-slate-50 border border-slate-100 rounded-lg group hover:border-brand-primary/30 transition-all">
                  <div className="flex items-center justify-between mb-2">
                     <p className="text-xs font-black text-slate-800 uppercase tracking-tight italic">{u.NAMA}</p>
                     <p className={cn(
                       "text-[8px] font-black uppercase tracking-[0.2em] px-2 py-0.5 rounded shadow-sm",
                       u.ROLE === 'admin' ? "bg-slate-900 text-brand-primary" : "bg-brand-primary/10 text-brand-primary"
                     )}>{u.ROLE}</p>
                  </div>
                  <div className="flex items-center justify-between">
                    <div>
                      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Username</p>
                      <p className="text-[10px] font-black text-slate-600">{u.USERNAME}</p>
                    </div>
                    {canManageUsers && u.ROLE !== 'admin' && (
                      <button 
                        type="button"
                        onClick={() => setDeleteConfirmUser(u)}
                        className="p-1.5 text-slate-300 hover:text-red-500 hover:bg-red-50 rounded transition-all opacity-0 group-hover:opacity-100 cursor-pointer"
                        title="Hapus akun pengguna"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>

            <div className="mt-6 p-4 bg-orange-50 border border-orange-100 rounded-lg">
               <p className="text-[9px] text-orange-700 font-bold uppercase tracking-widest leading-relaxed">
                 Hati-hati dalam menghapus akun. Akun Admin utama tidak bisa dihapus untuk alasan keamanan.
               </p>
            </div>
          </div>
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
