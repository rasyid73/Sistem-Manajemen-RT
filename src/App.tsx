import React, { useState, useEffect, useCallback } from 'react';
import { BrowserRouter, Routes, Route, Navigate, Link, useLocation } from 'react-router-dom';
import { motion, AnimatePresence } from 'motion/react';
import {
  Users,
  Wallet,
  MessageSquare,
  FileText,
  LayoutDashboard,
  LogOut,
  Sparkles,
  Settings as SettingsIcon,
  Loader2,
  Menu,
  X
} from 'lucide-react';
import { cn } from './lib/utils';
import { User, Role, Setting } from './types';
import { api } from './services/api';

import Dashboard from './pages/Dashboard';
import WargaPage from './pages/Warga';
import KeuanganPage from './pages/Keuangan';
import PengaduanPage from './pages/Pengaduan';
import SuratPage from './pages/Surat';
import SettingPage from './pages/Setting';
import WhatsAppPage from './pages/WhatsApp';
import GeminiChatPage from './pages/GeminiChat';
import Login from './pages/Login';

function ProtectedRoute({
  user,
  allowedRoles,
  children,
}: {
  user: User;
  allowedRoles: Role[];
  children: React.ReactNode;
}) {
  if (!allowedRoles.includes(user.ROLE)) {
    return <Navigate to="/" replace />;
  }
  return <>{children}</>;
}

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [needsAdminSetup, setNeedsAdminSetup] = useState(false);
  const [settings, setSettings] = useState<Setting | null>(null);
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);

  const checkSession = useCallback(async () => {
    setCheckingAuth(true);
    setSessionError(null);
    try {
      // Remove legacy untrusted localStorage credentials if present
      localStorage.removeItem('rt_user');
      localStorage.removeItem('rt_session');
      localStorage.removeItem('rt_custom_users');

      const res = await api.getAuthStatus();
      setNeedsAdminSetup(Boolean(res?.needsAdminSetup));
      if (res?.authenticated && res?.user) {
        setUser(res.user);
        setSessionNotice(null);
      } else {
        setUser(null);
      }
    } catch (err: any) {
      setSessionError(err?.message || 'Tidak dapat terhubung ke server portal RT.');
    } finally {
      setCheckingAuth(false);
    }
  }, []);

  useEffect(() => {
    checkSession();
    const handleUnauthorized = () => {
      setUser(prev => {
        if (prev) {
          setSessionNotice('Sesi login Anda telah berakhir atau tidak valid. Silakan masuk kembali.');
        }
        return null;
      });
    };
    window.addEventListener('rt_unauthorized', handleUnauthorized);
    return () => window.removeEventListener('rt_unauthorized', handleUnauthorized);
  }, [checkSession]);

  useEffect(() => {
    if (user) {
      api
        .fetch('getSettings')
        .then((data) => {
          if (Array.isArray(data) && data.length > 0) {
            setSettings(data[0]);
          }
        })
        .catch(() => {});
    } else {
      setSettings(null);
    }
  }, [user]);

  const handleLogin = (userData: User) => {
    setNeedsAdminSetup(false);
    setSessionNotice(null);
    setSessionError(null);
    setUser(userData);
  };

  const handleLogout = async () => {
    await api.logout();
    setSessionNotice(null);
    setUser(null);
  };

  useEffect(() => {
    const savedTheme = localStorage.getItem('rt_theme') || settings?.THEME;
    if (savedTheme) {
      document.documentElement.setAttribute('data-theme', savedTheme);
    } else {
      document.documentElement.removeAttribute('data-theme');
    }

    const handleThemeChange = (e: any) => {
      const newTheme = e.detail;
      if (newTheme) {
        document.documentElement.setAttribute('data-theme', newTheme);
        setSettings((prev) =>
          prev ? { ...prev, THEME: newTheme } : ({ THEME: newTheme } as any)
        );
      }
    };

    window.addEventListener('rt_theme_change', handleThemeChange);
    return () => window.removeEventListener('rt_theme_change', handleThemeChange);
  }, [settings?.THEME]);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-slate-50 flex flex-col items-center justify-center gap-3 text-slate-500">
        <Loader2 className="animate-spin text-brand-primary" size={28} />
        <p className="text-xs font-bold uppercase tracking-widest">
          Memverifikasi sesi...
        </p>
      </div>
    );
  }

  if (sessionError) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border border-rose-200 shadow-lg p-6 text-center space-y-4">
          <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto font-black text-lg">
            !
          </div>
          <div className="space-y-1.5">
            <h2 className="text-base font-bold text-slate-800">Koneksi ke Server Terputus</h2>
            <p className="text-xs text-slate-600 leading-relaxed">{sessionError}</p>
          </div>
          <button
            type="button"
            onClick={checkSession}
            className="px-5 py-2.5 bg-brand-primary hover:bg-brand-hover text-white rounded-xl text-xs font-bold uppercase tracking-wider cursor-pointer transition-colors"
          >
            Coba Lagi
          </button>
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <Login
        onLogin={handleLogin}
        initialNeedsAdminSetup={needsAdminSetup}
        sessionNotice={sessionNotice}
      />
    );
  }

  return (
    <BrowserRouter>
      <Layout user={user} onLogout={handleLogout} settings={settings}>
        <Routes>
          <Route path="/" element={<Dashboard user={user} />} />
          <Route
            path="/warga"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'sekretaris', 'bendahara']}>
                <WargaPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/keuangan"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'bendahara', 'sekretaris', 'warga']}>
                <KeuanganPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengaduan"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'sekretaris', 'bendahara', 'warga']}>
                <PengaduanPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/surat"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'sekretaris', 'bendahara', 'warga']}>
                <SuratPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/whatsapp"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'sekretaris']}>
                <WhatsAppPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/gemini"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'bendahara', 'sekretaris', 'warga']}>
                <GeminiChatPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route
            path="/pengaturan"
            element={
              <ProtectedRoute user={user} allowedRoles={['admin', 'ketua', 'sekretaris']}>
                <SettingPage user={user} />
              </ProtectedRoute>
            }
          />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </Layout>
    </BrowserRouter>
  );
}

function Layout({
  children,
  user,
  onLogout,
  settings,
}: {
  children: React.ReactNode;
  user: User;
  onLogout: () => void;
  settings: Setting | null;
}) {
  const [isSidebarOpen, setIsSidebarOpen] = useState(true);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const location = useLocation();

  const menuItems = [
    { name: 'Dashboard', icon: LayoutDashboard, path: '/', roles: ['admin', 'ketua', 'bendahara', 'sekretaris', 'warga'] },
    { name: 'Data Warga', icon: Users, path: '/warga', roles: ['admin', 'ketua', 'sekretaris', 'bendahara'] },
    { name: 'Keuangan', icon: Wallet, path: '/keuangan', roles: ['admin', 'ketua', 'bendahara', 'sekretaris', 'warga'] },
    { name: 'Pengaduan', icon: MessageSquare, path: '/pengaduan', roles: ['admin', 'ketua', 'sekretaris', 'bendahara', 'warga'] },
    { name: 'Persuratan', icon: FileText, path: '/surat', roles: ['admin', 'ketua', 'sekretaris', 'bendahara', 'warga'] },
    { name: 'WA Bot', icon: MessageSquare, path: '/whatsapp', roles: ['admin', 'ketua', 'sekretaris'] },
    { name: 'Gemini AI', icon: Sparkles, path: '/gemini', roles: ['admin', 'ketua', 'bendahara', 'sekretaris', 'warga'] },
    { name: 'Pengaturan', icon: SettingsIcon, path: '/pengaturan', roles: ['admin', 'ketua', 'sekretaris'] },
  ];

  const filteredMenu = menuItems.filter((item) => item.roles.includes(user.ROLE));

  useEffect(() => {
    setMobileMenuOpen(false);
  }, [location.pathname]);

  return (
    <div className="min-h-screen bg-slate-50 flex">
      {mobileMenuOpen && (
        <div
          className="fixed inset-0 bg-slate-900/50 z-40 lg:hidden"
          onClick={() => setMobileMenuOpen(false)}
        />
      )}

      <aside
        className={cn(
          'fixed inset-y-0 left-0 z-50 w-60 bg-brand-sidebar text-white transition-all duration-300 transform lg:relative lg:translate-x-0 shrink-0',
          mobileMenuOpen ? 'translate-x-0' : '-translate-x-full',
          !isSidebarOpen && 'lg:w-20'
        )}
      >
        <div className="h-full flex flex-col">
          <div className="p-6 flex items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 bg-brand-primary rounded flex items-center justify-center shadow-lg shadow-brand-sidebar/50 shrink-0">
                <span className="font-bold text-white tracking-tighter">RT</span>
              </div>
              {isSidebarOpen && (
                <motion.span
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  className="text-xs font-black tracking-widest text-white uppercase italic leading-tight"
                >
                  Sistem Administrasi RT
                </motion.span>
              )}
            </div>
            <button
              type="button"
              onClick={() => setMobileMenuOpen(false)}
              className="lg:hidden p-1 text-brand-sidebar-text hover:text-white"
            >
              <X size={18} />
            </button>
          </div>

          <nav className="flex-1 px-4 space-y-1 mt-4">
            {filteredMenu.map((item) => (
              <Link
                key={item.path}
                to={item.path}
                className={cn(
                  'flex items-center gap-3 px-3 py-2 rounded-lg transition-all duration-200 group text-sm font-medium',
                  location.pathname === item.path
                    ? 'bg-brand-hover text-white'
                    : 'text-brand-sidebar-text hover:text-white hover:bg-brand-sidebar-hover'
                )}
              >
                <item.icon
                  size={20}
                  className={cn(
                    location.pathname === item.path ? 'text-white' : 'text-brand-sidebar-text/80'
                  )}
                />
                {isSidebarOpen && <span>{item.name}</span>}
              </Link>
            ))}
          </nav>

          <div className="p-4 border-t border-brand-sidebar-hover">
            <div className="flex items-center gap-3 px-2 py-2">
              <div className="w-8 h-8 rounded-full bg-brand-hover flex items-center justify-center text-white font-bold text-xs ring-2 ring-brand-sidebar-hover shrink-0">
                {user.NAMA.charAt(0)}
              </div>
              {isSidebarOpen && (
                <div className="overflow-hidden">
                  <p className="text-xs font-semibold text-white truncate">{user.NAMA}</p>
                  <p className="text-[10px] text-brand-sidebar-text uppercase font-black">
                    {user.ROLE}
                  </p>
                </div>
              )}
            </div>
            <button
              onClick={onLogout}
              className="mt-2 flex items-center gap-3 p-2 w-full text-brand-sidebar-text hover:text-red-400 transition-colors text-xs font-bold uppercase tracking-wider cursor-pointer"
            >
              <LogOut size={16} />
              {isSidebarOpen && <span>Logout</span>}
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 flex flex-col h-screen overflow-hidden min-w-0">
        <header className="h-16 bg-white border-b border-slate-200 flex items-center justify-between px-4 sm:px-8 shrink-0 shadow-sm z-10">
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50"
            >
              <Menu size={18} />
            </button>
            <button
              type="button"
              onClick={() => setIsSidebarOpen((v) => !v)}
              className="hidden lg:inline-flex p-2 rounded-lg border border-slate-200 text-slate-600 hover:bg-slate-50 cursor-pointer"
              title="Ubah ukuran sidebar"
            >
              <Menu size={16} />
            </button>
            <div>
              <h1 className="text-base sm:text-lg font-bold text-slate-800">
                {menuItems.find((i) => i.path === location.pathname)?.name || 'Dashboard Utama'}
              </h1>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest -mt-1">
                Sistem Administrasi RT
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3 sm:gap-4">
            <div className="flex items-center gap-2 px-3 py-1.5 rounded-lg border bg-slate-50 text-xs">
              <span
                className={cn(
                  'w-2 h-2 rounded-full',
                  user.ROLE === 'admin' && 'bg-purple-600',
                  user.ROLE === 'ketua' && 'bg-blue-600',
                  user.ROLE === 'bendahara' && 'bg-emerald-600',
                  user.ROLE === 'sekretaris' && 'bg-amber-600',
                  user.ROLE === 'warga' && 'bg-teal-600'
                )}
              />
              <div className="text-left">
                <p className="font-bold text-slate-800 text-xs leading-none max-w-[120px] truncate">
                  {user.NAMA}
                </p>
                <span
                  className={cn(
                    'text-[9px] font-black uppercase tracking-wider',
                    user.ROLE === 'admin' && 'text-purple-700',
                    user.ROLE === 'ketua' && 'text-blue-700',
                    user.ROLE === 'bendahara' && 'text-emerald-700',
                    user.ROLE === 'sekretaris' && 'text-amber-700',
                    user.ROLE === 'warga' && 'text-teal-700'
                  )}
                >
                  Role: {user.ROLE}
                </span>
              </div>
            </div>

            <Link
              to="/gemini"
              className={cn(
                'hidden sm:flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs border',
                location.pathname === '/gemini'
                  ? 'bg-gradient-to-r from-purple-600 to-indigo-600 text-white border-transparent'
                  : 'bg-purple-50 text-purple-700 hover:bg-purple-100 border-purple-200'
              )}
              title="Buka Gemini AI Assistant"
            >
              <Sparkles
                size={14}
                className={location.pathname === '/gemini' ? 'text-amber-300' : 'text-purple-600'}
              />
              <span>Gemini AI</span>
            </Link>

            <div className="text-right hidden md:block">
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                {new Intl.DateTimeFormat('id-ID', {
                  weekday: 'long',
                  day: 'numeric',
                  month: 'short',
                }).format(new Date())}
              </p>
              <p className="text-xs font-bold text-brand-primary">
                RT {settings?.RT || '004'} / RW {settings?.RW || '003'}
              </p>
            </div>
            <div className="h-8 w-px bg-slate-200 hidden sm:block"></div>
            <button
              onClick={onLogout}
              title="Keluar / Ganti Akun"
              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-red-50 hover:text-red-600 text-slate-600 text-xs font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
            >
              <LogOut size={14} />
              <span className="hidden sm:inline">Logout</span>
            </button>
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 sm:p-8 bg-slate-50 font-sans">
          <AnimatePresence mode="wait">
            <motion.div
              key={location.pathname}
              initial={{ opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -10 }}
              transition={{ duration: 0.2 }}
            >
              {children}
            </motion.div>
          </AnimatePresence>
        </div>
      </main>
    </div>
  );
}
