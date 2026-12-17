import React, { useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  Lock,
  User as UserIcon,
  Loader2,
  Eye,
  EyeOff,
  UserPlus,
  CheckCircle2,
  AlertCircle,
  Users,
  ArrowRight,
  Check,
  ShieldCheck
} from 'lucide-react';
import { api } from '../services/api';
import { User } from '../types';
import { cn } from '../lib/utils';
import { normalizeThemeId } from '../utils/themeHelper';

interface LoginProps {
  onLogin: (user: User) => void;
  initialNeedsAdminSetup?: boolean;
  sessionNotice?: string | null;
}

export default function Login({ onLogin, initialNeedsAdminSetup = false, sessionNotice = null }: LoginProps) {
  useEffect(() => {
    const saved = localStorage.getItem('rt_theme');
    document.documentElement.setAttribute('data-theme', normalizeThemeId(saved));
  }, []);

  const [activeTab, setActiveTab] = useState<'login' | 'register'>('login');
  const [needsAdminSetup, setNeedsAdminSetup] = useState(initialNeedsAdminSetup);

  // Login States
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // First-run Admin Setup States
  const [setupForm, setSetupForm] = useState({
    nama: 'Administrator RT',
    username: 'admin',
    password: '',
    confirmPassword: '',
  });
  const [setupLoading, setSetupLoading] = useState(false);
  const [setupError, setSetupError] = useState('');

  // Register States
  const [registerType, setRegisterType] = useState<'warga' | 'non-warga'>('warga');
  const [registerForm, setRegisterForm] = useState({
    nama: '',
    nik: '',
    password: '',
    confirmPassword: '',
  });
  const [registerLoading, setRegisterLoading] = useState(false);
  const [registerError, setRegisterError] = useState('');
  const [registerSuccess, setRegisterSuccess] = useState<string | null>(null);

  const handleLoginSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    const cleanUsername = username.trim();
    const cleanPassword = password;

    if (!cleanUsername) {
      setError('Username / NIK wajib diisi.');
      setLoading(false);
      return;
    }

    if (!cleanPassword) {
      setError('Password wajib diisi.');
      setLoading(false);
      return;
    }

    try {
      const response = await api.login({
        username: cleanUsername,
        password: cleanPassword,
      });

      if (response && response.success && response.user) {
        onLogin(response.user);
        return;
      }
      setError(response?.message || 'Username atau password salah.');
    } catch (err: any) {
      setError(err.message || 'Username atau password salah. Periksa kembali data login Anda.');
    } finally {
      setLoading(false);
    }
  };

  const handleSetupAdminSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSetupError('');

    if (!setupForm.nama.trim() || !setupForm.username.trim()) {
      setSetupError('Nama dan Username Admin wajib diisi.');
      return;
    }
    if (setupForm.password.length < 6) {
      setSetupError('Password Admin minimal 6 karakter.');
      return;
    }
    if (setupForm.password !== setupForm.confirmPassword) {
      setSetupError('Konfirmasi password tidak cocok.');
      return;
    }

    try {
      setSetupLoading(true);
      const res = await api.setupAdmin({
        nama: setupForm.nama.trim(),
        username: setupForm.username.trim(),
        password: setupForm.password,
      });
      if (res?.success && res?.user) {
        setNeedsAdminSetup(false);
        onLogin(res.user);
      } else {
        setSetupError(res?.message || 'Gagal membuat akun Administrator.');
      }
    } catch (err: any) {
      setSetupError(err.message || 'Gagal membuat akun Administrator.');
    } finally {
      setSetupLoading(false);
    }
  };

  const handleRegisterChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setRegisterForm({
      ...registerForm,
      [e.target.name]: e.target.value,
    });
    setRegisterError('');
  };

  const handleRegisterSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setRegisterError('');
    setRegisterSuccess(null);

    const nama = registerForm.nama.trim();
    const nikOrUser = registerForm.nik.trim();

    if (nama.length < 2) {
      setRegisterError('Nama Lengkap / Nama Usaha wajib diisi (minimal 2 karakter).');
      return;
    }

    if (!nikOrUser) {
      setRegisterError('NIK / Username wajib diisi.');
      return;
    }

    if (registerType === 'warga' && !/^\d{16}$/.test(nikOrUser)) {
      setRegisterError('NIK warga harus terdiri dari tepat 16 digit angka sesuai KTP.');
      return;
    }

    if (registerForm.password.length < 6) {
      setRegisterError('Password akun minimal 6 karakter.');
      return;
    }

    if (registerForm.password !== registerForm.confirmPassword) {
      setRegisterError('Konfirmasi password tidak cocok.');
      return;
    }

    try {
      setRegisterLoading(true);
      const displayNama =
        registerType === 'non-warga' ? `${nama} (Non-Warga)` : nama;

      const res = await api.register({
        nama: displayNama,
        username: nikOrUser,
        password: registerForm.password,
      });

      if (res?.success && res?.user) {
        setRegisterSuccess(`Pendaftaran berhasil! Akun "${res.user.USERNAME}" siap digunakan.`);
        setTimeout(() => {
          onLogin(res.user);
        }, 700);
      } else {
        setRegisterError(res?.message || 'Pendaftaran gagal.');
      }
    } catch (err: any) {
      setRegisterError(err.message || 'Gagal memproses pendaftaran akun.');
    } finally {
      setRegisterLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 relative overflow-hidden py-12">
      <div className="absolute top-0 left-0 w-full h-1.5 bg-brand-banner-gradient" />
      <div className="absolute top-0 left-0 w-full h-full pointer-events-none opacity-[0.04]">
        <div className="absolute top-10 left-10 w-64 h-64 border-[40px] border-brand-primary rotate-12"></div>
        <div className="absolute bottom-20 right-20 w-96 h-96 border-[60px] border-brand-sidebar -rotate-12"></div>
      </div>

      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: [0.22, 1, 0.36, 1] }}
        className="max-w-lg w-full bg-white rounded-2xl shadow-2xl shadow-slate-200/80 border border-slate-200 relative z-10 overflow-hidden"
      >
        <div className="p-8 pb-6 bg-gradient-to-b from-slate-50/80 to-white border-b border-slate-100 flex flex-col items-center text-center">
          <motion.div
            initial={{ scale: 0.9, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ delay: 0.1, duration: 0.25 }}
            className="w-16 h-20 flex items-center justify-center mb-3"
          >
            <img
              src="/assets/aistudio/logo_baru_bna_3d34c31c.png"
              alt="Logo Resmi Kabupaten Banjarnegara"
              className="w-full h-full object-contain"
            />
          </motion.div>

          <h1 className="text-xl font-bold text-slate-800 tracking-tight">
            Sistem Administrasi RT
          </h1>
          <p className="text-[11px] font-bold text-slate-400 uppercase tracking-widest mt-1">
            Portal Warga & Pelayanan Lingkungan Mandiri
          </p>

          {!needsAdminSetup && (
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl mt-5 w-full max-w-xs border border-slate-200/70">
              <button
                type="button"
                onClick={() => {
                  setActiveTab('login');
                  setError('');
                }}
                className={cn(
                  'flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center flex items-center justify-center gap-1.5',
                  activeTab === 'login'
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                <UserIcon size={14} />
                <span>Masuk Akun</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setActiveTab('register');
                  setRegisterError('');
                  setRegisterSuccess(null);
                }}
                className={cn(
                  'flex-1 py-2 text-xs font-bold rounded-lg transition-all text-center flex items-center justify-center gap-1.5',
                  activeTab === 'register'
                    ? 'bg-brand-primary text-white shadow-xs'
                    : 'text-slate-500 hover:text-slate-800'
                )}
              >
                <UserPlus size={14} />
                <span>Daftar Akun</span>
              </button>
            </div>
          )}
        </div>

        {/* FIRST-RUN INITIAL ADMIN SETUP */}
        {needsAdminSetup ? (
          <div className="p-8 space-y-5">
            <div className="p-4 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-3">
              <ShieldCheck size={20} className="text-emerald-700 shrink-0 mt-0.5" />
              <div className="text-xs text-emerald-900 space-y-1">
                <p className="font-bold">Konfigurasi Awal Administrator</p>
                <p className="text-[11px] leading-relaxed">
                  Belum ada akun Administrator terdaftar. Buat akun Admin pertama Anda untuk mulai mengelola sistem RT.
                </p>
              </div>
            </div>

            {setupError && (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-center gap-2">
                <AlertCircle size={16} className="shrink-0" />
                <span>{setupError}</span>
              </div>
            )}

            <form onSubmit={handleSetupAdminSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                  Nama Lengkap Admin
                </label>
                <input
                  type="text"
                  value={setupForm.nama}
                  onChange={(e) => setSetupForm({ ...setupForm, nama: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/30"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                  Username Admin
                </label>
                <input
                  type="text"
                  value={setupForm.username}
                  onChange={(e) => setSetupForm({ ...setupForm, username: e.target.value })}
                  required
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/30"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                    Password (Min. 6 Karakter)
                  </label>
                  <input
                    type="password"
                    value={setupForm.password}
                    onChange={(e) => setSetupForm({ ...setupForm, password: e.target.value })}
                    required
                    minLength={6}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/30"
                  />
                </div>
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                    Konfirmasi Password
                  </label>
                  <input
                    type="password"
                    value={setupForm.confirmPassword}
                    onChange={(e) =>
                      setSetupForm({ ...setupForm, confirmPassword: e.target.value })
                    }
                    required
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/30"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={setupLoading}
                className="w-full bg-brand-primary hover:bg-brand-hover text-white font-bold py-3.5 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 text-xs uppercase tracking-wider"
              >
                {setupLoading ? (
                  <Loader2 className="animate-spin" size={16} />
                ) : (
                  <>
                    <span>Buat Akun Admin & Masuk</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>
          </div>
        ) : activeTab === 'login' ? (
          <div className="p-8 space-y-6">
            {sessionNotice && (
              <div className="p-3 bg-amber-50 border border-amber-200 text-amber-800 text-xs rounded-xl flex items-center gap-2 font-medium">
                <AlertCircle size={16} className="shrink-0 text-amber-600" />
                <span>{sessionNotice}</span>
              </div>
            )}
            <form onSubmit={handleLoginSubmit} className="space-y-5">
              <div className="space-y-1.5">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Username / NIK Warga
                  </label>
                  <span className="text-[9px] font-medium text-slate-400">
                    Masukkan username atau NIK Anda
                  </span>
                </div>
                <div className="relative">
                  <UserIcon
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    size={17}
                  />
                  <input
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    required
                    className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all outline-none text-xs font-medium"
                    placeholder="Masukkan username atau NIK..."
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400"
                    size={17}
                  />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    className="w-full pl-10 pr-11 py-2.5 bg-slate-50 border border-slate-200 rounded-lg focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all outline-none text-xs font-medium"
                    placeholder="Masukkan password..."
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                    tabIndex={-1}
                  >
                    {showPassword ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
              </div>

              {error && (
                <motion.div
                  initial={{ opacity: 0, y: -5 }}
                  animate={{ opacity: 1, y: 0 }}
                  className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-start gap-2.5 leading-relaxed"
                >
                  <AlertCircle size={17} className="text-rose-600 shrink-0 mt-0.5" />
                  <div className="space-y-1">
                    <p className="font-bold text-[11px] uppercase tracking-wide">
                      Login Belum Berhasil
                    </p>
                    <p className="text-[11px]">{error}</p>
                  </div>
                </motion.div>
              )}

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-brand-primary hover:bg-brand-hover text-white font-bold py-3.5 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 shadow-md shadow-brand-primary/20 text-xs uppercase tracking-wider cursor-pointer"
              >
                {loading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    <span>Memverifikasi...</span>
                  </>
                ) : (
                  <>
                    <span>Masuk ke Dashboard</span>
                    <ArrowRight size={15} />
                  </>
                )}
              </button>
            </form>

            {/* PETUNJUK AKSES WARGA RT */}
            <div className="p-4 bg-slate-50 rounded-xl border border-slate-200/80 space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                  Panduan Akses Warga:
                </span>
              </div>

              <div className="p-3 bg-white border border-slate-200 rounded-lg flex items-center justify-between gap-3">
                <div>
                  <p className="font-bold text-slate-800 text-xs flex items-center gap-1.5">
                    <Users size={13} className="text-teal-600" />
                    <span>Warga RT</span>
                  </p>
                  <p className="text-[11px] text-slate-500 mt-0.5">
                    Gunakan NIK yang telah didaftarkan beserta password pribadi Anda.
                  </p>
                </div>
                <span className="text-[9px] font-bold text-teal-700 bg-teal-50 border border-teal-200 px-2 py-1 rounded shrink-0">
                  Layanan Mandiri
                </span>
              </div>

              <div className="pt-2 border-t border-slate-200/60 flex items-center justify-between text-[10px] text-slate-500">
                <span>Belum memiliki akun warga?</span>
                <button
                  type="button"
                  onClick={() => setActiveTab('register')}
                  className="font-bold text-brand-primary hover:underline cursor-pointer"
                >
                  Daftar Akun Baru Disini ➔
                </button>
              </div>
            </div>
          </div>
        ) : (
          <div className="p-8 space-y-6">
            <div className="space-y-2">
              <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block ml-1">
                Pilih Jenis Pendaftaran:
              </label>
              <div className="grid grid-cols-2 gap-3">
                <button
                  type="button"
                  onClick={() => setRegisterType('warga')}
                  className={cn(
                    'p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer',
                    registerType === 'warga'
                      ? 'border-brand-primary bg-brand-primary/5 ring-1 ring-brand-primary/30'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-800">Warga RT</span>
                    {registerType === 'warga' && (
                      <div className="w-4 h-4 rounded-full bg-brand-primary text-white flex items-center justify-center text-[10px]">
                        ✓
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-tight">
                    Warga berdomisili di lingkungan RT untuk layanan pengaduan & surat.
                  </p>
                </button>

                <button
                  type="button"
                  onClick={() => setRegisterType('non-warga')}
                  className={cn(
                    'p-3.5 rounded-xl border text-left transition-all flex flex-col justify-between cursor-pointer',
                    registerType === 'non-warga'
                      ? 'border-brand-primary bg-brand-primary/5 ring-1 ring-brand-primary/30'
                      : 'border-slate-200 hover:border-slate-300 bg-white'
                  )}
                >
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-xs font-bold text-slate-800">Non-Warga</span>
                    {registerType === 'non-warga' && (
                      <div className="w-4 h-4 rounded-full bg-brand-primary text-white flex items-center justify-center text-[10px]">
                        ✓
                      </div>
                    )}
                  </div>
                  <p className="text-[10px] text-slate-500 leading-tight">
                    Penghuni kontrakan / pemilik usaha / donatur lingkungan.
                  </p>
                </button>
              </div>
            </div>

            {registerSuccess && (
              <motion.div
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-4 bg-emerald-50 border border-emerald-300 rounded-xl flex items-start gap-3 text-xs text-emerald-900"
              >
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-bold">Pendaftaran Berhasil!</p>
                  <p className="text-[11px] leading-relaxed">{registerSuccess}</p>
                </div>
              </motion.div>
            )}

            {registerError && (
              <motion.div
                initial={{ opacity: 0, y: -5 }}
                animate={{ opacity: 1, y: 0 }}
                className="p-3.5 bg-rose-50 border border-rose-200 text-rose-800 text-xs rounded-xl flex items-start gap-2.5 leading-relaxed"
              >
                <AlertCircle size={17} className="text-rose-600 shrink-0 mt-0.5" />
                <div className="space-y-0.5">
                  <p className="font-bold text-[11px] uppercase tracking-wide">Pendaftaran Gagal</p>
                  <p className="text-[11px]">{registerError}</p>
                </div>
              </motion.div>
            )}

            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div className="space-y-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                  {registerType === 'warga'
                    ? 'Nama Lengkap (Sesuai KTP) *'
                    : 'Nama Lengkap / Nama Usaha *'}
                </label>
                <input
                  type="text"
                  name="nama"
                  value={registerForm.nama}
                  onChange={handleRegisterChange}
                  required
                  placeholder={
                    registerType === 'warga'
                      ? 'Contoh: Ahmad Hidayat'
                      : 'Contoh: Toko Berkah (Ruko B-3)'
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
                />
              </div>

              <div className="space-y-1">
                <div className="flex items-center justify-between ml-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    {registerType === 'warga'
                      ? 'NIK (16 Digit) *'
                      : 'Username / Nomor Identitas *'}
                  </label>
                  <span className="text-[9px] text-brand-primary font-bold">
                    Digunakan untuk masuk
                  </span>
                </div>
                <input
                  type="text"
                  name="nik"
                  value={registerForm.nik}
                  onChange={handleRegisterChange}
                  required
                  maxLength={registerType === 'warga' ? 16 : 24}
                  placeholder={
                    registerType === 'warga'
                      ? '16 digit NIK (contoh: 330406...)'
                      : 'Username atau Nomor KTP'
                  }
                  className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono outline-none focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
                />
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                    Password (Min. 6 Karakter)
                  </label>
                  <input
                    type="password"
                    name="password"
                    value={registerForm.password}
                    onChange={handleRegisterChange}
                    required
                    minLength={6}
                    placeholder="Minimal 6 karakter"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-1 focus:ring-brand-primary font-mono"
                  />
                </div>

                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider ml-1">
                    Konfirmasi Password
                  </label>
                  <input
                    type="password"
                    name="confirmPassword"
                    value={registerForm.confirmPassword}
                    onChange={handleRegisterChange}
                    required
                    placeholder="Ketik ulang password"
                    className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs outline-none focus:ring-1 focus:ring-brand-primary font-mono"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={registerLoading}
                className="w-full bg-brand-primary hover:bg-brand-hover text-white font-bold py-3 rounded-lg flex items-center justify-center gap-2 transition-all disabled:opacity-70 shadow-md shadow-brand-primary/20 text-xs uppercase tracking-wider mt-2 cursor-pointer"
              >
                {registerLoading ? (
                  <>
                    <Loader2 className="animate-spin" size={16} />
                    <span>Mendaftarkan Akun...</span>
                  </>
                ) : (
                  <>
                    <Check size={16} />
                    <span>Daftarkan Akun Sekarang</span>
                  </>
                )}
              </button>
            </form>

            <div className="pt-2 text-center text-[10px] text-slate-400">
              <span>Sudah memiliki akun terdaftar?</span>{' '}
              <button
                type="button"
                onClick={() => setActiveTab('login')}
                className="font-bold text-brand-primary hover:underline ml-1 cursor-pointer"
              >
                Masuk Disini
              </button>
            </div>
          </div>
        )}

        <div className="p-4 bg-slate-50 border-t border-slate-100 text-center">
          <p className="text-[10px] text-slate-400 font-bold uppercase tracking-widest">
            Sistem Administrasi RT • Keamanan Data Terjamin
          </p>
        </div>
      </motion.div>
    </div>
  );
}
