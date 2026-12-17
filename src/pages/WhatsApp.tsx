import React, { useState, useEffect, useMemo, useRef, Component, ReactNode, ErrorInfo } from 'react';
import { 
  MessageSquare, 
  Bell, 
  Send, 
  CheckCircle2, 
  AlertCircle, 
  Zap, 
  Info, 
  Terminal, 
  Smartphone,
  BookOpen,
  Settings,
  ExternalLink,
  XCircle,
  Loader2,
  Clock,
  RotateCw,
  AlertTriangle,
  Wifi,
  WifiOff,
  Radio,
  QrCode,
  Laptop,
  Users,
  Check,
  Search,
  Phone,
  Tag,
  Copy,
  X
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Link, useSearchParams, useLocation } from 'react-router-dom';
import { cn } from '../lib/utils';
import { User, WhatsAppQueueStats, Warga, Setting } from '../types';
import { api } from '../services/api';
import { isMobileOrTablet, openWhatsAppWeb, formatIndonesianPhone, isValidIndonesianPhone } from '../utils/phoneHelper';
import { validateFonnteToken, sanitizeFonnteToken } from '../utils/fonnteValidator';
import { getTimeBasedGreeting } from '../utils/whatsappGreeting';
import PanduanSetupWhatsApp from '../components/PanduanSetupWhatsApp';
import WhatsAppBroadcast from '../components/WhatsAppBroadcast';
import WhatsAppQueue from '../components/WhatsAppQueue';

interface ErrorBoundaryProps {
  children: ReactNode;
  fallbackTab?: () => void;
}

const BOT_COMMANDS = [
  {
    command: 'CEK IURAN',
    desc: 'Melihat status tagihan iuran bulanan warga',
    response: 'Tagihan iuran RT.01 bulan Mei 2024: Rp 50.000 [LUNAS]...',
    category: 'Keuangan'
  },
  {
    command: 'STATUS SURAT',
    desc: 'Mengecek status pengajuan surat keterangan / pengantar',
    response: 'Surat S-001/05/2024: [DISETUJUI], silakan ambil di Sekretariat RT...',
    category: 'Persuratan'
  },
  {
    command: 'AJUKAN SURAT',
    desc: 'Mendapatkan link formulir pengajuan surat online warga',
    response: 'Silakan ajukan surat keterangan melalui portal: rt.id/surat/...',
    category: 'Persuratan'
  },
  {
    command: 'PENGADUAN',
    desc: 'Mendapatkan link formulir pengaduan & aspirasi lingkungan',
    response: 'Sampaikan aspirasi dan laporan kendala Anda di: rt.id/pengaduan/...',
    category: 'Layanan'
  },
  {
    command: 'INFO RT',
    desc: 'Informasi agenda, jadwal kegiatan, dan berita RT terbaru',
    response: 'Kegiatan terdekat: Kerjabakti Minggu pukul 07.00 WIB di Balai RT...',
    category: 'Informasi'
  },
  {
    command: 'KONTAK PENGURUS',
    desc: 'Daftar nomor kontak Ketua RT, Sekretaris, dan Bendahara',
    response: 'Kontak Pengurus RT: Ketua RT (0812-xxxx), Bendahara (0813-xxxx)...',
    category: 'Informasi'
  },
  {
    command: 'JADWAL RONDA',
    desc: 'Mengetahui jadwal giliran jaga pos kamling malam ini',
    response: 'Jadwal ronda malam ini: Regu B (Bpk. Joko, Bpk. Hendra, Bpk. Arif)...',
    category: 'Keamanan'
  },
  {
    command: 'BANTUAN',
    desc: 'Menampilkan menu bantuan dan seluruh daftar perintah bot',
    response: 'Ketik perintah berikut: CEK IURAN, STATUS SURAT, INFO RT...',
    category: 'Bantuan'
  }
];

interface ErrorBoundaryState {
  hasError: boolean;
  error: Error | null;
}

class WhatsAppErrorBoundary extends Component<ErrorBoundaryProps, ErrorBoundaryState> {
  constructor(props: ErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, error: null };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return { hasError: true, error };
  }

  componentDidCatch(error: Error, errorInfo: React.ErrorInfo) {
    console.error('[WhatsApp Page Error Caught]:', error, errorInfo);
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null });
    if (this.props.fallbackTab) {
      this.props.fallbackTab();
    }
  };

  render() {
    if (this.state.hasError) {
      return (
        <div className="p-8 bg-rose-50 border border-rose-200 rounded-2xl text-center space-y-4 my-6">
          <div className="w-12 h-12 bg-rose-100 text-rose-600 rounded-full flex items-center justify-center mx-auto">
            <AlertCircle size={28} />
          </div>
          <div>
            <h3 className="font-bold text-slate-800 text-base">Komponen WhatsApp Mengalami Kendala</h3>
            <p className="text-xs text-slate-600 max-w-md mx-auto mt-1">
              {this.state.error?.message || 'Sistem memulihkan antarmuka agar halaman tetap dapat diakses dengan stabil.'}
            </p>
          </div>
          <div className="flex items-center justify-center gap-3 pt-2">
            <button
              onClick={this.handleReset}
              className="px-4 py-2 bg-brand-primary text-white rounded-lg text-xs font-bold hover:bg-brand-hover shadow-xs"
            >
              Muat Ulang Komponen
            </button>
            <button
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-white border border-slate-200 text-slate-700 rounded-lg text-xs font-bold hover:bg-slate-50"
            >
              Refresh Halaman
            </button>
          </div>
        </div>
      );
    }
    return this.props.children;
  }
}

export default function WhatsAppPage({ user }: { user: User }) {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const [incomingDraft, setIncomingDraft] = useState<string | undefined>(undefined);
  const initialTab = (searchParams.get('tab') as any) || 'broadcast';
  const [activeTab, setActiveTab] = useState<'broadcast' | 'queue' | 'commands' | 'templates' | 'panduan'>(
    ['broadcast', 'queue', 'commands', 'templates', 'panduan'].includes(initialTab) ? initialTab : 'broadcast'
  );

  // Sync draftMessage passed via router navigation (e.g. from Gemini Chat)
  useEffect(() => {
    const state = location.state as { draftMessage?: string } | null;
    if (state?.draftMessage) {
      setIncomingDraft(state.draftMessage);
      setActiveTab('broadcast');
    }
  }, [location.state]);

  // Sync activeTab if searchParams change externally (e.g. browser back/forward or Dashboard link)
  useEffect(() => {
    const tabParam = searchParams.get('tab') as any;
    if (tabParam && ['broadcast', 'queue', 'commands', 'templates', 'panduan'].includes(tabParam)) {
      if (tabParam !== activeTab) {
        setActiveTab(tabParam);
      }
    }
  }, [searchParams, activeTab]);

  const [queueStats, setQueueStats] = useState<WhatsAppQueueStats>({
    total: 0,
    pending: 0,
    sending: 0,
    sent: 0,
    retrying: 0,
    failed: 0,
    alertsCount: 0
  });

  const [isTestModalOpen, setIsTestModalOpen] = useState(false);
  const [testTokenInput, setTestTokenInput] = useState('');
  const [testLoading, setTestLoading] = useState(false);
  const [quickTestResult, setQuickTestResult] = useState<{ status: 'success' | 'error'; message: string } | null>(null);

  // Real-time Fonnte Token Regex Validation
  const tokenValidation = useMemo(() => {
    return validateFonnteToken(testTokenInput);
  }, [testTokenInput]);

  const handlePasteTestToken = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText) {
      const sanitized = sanitizeFonnteToken(pastedText);
      if (sanitized !== pastedText) {
        e.preventDefault();
        setTestTokenInput(sanitized);
        if (quickTestResult) setQuickTestResult(null);
      }
    }
  };

  // Pre-fill active token when opening test modal if input is empty
  useEffect(() => {
    if (isTestModalOpen && !testTokenInput) {
      api.fetch('getSettings')
        .then(res => {
          if (Array.isArray(res) && res[0]?.TOKEN_FONNTE) {
            setTestTokenInput(res[0].TOKEN_FONNTE);
          }
        })
        .catch(() => {});
    }
  }, [isTestModalOpen, testTokenInput]);

  // Bot commands search state
  const [commandSearchQuery, setCommandSearchQuery] = useState('');
  const filteredBotCommands = useMemo(() => {
    const query = commandSearchQuery.trim().toLowerCase();
    if (!query) return BOT_COMMANDS;
    return BOT_COMMANDS.filter(cmd =>
      cmd.command.toLowerCase().includes(query) ||
      cmd.desc.toLowerCase().includes(query) ||
      cmd.response.toLowerCase().includes(query) ||
      cmd.category?.toLowerCase().includes(query)
    );
  }, [commandSearchQuery]);

  // STATE KIRIM VIA WA WEB / APP (DIRECT FALLBACK)
  const [isDirectSendModalOpen, setIsDirectSendModalOpen] = useState(false);
  const [directWargaList, setDirectWargaList] = useState<Warga[]>([]);
  const [directLoadingWarga, setDirectLoadingWarga] = useState(false);
  const [directRecipientMode, setDirectRecipientMode] = useState<'warga' | 'manual'>('warga');
  const [directSelectedWargaId, setDirectSelectedWargaId] = useState('');
  const [directPhone, setDirectPhone] = useState('');
  const [directRecipientName, setDirectRecipientName] = useState('');
  const [directError, setDirectError] = useState<string | null>(null);
  const [directMessage, setDirectMessage] = useState(
    `*PEMBERITAHUAN DARI PENGURUS RT*\n\n` +
    `Kepada Yth. Bapak/Ibu {nama},\n\n` +
    `Semoga senantiasa dalam keadaan sehat walafiat. Berikut adalah informasi penting dari pengurus RT:\n\n` +
    `[Tuliskan pesan atau pengumuman di sini]\n\n` +
    `_Salam hangat,_\n*Pengurus RT*`
  );

  const [rtSettings, setRtSettings] = useState<Partial<Setting>>({});

  useEffect(() => {
    api.fetch('getSettings')
      .then((res) => {
        if (Array.isArray(res) && res[0]) setRtSettings(res[0]);
      })
      .catch(() => {});

    const handleSettingsUpdated = (e: any) => {
      if (e?.detail && typeof e.detail === 'object') {
        setRtSettings((prev) => ({ ...prev, ...e.detail }));
      }
    };
    window.addEventListener('rt_settings_updated', handleSettingsUpdated);
    return () => window.removeEventListener('rt_settings_updated', handleSettingsUpdated);
  }, []);

  useEffect(() => {
    if (isDirectSendModalOpen && directWargaList.length === 0) {
      setDirectLoadingWarga(true);
      api.fetch('getWarga')
        .then(res => {
          if (Array.isArray(res)) setDirectWargaList(res);
        })
        .catch(err => console.warn('Gagal memuat daftar warga untuk WA Web:', err))
        .finally(() => setDirectLoadingWarga(false));
    }
  }, [isDirectSendModalOpen, directWargaList.length]);

  const handleSelectDirectWarga = (wargaId: string) => {
    setDirectSelectedWargaId(wargaId);
    setDirectError(null);
    const selected = directWargaList.find(w => (w.ID_WARGA || w.NIK) === wargaId);
    if (selected) {
      const rawPhone = selected.HP_WHATSAPP || (selected as any).HP || '';
      setDirectPhone(rawPhone);
      setDirectRecipientName(selected.NAMA_LENGKAP || '');
    }
  };

  const handleSendDirectWA = () => {
    if (!directPhone.trim()) {
      setDirectError('Harap pilih warga atau masukkan nomor WhatsApp tujuan.');
      return;
    }
    if (!directMessage.trim()) {
      setDirectError('Harap masukkan pesan yang ingin dikirim.');
      return;
    }
    setDirectError(null);
    const now = new Date();
    const defaultBulan = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(now);
    const defaultTanggal = new Intl.DateTimeFormat('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }).format(now);
    const tarifEntries = Object.values(rtSettings.TARIF_IURAN || {}).filter((n) => Number(n) > 0);
    const totalTarif = tarifEntries.reduce((a, b) => a + Number(b), 0);
    const defaultNominal = totalTarif > 0 ? `Rp ${totalTarif.toLocaleString('id-ID')}` : 'Rp 40.000';
    const rekeningDisplay =
      String(rtSettings.REKENING_RT || '').trim() ||
      `Hubungi Bendahara RT (${rtSettings.BENDAHARA || 'Bendahara RT'})`;
    const recipientName = directRecipientName || 'Bapak/Ibu';

    const sapaanWaktu =
      rtSettings.WA_AUTO_GREETING_ENABLED === false
        ? 'Halo'
        : getTimeBasedGreeting(rtSettings);

    const finalMsg = directMessage
      .replace(/\{sapaan_waktu\}/gi, sapaanWaktu)
      .replace(/\{sapaan\}/gi, sapaanWaktu)
      .replace(/\{nama_warga\}/gi, recipientName)
      .replace(/\{nama\}/gi, recipientName)
      .replace(/\{bulan\}/gi, defaultBulan)
      .replace(/\{nominal\}/gi, defaultNominal)
      .replace(/\{tanggal\}/gi, defaultTanggal)
      .replace(/\{rt\}/gi, rtSettings.RT || '004')
      .replace(/\{rw\}/gi, rtSettings.RW || '003')
      .replace(/\{rekening_rt\}/gi, rekeningDisplay)
      .replace(/\{rekening\}/gi, rekeningDisplay)
      .replace(/\{kegiatan\}/gi, 'Kegiatan Warga RT')
      .replace(/\{lokasi\}/gi, 'Balai / Lingkungan RT');

    openWhatsAppWeb(directPhone, finalMsg);
  };

  // Variable Picker & Template Editor State
  const [templateMessageBox, setTemplateMessageBox] = useState(
    `*PENGINGAT IURAN KAS RT {rt} / RW {rw}*\n\n` +
    `Kepada Yth. Bapak/Ibu *{nama}*,\n\n` +
    `Kami menginformasikan bahwa pembayaran iuran kas dan kebersihan RT untuk periode *{bulan}* sebesar *{nominal}* belum tercatat di sistem kami.\n` +
    `Mohon kesediaan Bapak/Ibu untuk melakukan pembayaran sebelum *{tanggal}*.\n\n` +
    `Pembayaran dapat ditransfer atau diserahkan langsung kepada Bendahara RT. Terima kasih atas partisipasi dan kerja samanya.`
  );
  const [templateCopied, setTemplateCopied] = useState(false);
  const templateTextareaRef = useRef<HTMLTextAreaElement>(null);

  const handleInsertTemplateTag = (tag: string) => {
    const textarea = templateTextareaRef.current;
    if (textarea) {
      const start = textarea.selectionStart ?? templateMessageBox.length;
      const end = textarea.selectionEnd ?? templateMessageBox.length;
      const before = templateMessageBox.substring(0, start);
      const after = templateMessageBox.substring(end);
      const padLeft = (before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n')) ? ' ' : '';
      const padRight = (after.length > 0 && !after.startsWith(' ') && !after.startsWith('\n')) ? ' ' : '';
      const newText = before + padLeft + tag + padRight + after;
      setTemplateMessageBox(newText);
      const newCursorPos = start + padLeft.length + tag.length + padRight.length;
      setTimeout(() => {
        if (templateTextareaRef.current) {
          templateTextareaRef.current.focus();
          templateTextareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
        }
      }, 30);
    } else {
      setTemplateMessageBox(prev => prev + ` ${tag} `);
    }
  };

  // REALTIME FONNTE DEVICE STATUS STATE
  const [deviceStatus, setDeviceStatus] = useState<{
    loading: boolean;
    refreshing?: boolean;
    online: boolean;
    hasToken: boolean;
    status: 'online' | 'offline' | 'unconfigured' | 'error' | 'loading';
    device?: string;
    name?: string;
    expired?: string | null;
    quota?: string | number | null;
    package?: string | null;
    message?: string;
    lastChecked?: Date;
  }>({
    loading: true,
    refreshing: false,
    online: false,
    hasToken: true,
    status: 'loading',
    message: 'Memeriksa status perangkat WhatsApp Fonnte...'
  });

  const fetchDeviceStatus = async (manual = false) => {
    setDeviceStatus(prev => ({
      ...prev,
      loading: prev.status === 'loading',
      refreshing: manual || prev.status !== 'loading',
    }));
    try {
      let token = '';
      try {
        const settingsRes = await api.fetch('getSettings');
        if (settingsRes && settingsRes.length > 0 && settingsRes[0].TOKEN_FONNTE) {
          token = settingsRes[0].TOKEN_FONNTE;
        }
      } catch (e) {
        // silent
      }

      const res = await api.getFonnteDeviceStatus(token || undefined);
      if (res && res.success) {
        setDeviceStatus({
          loading: false,
          refreshing: false,
          online: !!res.online,
          hasToken: res.hasToken !== false,
          status: res.online ? 'online' : (res.hasToken === false ? 'unconfigured' : 'offline'),
          device: res.device,
          name: res.name || 'Perangkat WhatsApp RT',
          expired: res.expired,
          quota: res.quota,
          package: res.package,
          message: res.message,
          lastChecked: new Date()
        });
      } else {
        setDeviceStatus({
          loading: false,
          refreshing: false,
          online: false,
          hasToken: res?.hasToken !== false,
          status: res?.hasToken === false ? 'unconfigured' : 'offline',
          message: res?.message || 'Perangkat terputus atau token tidak valid.',
          lastChecked: new Date()
        });
      }
    } catch (err: any) {
      setDeviceStatus({
        loading: false,
        refreshing: false,
        online: false,
        hasToken: true,
        status: 'error',
        message: err.message || 'Gagal menghubungi server Fonnte.',
        lastChecked: new Date()
      });
    }
  };

  useEffect(() => {
    fetchDeviceStatus();
    const interval = setInterval(() => {
      if (!document.hidden) {
        fetchDeviceStatus();
      }
    }, 25000);
    const handleVisibility = () => {
      if (!document.hidden) {
        fetchDeviceStatus();
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, []);

  // Sync tab with URL search parameter
  const handleTabChange = (tab: 'broadcast' | 'queue' | 'commands' | 'templates' | 'panduan') => {
    setActiveTab(tab);
    setSearchParams({ tab });
  };

  // Poll queue stats for notification badges (skip while Queue tab is active since WhatsAppQueue reports live stats)
  useEffect(() => {
    if (activeTab === 'queue') return;
    async function loadStats() {
      if (document.hidden) return;
      try {
        const res = await api.getWhatsAppQueue();
        if (res.success && res.stats) {
          setQueueStats(res.stats);
        }
      } catch {
        // silent
      }
    }
    loadStats();
    const timer = setInterval(loadStats, 5000);
    const handleVisibility = () => {
      if (!document.hidden) loadStats();
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [activeTab]);

  const handleQuickTest = async () => {
    const trimmedInput = testTokenInput.trim();
    const isMaskedSaved = trimmedInput.startsWith('••••');
    if (!isMaskedSaved) {
      const validation = validateFonnteToken(trimmedInput);
      if (!validation.isValid) {
        setQuickTestResult({
          status: 'error',
          message: validation.message
        });
        return;
      }
    }
    setTestLoading(true);
    setQuickTestResult(null);
    try {
      const res = isMaskedSaved
        ? await api.testFonnte('', true)
        : await api.testFonnte(validateFonnteToken(trimmedInput).sanitized || trimmedInput);
      if (res.success) {
        setQuickTestResult({ status: 'success', message: res.message || 'Koneksi Fonnte aktif dan terhubung!' });
        fetchDeviceStatus(true);
      } else {
        setQuickTestResult({ status: 'error', message: res.message || 'Koneksi gagal. Periksa kembali token Anda.' });
      }
    } catch (err: any) {
      setQuickTestResult({ status: 'error', message: err.message || 'Gagal menguji token.' });
    } finally {
      setTestLoading(false);
    }
  };

  return (
    <div className="space-y-8 pb-12">
      {/* HEADER */}
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2 italic uppercase">
            <MessageSquare size={24} className="text-brand-primary" />
            Integrasi WhatsApp Bot & Broadcast Fonnte
          </h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mt-1">
            Broadcast Warga, Antrean Auto-Retry, & Layanan Mandiri Bot WhatsApp
          </p>
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          {/* Header Status Pill */}
          <motion.div
            layout
            transition={{ layout: { duration: 0.35, ease: [0.22, 1, 0.36, 1] } }}
            className={cn(
              "flex items-center gap-2 px-3 py-1.5 rounded-full border transition-colors duration-500 ease-out shadow-2xs overflow-hidden",
              deviceStatus.loading
                ? "bg-slate-50 text-slate-600 border-slate-200"
                : deviceStatus.status === 'online'
                ? "bg-emerald-50 text-emerald-700 border-emerald-300"
                : deviceStatus.status === 'unconfigured'
                ? "bg-amber-50 text-amber-700 border-amber-300"
                : "bg-rose-50 text-rose-700 border-rose-300"
            )}
          >
            <motion.div
              animate={{
                scale: deviceStatus.status === 'online' ? [1, 1.25, 1] : 1,
              }}
              transition={{
                duration: 2,
                repeat: deviceStatus.status === 'online' ? Infinity : 0,
                ease: 'easeInOut',
              }}
              className={cn(
                "w-2 h-2 rounded-full transition-colors duration-500",
                deviceStatus.loading
                  ? "bg-slate-400"
                  : deviceStatus.status === 'online'
                  ? "bg-emerald-500"
                  : deviceStatus.status === 'unconfigured'
                  ? "bg-amber-500"
                  : "bg-rose-500"
              )}
            />
            <AnimatePresence mode="wait" initial={false}>
              <motion.span
                key={deviceStatus.loading ? 'loading' : deviceStatus.status}
                initial={{ opacity: 0, y: 4 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -4 }}
                transition={{ duration: 0.24, ease: [0.22, 1, 0.36, 1] }}
                className="text-[10px] font-black uppercase tracking-widest inline-block"
              >
                {deviceStatus.loading
                  ? 'Fonnte: Memeriksa...'
                  : deviceStatus.status === 'online'
                  ? 'Fonnte: Online'
                  : deviceStatus.status === 'unconfigured'
                  ? 'Fonnte: Belum Diatur'
                  : 'Fonnte: Offline'}
              </motion.span>
            </AnimatePresence>
          </motion.div>

          <button
            onClick={() => setIsDirectSendModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
            title={isMobileOrTablet() ? "Buka di Aplikasi WhatsApp" : "Buka di WhatsApp Web"}
          >
            <MessageSquare size={14} />
            <span>{isMobileOrTablet() ? 'Kirim via WA App' : 'Kirim via WA Web'}</span>
          </button>

          <a
            href="https://md.fonnte.com"
            target="_blank"
            rel="noopener noreferrer"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:text-emerald-700 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer"
            title="Buka portal login Fonnte di tab baru untuk scan QR WhatsApp"
          >
            <ExternalLink size={14} />
            <span>Login to Fonnte</span>
          </a>

          <button
            onClick={() => setIsTestModalOpen(true)}
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:text-brand-primary rounded-lg text-xs font-bold transition-colors shadow-2xs cursor-pointer"
          >
            <Zap size={14} className="text-amber-500" />
            <span>Tes Koneksi</span>
          </button>
          <Link
            to="/pengaturan"
            className="flex items-center gap-1.5 px-3 py-1.5 bg-white border border-slate-200 text-slate-700 hover:text-brand-primary rounded-lg text-xs font-bold transition-colors shadow-2xs"
          >
            <Settings size={14} />
            <span>Pengaturan Token</span>
          </Link>
        </div>
      </div>

      {/* VISUAL INDIKATOR STATUS TERKINI API FONNTE (ONLINE / OFFLINE) */}
      <motion.div
        layout
        transition={{ layout: { duration: 0.42, ease: [0.22, 1, 0.36, 1] } }}
        className={cn(
          "rounded-2xl border-2 p-5 transition-[background-color,border-color,box-shadow] duration-500 ease-out shadow-sm relative overflow-hidden",
          deviceStatus.loading
            ? "bg-slate-50 border-slate-200"
            : deviceStatus.status === 'online'
            ? "bg-gradient-to-r from-emerald-50 via-teal-50/40 to-white border-emerald-500/80 shadow-emerald-500/10"
            : deviceStatus.status === 'unconfigured'
            ? "bg-gradient-to-r from-amber-50 via-yellow-50/40 to-white border-amber-500/80 shadow-amber-500/10"
            : "bg-gradient-to-r from-rose-50 via-red-50/40 to-white border-rose-500/80 shadow-rose-500/10"
        )}
      >
        <AnimatePresence mode="wait" initial={false}>
          {deviceStatus.loading ? (
            <motion.div
              key="fonnte-status-loading"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: -8 }}
              transition={{ duration: 0.3, ease: [0.22, 1, 0.36, 1] }}
              className="flex items-center justify-between gap-4 py-1"
            >
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-slate-200/80 flex items-center justify-center text-slate-500 animate-spin">
                  <Loader2 size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded bg-slate-200 text-slate-700 text-[10px] font-black uppercase tracking-wider">
                      Memeriksa Koneksi
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-800 mt-1">
                    Menghubungi server Fonnte untuk mengambil status perangkat terkini...
                  </h4>
                </div>
              </div>
              <div className="hidden sm:block text-xs font-medium text-slate-400">
                Sinkronisasi status...
              </div>
            </motion.div>
          ) : deviceStatus.status === 'online' ? (
            <motion.div
              key="fonnte-status-online"
              initial={{ opacity: 0, y: 10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start sm:items-center gap-3.5">
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  className="relative shrink-0"
                >
                  <motion.span
                    animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.1, 0.35] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute -inset-1 rounded-2xl bg-emerald-400"
                  />
                  <div className="relative w-12 h-12 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-md transition-colors duration-500">
                    <Wifi size={24} className="stroke-[2.5]" />
                  </div>
                </motion.div>

                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-600 text-white text-[11px] font-black tracking-widest uppercase shadow-xs">
                      <motion.span
                        animate={{ scale: [1, 1.35, 1], opacity: [1, 0.5, 1] }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                        className="w-2 h-2 rounded-full bg-white"
                      />
                      STATUS: ONLINE
                    </span>
                    <span className="text-xs font-bold text-emerald-800 bg-emerald-100/70 px-2.5 py-0.5 rounded-full">
                      Terhubung & Siap Mengirim
                    </span>
                    {deviceStatus.lastChecked && (
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <Clock size={11} />
                        Dicek {deviceStatus.lastChecked.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} WIB
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-bold text-slate-900 flex items-center gap-2">
                    <span>{deviceStatus.name || 'Perangkat WhatsApp RT'}</span>
                    {deviceStatus.device && (
                      <span className="text-xs font-bold text-slate-600 bg-white/80 border border-emerald-200 px-2 py-0.5 rounded-md font-mono">
                        {deviceStatus.device}
                      </span>
                    )}
                  </h4>

                  <p className="text-xs text-slate-600 leading-relaxed font-medium">
                    {deviceStatus.message || 'Gateway Fonnte aktif. Notifikasi pesan warga, pengumuman, dan bot mandiri berjalan normal.'}
                  </p>

                  {/* Additional Device Metadata */}
                  {(deviceStatus.quota || deviceStatus.package || deviceStatus.expired) && (
                    <div className="flex items-center gap-2 pt-1 flex-wrap text-[11px]">
                      {deviceStatus.package && (
                        <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-bold text-slate-700">
                          Paket: {deviceStatus.package}
                        </span>
                      )}
                      {deviceStatus.quota && (
                        <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-bold text-emerald-700">
                          Sisa Kuota: {deviceStatus.quota}
                        </span>
                      )}
                      {deviceStatus.expired && (
                        <span className="bg-white border border-slate-200 px-2 py-0.5 rounded font-bold text-slate-600">
                          Masa Aktif: {deviceStatus.expired}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-emerald-100">
                <button
                  onClick={() => fetchDeviceStatus(true)}
                  disabled={Boolean(deviceStatus.refreshing)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-60"
                  title="Perbarui status dari server Fonnte sekarang"
                >
                  <RotateCw size={13} className={cn(deviceStatus.refreshing && "animate-spin")} />
                  <span>{deviceStatus.refreshing ? 'Memeriksa...' : 'Cek Ulang'}</span>
                </button>

                <button
                  onClick={() => setIsTestModalOpen(true)}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                >
                  <Zap size={14} />
                  <span>Tes Kirim Pesan</span>
                </button>
              </div>
            </motion.div>
          ) : deviceStatus.status === 'unconfigured' ? (
            <motion.div
              key="fonnte-status-unconfigured"
              initial={{ opacity: 0, y: 10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start sm:items-center gap-3.5">
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  className="w-12 h-12 rounded-xl bg-amber-500 text-white flex items-center justify-center shrink-0 shadow-md"
                >
                  <AlertTriangle size={24} />
                </motion.div>

                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-amber-600 text-white text-[11px] font-black tracking-widest uppercase shadow-xs">
                      <AlertTriangle size={12} />
                      STATUS: BELUM DIKONFIGURASI
                    </span>
                    <span className="text-xs font-bold text-amber-800 bg-amber-100/70 px-2.5 py-0.5 rounded-full">
                      Token Fonnte Kosong
                    </span>
                  </div>

                  <h4 className="text-base font-bold text-slate-900">
                    Token API Fonnte Belum Diisi
                  </h4>

                  <p className="text-xs text-slate-600 leading-relaxed font-medium">
                    Sistem memerlukan Token API dari Fonnte agar WhatsApp Bot dan Broadcast pesan dapat berfungsi. Silakan masukkan token Anda di menu Pengaturan.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-amber-100 flex-wrap">
                <a
                  href="https://md.fonnte.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-amber-300 text-amber-800 hover:bg-amber-50 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                  title="Buka portal login Fonnte di tab baru"
                >
                  <ExternalLink size={13} />
                  <span>Login to Fonnte</span>
                </a>
                <button
                  onClick={() => handleTabChange('panduan')}
                  className="px-3.5 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                >
                  Panduan Setup
                </button>
                <Link
                  to="/pengaturan"
                  className="px-4 py-2 bg-amber-600 hover:bg-amber-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs"
                >
                  Isi Token di Pengaturan
                </Link>
              </div>
            </motion.div>
          ) : (
            /* OFFLINE / DISCONNECTED STATE */
            <motion.div
              key="fonnte-status-offline"
              initial={{ opacity: 0, y: 10, scale: 0.99 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -10, scale: 0.99 }}
              transition={{ duration: 0.34, ease: [0.22, 1, 0.36, 1] }}
              className="flex flex-col lg:flex-row lg:items-center justify-between gap-4"
            >
              <div className="flex items-start sm:items-center gap-3.5">
                <motion.div
                  initial={{ scale: 0.85, opacity: 0 }}
                  animate={{ scale: 1, opacity: 1 }}
                  transition={{ type: 'spring', stiffness: 280, damping: 22 }}
                  className="relative shrink-0"
                >
                  <motion.span
                    animate={{ scale: [1, 1.18, 1], opacity: [0.35, 0.1, 0.35] }}
                    transition={{ duration: 2.4, repeat: Infinity, ease: 'easeInOut' }}
                    className="absolute -inset-1 rounded-2xl bg-rose-400"
                  />
                  <div className="relative w-12 h-12 rounded-xl bg-rose-600 text-white flex items-center justify-center shadow-md transition-colors duration-500">
                    <WifiOff size={24} className="stroke-[2.5]" />
                  </div>
                </motion.div>

                <div className="space-y-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-rose-600 text-white text-[11px] font-black tracking-widest uppercase shadow-xs">
                      <motion.span
                        animate={{ scale: [1, 1.35, 1], opacity: [1, 0.5, 1] }}
                        transition={{ duration: 2, repeat: Infinity, ease: 'easeInOut' }}
                        className="w-2 h-2 rounded-full bg-white"
                      />
                      STATUS: OFFLINE / TERPUTUS
                    </span>
                    <span className="text-xs font-bold text-rose-800 bg-rose-100/70 px-2.5 py-0.5 rounded-full">
                      Scan QR Diperlukan
                    </span>
                    {deviceStatus.lastChecked && (
                      <span className="text-[10px] font-bold text-slate-400 flex items-center gap-1">
                        <Clock size={11} />
                        Dicek {deviceStatus.lastChecked.toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })} WIB
                      </span>
                    )}
                  </div>

                  <h4 className="text-base font-bold text-slate-900">
                    Perangkat WhatsApp Belum Terhubung ke Fonnte
                  </h4>

                  <p className="text-xs text-rose-700 leading-relaxed font-medium">
                    {deviceStatus.message || 'Koneksi perangkat terputus atau sesi WhatsApp berakhir. Harap login kembali ke Fonnte dan tautkan nomor WhatsApp via Scan QR.'}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0 pt-2 lg:pt-0 border-t lg:border-t-0 border-rose-100 flex-wrap">
                <a
                  href="https://md.fonnte.com"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-xs cursor-pointer"
                  title="Buka portal login Fonnte di tab baru untuk scan QR WhatsApp"
                >
                  <ExternalLink size={14} />
                  <span>Login to Fonnte (Scan QR)</span>
                </a>

                <button
                  onClick={() => fetchDeviceStatus(true)}
                  disabled={Boolean(deviceStatus.refreshing)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-rose-300 text-rose-700 hover:bg-rose-50 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer disabled:opacity-60"
                  title="Cek kembali status Fonnte sekarang"
                >
                  <RotateCw size={13} className={cn(deviceStatus.refreshing && "animate-spin")} />
                  <span>{deviceStatus.refreshing ? 'Memeriksa...' : 'Cek Ulang'}</span>
                </button>

                <button
                  onClick={() => handleTabChange('panduan')}
                  className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all shadow-2xs cursor-pointer"
                >
                  <QrCode size={14} />
                  <span>Panduan Scan QR</span>
                </button>

                <Link
                  to="/pengaturan"
                  className="px-3 py-2 bg-white border border-slate-200 text-slate-700 hover:bg-slate-50 rounded-xl text-xs font-bold transition-all shadow-2xs"
                >
                  Periksa Token
                </Link>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </motion.div>

      {/* OPSI PENGIRIMAN ALTERNATIF KETIKA FONNTE BELUM TERHUBUNG / KESULITAN KONEKSI */}
      <AnimatePresence initial={false}>
        {deviceStatus.status !== 'online' && (
          <motion.div
            key="wa-fallback-banner"
            initial={{ opacity: 0, height: 0, y: -6 }}
            animate={{ opacity: 1, height: 'auto', y: 0 }}
            exit={{ opacity: 0, height: 0, y: -6 }}
            transition={{ duration: 0.35, ease: [0.22, 1, 0.36, 1] }}
            className="overflow-hidden"
          >
            <div className="bg-gradient-to-r from-emerald-50 via-teal-50/50 to-white border-2 border-emerald-300 rounded-2xl p-4 sm:p-5 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-sm">
              <div className="flex items-start gap-3.5">
                <div className="w-11 h-11 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0 shadow-md">
                  <MessageSquare size={22} />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="px-2.5 py-0.5 rounded-full bg-emerald-700 text-white text-[10px] font-black uppercase tracking-wider">
                      Solusi Alternatif Pengurus RT
                    </span>
                    <span className="text-xs font-bold text-emerald-800">
                      {isMobileOrTablet() ? '📱 Terdeteksi: HP/Tablet (Aplikasi WhatsApp)' : '💻 Terdeteksi: Komputer/Laptop (WhatsApp Web)'}
                    </span>
                  </div>
                  <h4 className="text-sm font-bold text-slate-900 mt-1">
                    Kesulitan Menghubungkan WhatsApp Bot & Fonnte?
                  </h4>
                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                    Pengurus RT tetap dapat mengirim pesan broadcast ke warga secara langsung menggunakan 
                    <strong> {isMobileOrTablet() ? 'Aplikasi WhatsApp di HP/Tablet' : 'WhatsApp Web di Komputer'}</strong> tanpa perlu menghubungkan atau scan QR Fonnte.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 w-full md:w-auto shrink-0 flex-wrap">
                <button
                  onClick={() => setIsDirectSendModalOpen(true)}
                  className="flex-1 md:flex-none px-4 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 shrink-0 cursor-pointer active:scale-95"
                >
                  <MessageSquare size={15} />
                  <span>{isMobileOrTablet() ? 'Kirim Cepat via WA App' : 'Kirim Cepat via WA Web'}</span>
                </button>
                <button
                  onClick={() => handleTabChange('broadcast')}
                  className="flex-1 md:flex-none px-4 py-2.5 bg-white border border-emerald-300 text-emerald-800 hover:bg-emerald-50 rounded-xl text-xs font-bold transition-all shadow-xs flex items-center justify-center gap-2 shrink-0 cursor-pointer active:scale-95"
                >
                  <Send size={15} />
                  <span>Broadcast Seluruh Warga</span>
                </button>
              </div>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* NAVIGATION TABS */}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 pb-3">
        {/* TAB 1: BROADCAST */}
        <button
          onClick={() => handleTabChange('broadcast')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all",
            activeTab === 'broadcast'
              ? "bg-brand-primary text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          )}
        >
          <Send size={16} />
          <span>Kirim Broadcast Warga</span>
        </button>

        {/* TAB 2: QUEUE & AUTO-RETRY */}
        <button
          onClick={() => handleTabChange('queue')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all relative",
            activeTab === 'queue'
              ? "bg-brand-primary text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          )}
        >
          <RotateCw size={16} className={cn(queueStats.sending > 0 && "animate-spin text-emerald-400")} />
          <span>Antrean & Auto-Retry</span>
          {queueStats.alertsCount > 0 ? (
            <span className="text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider bg-rose-500 text-white animate-pulse">
              {queueStats.alertsCount} Gagal
            </span>
          ) : queueStats.pending + queueStats.retrying > 0 ? (
            <span className={cn(
              "text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider",
              activeTab === 'queue' ? "bg-white/20 text-white" : "bg-amber-100 text-amber-800"
            )}>
              {queueStats.pending + queueStats.retrying} Aktif
            </span>
          ) : null}
        </button>

        {/* TAB 3: COMMANDS */}
        <button
          onClick={() => handleTabChange('commands')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all",
            activeTab === 'commands'
              ? "bg-brand-primary text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          )}
        >
          <Terminal size={16} />
          <span>Daftar Perintah Bot</span>
        </button>

        {/* TAB 4: TEMPLATES */}
        <button
          onClick={() => handleTabChange('templates')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all",
            activeTab === 'templates'
              ? "bg-brand-primary text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          )}
        >
          <Bell size={16} />
          <span>Template Notifikasi</span>
        </button>

        {/* TAB 5: PANDUAN */}
        <button
          onClick={() => handleTabChange('panduan')}
          className={cn(
            "flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all",
            activeTab === 'panduan'
              ? "bg-brand-primary text-white shadow-sm"
              : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200"
          )}
        >
          <BookOpen size={16} />
          <span>Panduan Setup</span>
        </button>

        {/* ACTION BUTTON: KIRIM VIA WA WEB / APP */}
        <button
          type="button"
          onClick={() => setIsDirectSendModalOpen(true)}
          className="ml-auto flex items-center gap-2 px-4 py-2.5 rounded-lg text-xs font-bold transition-all bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm shadow-emerald-600/20 active:scale-95 cursor-pointer"
          title={isMobileOrTablet() ? "Buka di Aplikasi WhatsApp" : "Buka di WhatsApp Web"}
        >
          <MessageSquare size={15} />
          <span>{isMobileOrTablet() ? 'Kirim via WA App' : 'Kirim via WA Web'}</span>
          <span className="text-[9px] font-black px-1.5 py-0.5 rounded uppercase tracking-wider bg-white/20 text-white">
            Langsung
          </span>
        </button>
      </div>

      {/* DYNAMIC TAB CONTENT WITH ERROR BOUNDARY */}
      <WhatsAppErrorBoundary fallbackTab={() => setActiveTab('broadcast')}>
        {/* TAB CONTENT: BROADCAST */}
      {activeTab === 'broadcast' && (
        <motion.div
          id="broadcast-container"
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <WhatsAppBroadcast 
            user={user} 
            initialDraft={incomingDraft}
            onBroadcastSuccess={() => handleTabChange('queue')} 
          />
        </motion.div>
      )}

      {/* TAB CONTENT: QUEUE & AUTO-RETRY */}
      {activeTab === 'queue' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
        >
          <WhatsAppQueue user={user} onStatsChange={setQueueStats} />
        </motion.div>
      )}

      {/* TAB CONTENT: PANDUAN SETUP */}
      {activeTab === 'panduan' && (
        <motion.div
          initial={{ opacity: 0, y: 10 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.2 }}
          className="space-y-6"
        >
          <PanduanSetupWhatsApp />
        </motion.div>
      )}

      {/* TAB CONTENT: COMMANDS & TEMPLATES */}
      {(activeTab === 'commands' || activeTab === 'templates') && (
        <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
          <div className="xl:col-span-2 space-y-6">
            {activeTab === 'commands' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden"
              >
                <div className="bg-brand-sidebar p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <Terminal size={18} className="text-brand-primary" />
                    <div>
                      <h3 className="text-xs font-black text-brand-primary uppercase tracking-widest">
                        Daftar Perintah Bot (Layanan Mandiri Warga)
                      </h3>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        Format pesan otomatis yang dapat dikirimkan warga ke nomor WhatsApp RT
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] text-slate-400 font-mono self-start sm:self-auto bg-slate-800/80 px-2 py-0.5 rounded border border-slate-700">
                    {filteredBotCommands.length} dari {BOT_COMMANDS.length} Perintah
                  </span>
                </div>

                {/* SEARCH INPUT BAR */}
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-3">
                  <div className="relative flex-1">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={15} />
                    <input
                      type="text"
                      value={commandSearchQuery}
                      onChange={(e) => setCommandSearchQuery(e.target.value)}
                      placeholder="Cari perintah bot (misal: CEK IURAN, SURAT, RONDA, INFO, KONTAK)..."
                      className="w-full pl-9 pr-8 py-2 bg-white border border-slate-200 rounded-lg text-xs outline-none focus:ring-2 focus:ring-brand-primary/20 focus:border-brand-primary text-slate-800 transition-all"
                    />
                    {commandSearchQuery && (
                      <button
                        type="button"
                        onClick={() => setCommandSearchQuery('')}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-0.5 rounded-full hover:bg-slate-100"
                        title="Hapus pencarian"
                      >
                        <X size={13} />
                      </button>
                    )}
                  </div>
                  {commandSearchQuery && (
                    <button
                      type="button"
                      onClick={() => setCommandSearchQuery('')}
                      className="px-2.5 py-2 text-[11px] font-bold text-slate-500 hover:text-slate-800 hover:bg-slate-200/60 rounded-lg transition-colors shrink-0"
                    >
                      Reset Filter
                    </button>
                  )}
                </div>

                <div className="p-0 overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[550px]">
                    <thead>
                      <tr className="bg-slate-50/80 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-200">
                        <th className="px-6 py-3.5">Perintah Bot</th>
                        <th className="px-6 py-3.5">Fungsi / Kegunaan</th>
                        <th className="px-6 py-3.5">Contoh Respon Balasan</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100 text-xs">
                      {filteredBotCommands.length > 0 ? (
                        filteredBotCommands.map((cmd) => (
                          <CommandRow
                            key={cmd.command}
                            command={cmd.command}
                            desc={cmd.desc}
                            response={cmd.response}
                          />
                        ))
                      ) : (
                        <tr>
                          <td colSpan={3} className="px-6 py-12 text-center text-slate-400">
                            <div className="flex flex-col items-center justify-center gap-2">
                              <Search size={24} className="text-slate-300" />
                              <p className="text-xs font-medium text-slate-600">
                                Tidak ditemukan perintah bot yang sesuai dengan &ldquo;{commandSearchQuery}&rdquo;
                              </p>
                              <button
                                type="button"
                                onClick={() => setCommandSearchQuery('')}
                                className="mt-1 px-3 py-1.5 bg-brand-primary text-white text-[11px] font-bold rounded-lg hover:bg-brand-hover transition-colors"
                              >
                                Tampilkan Semua Perintah
                              </button>
                            </div>
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </motion.div>
            )}

            {activeTab === 'templates' && (
              <motion.div
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-6"
              >
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-4">
                  <div>
                    <h3 className="text-sm font-black text-slate-800 uppercase tracking-wider flex items-center gap-2">
                      <Bell size={18} className="text-brand-primary" />
                      Template Notifikasi & Variable Picker
                    </h3>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Pilih template dan gunakan Variable Picker untuk menyisipkan tag dinamis tanpa risiko salah ketik.
                    </p>
                  </div>
                  <span className="text-[10px] text-emerald-800 bg-emerald-50 border border-emerald-200 font-bold uppercase tracking-wider px-2.5 py-1 rounded-lg self-start sm:self-auto">
                    Syntax Protection
                  </span>
                </div>

                {/* INTERACTIVE VARIABLE PICKER */}
                <div className="bg-gradient-to-r from-emerald-50/70 via-teal-50/40 to-slate-50 p-4 rounded-xl border border-emerald-200 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[11px] font-black text-emerald-950 uppercase tracking-wider flex items-center gap-1.5">
                      <Tag size={14} className="text-emerald-600" />
                      <span>Clickable Variable Picker (Klik untuk Sisipkan Tag Dinamis):</span>
                    </label>
                    <span className="text-[10px] text-emerald-700 font-bold hidden sm:inline">
                      Tag otomatis terisi sesuai data warga
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{sapaan_waktu}')}
                      className="px-3 py-1.5 bg-sky-100 hover:bg-sky-200 text-sky-900 border border-sky-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {sapaan_waktu} (Sapaan Otomatis Pagi/Siang/Sore/Malam)"
                    >
                      <span className="text-sky-600 font-mono font-black text-sm">+</span>
                      <span>&#123;sapaan_waktu&#125;</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{nama}')}
                      className="px-3 py-1.5 bg-blue-100 hover:bg-blue-200 text-blue-900 border border-blue-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {nama} (Nama Lengkap Warga)"
                    >
                      <span className="text-blue-600 font-mono font-black text-sm">+</span>
                      <span>&#123;nama&#125;</span>
                      <span className="text-[10px] text-blue-700 font-normal hidden sm:inline">(Nama Warga)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{bulan}')}
                      className="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {bulan} (Bulan / Periode Iuran)"
                    >
                      <span className="text-emerald-600 font-mono font-black text-sm">+</span>
                      <span>&#123;bulan&#125;</span>
                      <span className="text-[10px] text-emerald-700 font-normal hidden sm:inline">(Bulan Iuran)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{nominal}')}
                      className="px-3 py-1.5 bg-emerald-100 hover:bg-emerald-200 text-emerald-900 border border-emerald-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {nominal} (Besaran Iuran)"
                    >
                      <span className="text-emerald-600 font-mono font-black text-sm">+</span>
                      <span>&#123;nominal&#125;</span>
                      <span className="text-[10px] text-emerald-700 font-normal hidden sm:inline">(Nominal)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{tanggal}')}
                      className="px-3 py-1.5 bg-teal-100 hover:bg-teal-200 text-teal-900 border border-teal-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {tanggal} (Tanggal Pelaksanaan / Batas Waktu)"
                    >
                      <span className="text-teal-600 font-mono font-black text-sm">+</span>
                      <span>&#123;tanggal&#125;</span>
                      <span className="text-[10px] text-teal-700 font-normal hidden sm:inline">(Tanggal)</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{kegiatan}')}
                      className="px-3 py-1.5 bg-amber-100 hover:bg-amber-200 text-amber-900 border border-amber-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {kegiatan} (Judul Kegiatan)"
                    >
                      <span className="text-amber-600 font-mono font-black text-sm">+</span>
                      <span>&#123;kegiatan&#125;</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{lokasi}')}
                      className="px-3 py-1.5 bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {lokasi} (Lokasi / Balai RT)"
                    >
                      <span className="text-slate-500 font-mono font-black text-sm">+</span>
                      <span>&#123;lokasi&#125;</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{rt}')}
                      className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {rt} (Nomor RT)"
                    >
                      <span className="text-purple-600 font-mono font-black text-sm">+</span>
                      <span>&#123;rt&#125;</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{rw}')}
                      className="px-3 py-1.5 bg-purple-100 hover:bg-purple-200 text-purple-900 border border-purple-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {rw} (Nomor RW)"
                    >
                      <span className="text-purple-600 font-mono font-black text-sm">+</span>
                      <span>&#123;rw&#125;</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleInsertTemplateTag('{rekening}')}
                      className="px-3 py-1.5 bg-indigo-100 hover:bg-indigo-200 text-indigo-900 border border-indigo-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1.5 cursor-pointer active:scale-95"
                      title="Klik untuk menyisipkan tag {rekening} (No. Rekening RT)"
                    >
                      <span className="text-indigo-600 font-mono font-black text-sm">+</span>
                      <span>&#123;rekening&#125;</span>
                    </button>
                  </div>
                </div>

                {/* ACTIVE MESSAGE BOX */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Kotak Pesan Template (Klik tag di atas untuk menyisipkan ke kursor):
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">
                      {templateMessageBox.length} Karakter
                    </span>
                  </div>
                  <textarea
                    ref={templateTextareaRef}
                    rows={6}
                    value={templateMessageBox}
                    onChange={(e) => setTemplateMessageBox(e.target.value)}
                    className="w-full p-4 bg-slate-50 border border-slate-200 rounded-xl text-xs font-sans text-slate-800 leading-relaxed outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-500 shadow-2xs transition-all"
                    placeholder="Tulis pesan template di sini..."
                  />

                  {/* Actions for Message Box */}
                  <div className="flex flex-wrap items-center justify-between gap-2.5 pt-1">
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          navigator.clipboard.writeText(templateMessageBox);
                          setTemplateCopied(true);
                          setTimeout(() => setTemplateCopied(false), 2000);
                        }}
                        className="px-3.5 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                      >
                        {templateCopied ? (
                          <>
                            <Check size={14} className="text-emerald-600" />
                            <span className="text-emerald-700">Tersalin!</span>
                          </>
                        ) : (
                          <>
                            <Copy size={14} />
                            <span>Salin Teks</span>
                          </>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDirectMessage(templateMessageBox);
                          setIsDirectSendModalOpen(true);
                        }}
                        className="px-3.5 py-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-xl text-xs font-bold transition-colors flex items-center gap-1.5 cursor-pointer"
                        title="Buka dialog kirim pesan langsung ke satu warga"
                      >
                        <MessageSquare size={14} className="text-emerald-600" />
                        <span>Kirim ke Satu Warga</span>
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setIncomingDraft(templateMessageBox);
                        handleTabChange('broadcast');
                      }}
                      className="px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-bold uppercase tracking-wider transition-all shadow-md shadow-emerald-600/20 flex items-center gap-2 cursor-pointer active:scale-95"
                    >
                      <Send size={14} />
                      <span>Gunakan di Broadcast Warga</span>
                    </button>
                  </div>
                </div>

                {/* TEMPLATE CARDS PRESET SELECTOR */}
                <div className="pt-4 border-t border-slate-100 space-y-3">
                  <div className="flex items-center justify-between">
                    <label className="text-[10px] font-black uppercase tracking-wider text-slate-500">
                      Pilih Dari Template Siap Pakai (Klik untuk Muat ke Kotak Pesan):
                    </label>
                    <span className="text-[10px] text-emerald-700 font-bold">
                      Klik kartu untuk memuat
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div 
                      onClick={() => setTemplateMessageBox(
                        `*PENGINGAT IURAN KAS RT {rt} / RW {rw}*\n\n` +
                        `Kepada Yth. Bapak/Ibu *{nama}*,\n\n` +
                        `Kami menginformasikan bahwa pembayaran iuran kas dan kebersihan RT untuk periode *{bulan}* sebesar *{nominal}* belum tercatat di sistem kami.\n` +
                        `Mohon kesediaan Bapak/Ibu untuk melakukan pembayaran sebelum *{tanggal}*.\n\n` +
                        `Pembayaran dapat ditransfer atau diserahkan langsung kepada Bendahara RT. Terima kasih atas partisipasi dan kerja samanya.`
                      )}
                      className="cursor-pointer group hover:border-emerald-300 transition-all"
                    >
                      <TemplateCard 
                        title="Pengingat Iuran Bulanan" 
                        content="Assalamualaikum Bapak/Ibu {nama}, iuran RT bulan {bulan} sebesar Rp {nominal} belum dibayarkan. Mohon segera melakukan pembayaran sebelum {tanggal}. Terima kasih."
                      />
                    </div>

                    <div 
                      onClick={() => setTemplateMessageBox(
                        `*KONFIRMASI PEMBAYARAN IURAN RT*\n\n` +
                        `Halo Bapak/Ibu *{nama}*,\n\n` +
                        `Pembayaran iuran kas dan kebersihan RT untuk periode *{bulan}* sebesar *{nominal}* telah kami terima dengan baik pada tanggal *{tanggal}*.\n\n` +
                        `Terima kasih banyak atas partisipasi aktif Bapak/Ibu demi kenyamanan lingkungan kita bersama.\n\n` +
                        `_Salam,_\n*Bendahara RT {rt}*`
                      )}
                      className="cursor-pointer group hover:border-emerald-300 transition-all"
                    >
                      <TemplateCard 
                        title="Konfirmasi Pembayaran Kas" 
                        content="Pembayaran iuran RT sebesar Rp {nominal} untuk periode {bulan} telah kami terima pada tanggal {tanggal}. Terima kasih atas partisipasinya."
                      />
                    </div>

                    <div 
                      onClick={() => setTemplateMessageBox(
                        `*PEMBERITAHUAN SURAT SELESAI DIPROSES*\n\n` +
                        `Kepada Yth. Bapak/Ibu *{nama}*,\n\n` +
                        `Pengajuan surat keterangan/pengantar Anda telah *DISETUJUI & SELESAI* diproses oleh Pengurus RT per tanggal *{tanggal}*.\n\n` +
                        `Silakan mengunduh berkas surat digital melalui portal atau mengambil berkas fisik di rumah Ketua RT pada jam layanan.\n\n` +
                        `_Terima kasih,_\n*Sekretaris RT {rt}*`
                      )}
                      className="cursor-pointer group hover:border-emerald-300 transition-all"
                    >
                      <TemplateCard 
                        title="Notifikasi Surat Selesai" 
                        content="Halo {nama}, pengajuan surat Anda telah selesai diproses per tanggal {tanggal} dan siap diambil/diunduh. Terima kasih."
                      />
                    </div>

                    <div 
                      onClick={() => setTemplateMessageBox(
                        `*PENGUMUMAN {kegiatan} WARGA RT {rt}*\n\n` +
                        `Kepada Yth. Bapak/Ibu *{nama}*,\n\n` +
                        `Kami mengundang kehadiran seluruh warga RT {rt} / RW {rw} dalam agenda *{kegiatan}* yang akan diselenggarakan pada:\n\n` +
                        `🗓 *Hari/Tanggal:* {tanggal}\n` +
                        `📍 *Tempat / Lokasi:* {lokasi}\n\n` +
                        `Mengingat pentingnya agenda tersebut, dimohon Bapak/Ibu dapat hadir tepat waktu. Terima kasih atas partisipasinya.\n\n` +
                        `*Pengurus RT {rt}*`
                      )}
                      className="cursor-pointer group hover:border-emerald-300 transition-all"
                    >
                      <TemplateCard 
                        title="Broadcast Kegiatan Lingkungan" 
                        content="[INFO RT] Diundang kepada seluruh warga RT {rt} (Bpk/Ibu {nama}) untuk menghadiri {kegiatan} pada hari {tanggal} di {lokasi}."
                      />
                    </div>
                  </div>
                </div>
              </motion.div>
            )}
          </div>

          {/* SIDEBAR / CONFIG */}
          <div className="space-y-6">
            <div className="bg-brand-sidebar p-6 rounded-xl text-white shadow-lg relative overflow-hidden">
              <div className="relative z-10">
                <h4 className="text-xs font-black uppercase tracking-widest text-brand-sidebar-text mb-4 flex items-center gap-2">
                  <Zap size={16} />
                  Quick Action
                </h4>
                <div className="space-y-3">
                  <button 
                    onClick={() => setIsDirectSendModalOpen(true)}
                    className="w-full py-3 bg-emerald-600 hover:bg-emerald-700 transition-colors rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 text-white shadow-md shadow-emerald-600/20 cursor-pointer"
                  >
                    <MessageSquare size={16} />
                    <span>{isMobileOrTablet() ? 'Kirim via WA App' : 'Kirim via WA Web'}</span>
                  </button>
                  <button 
                    onClick={() => setActiveTab('panduan')}
                    className="w-full py-3 bg-brand-primary hover:bg-brand-hover transition-colors rounded-lg font-bold text-[10px] uppercase tracking-widest flex items-center justify-center gap-2 text-white shadow-md shadow-brand-primary/20"
                  >
                    <BookOpen size={16} />
                    Buka Panduan Setup
                  </button>
                  <button 
                    onClick={() => setIsTestModalOpen(true)}
                    className="w-full py-3 border border-brand-primary/30 hover:bg-brand-sidebar-hover transition-colors rounded-lg font-bold text-[10px] uppercase tracking-widest text-white flex items-center justify-center gap-2"
                  >
                    <Zap size={14} />
                    Tes Koneksi Fonnte
                  </button>
                  <Link 
                    to="/pengaturan"
                    className="w-full py-2.5 bg-white/10 hover:bg-white/15 transition-colors rounded-lg font-bold text-[10px] uppercase tracking-widest text-white flex items-center justify-center gap-2 border border-white/10"
                  >
                    <Settings size={14} />
                    Pengaturan Fonnte Token
                  </Link>
                </div>
              </div>
              <MessageSquare size={120} className="absolute -right-8 -bottom-8 opacity-5 text-brand-sidebar-text" />
            </div>

            <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm space-y-4">
              <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400">Statistik Antrean & Gateway</h4>
              <div className="space-y-4">
                <StatItem label="Pesan Terkirim" value={String(queueStats.sent)} color="text-slate-800" />
                <StatItem label="Dalam Antrean" value={String(queueStats.pending + queueStats.retrying)} color="text-amber-600" />
                <StatItem label="Gagal Kirim" value={String(queueStats.failed)} color="text-rose-500" />
              </div>
              <div className={cn(
                "pt-4 border-t border-slate-100 flex items-center gap-2 transition-colors duration-500",
                deviceStatus.online ? "text-emerald-600" : "text-rose-600"
              )}>
                {deviceStatus.online ? <CheckCircle2 size={16} /> : <WifiOff size={16} />}
                <AnimatePresence mode="wait" initial={false}>
                  <motion.span
                    key={deviceStatus.online ? 'gw-online' : 'gw-offline'}
                    initial={{ opacity: 0, y: 3 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -3 }}
                    transition={{ duration: 0.25 }}
                    className="text-[10px] font-bold uppercase tracking-widest"
                  >
                    {deviceStatus.online ? 'Gateway Online' : 'Gateway Offline / Cek Status'}
                  </motion.span>
                </AnimatePresence>
              </div>
            </div>

            <div className="bg-blue-50/70 p-6 rounded-xl border border-blue-100 space-y-3">
              <div className="flex items-center gap-2 text-blue-800">
                <Info size={16} />
                <h4 className="text-[10px] font-black uppercase tracking-widest">Cara Kerja</h4>
              </div>
              <p className="text-[11px] text-blue-900/80 leading-relaxed font-medium">
                Bot akan memantau pesan masuk ke nomor WA Official. Jika pesan sesuai dengan daftar perintah, sistem akan mengambil data dari Spreadsheet dan mengirimkan balasan otomatis melalui Fonnte API.
              </p>
            </div>
          </div>
        </div>
      )}
      </WhatsAppErrorBoundary>

      {/* QUICK TEST MODAL */}
      <AnimatePresence>
        {isTestModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsTestModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-md bg-white rounded-xl shadow-2xl p-6 space-y-5 border border-slate-200 z-10"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                    <Zap size={18} />
                  </div>
                  <h3 className="text-sm font-bold text-slate-800">Uji Cepat Token Fonnte</h3>
                </div>
                <button
                  onClick={() => setIsTestModalOpen(false)}
                  className="p-1 rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100"
                >
                  ✕
                </button>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Fonnte API Token
                  </label>
                  {testTokenInput ? (
                    <span className={cn(
                      "text-[9px] font-mono px-2 py-0.5 rounded-full font-bold",
                      tokenValidation.status === 'valid' && "bg-emerald-100 text-emerald-800",
                      tokenValidation.status === 'warning' && "bg-amber-100 text-amber-800",
                      tokenValidation.status === 'error' && "bg-rose-100 text-rose-800"
                    )}>
                      {tokenValidation.status === 'valid' ? '✓ Regex Valid' : 'Regex Belum Cocok'} ({tokenValidation.charCount} Karakter)
                    </span>
                  ) : (
                    <span className="text-[9px] font-mono text-slate-400">
                      Standar Alfanumerik Fonnte
                    </span>
                  )}
                </div>

                <div className="relative">
                  <input
                    type="text"
                    value={testTokenInput}
                    onPaste={handlePasteTestToken}
                    onChange={(e) => {
                      setTestTokenInput(e.target.value);
                      if (quickTestResult) setQuickTestResult(null);
                    }}
                    placeholder="Tempel (Paste) token Fonnte untuk diuji..."
                    className={cn(
                      "w-full pl-3.5 pr-9 py-2.5 bg-slate-50 border rounded-lg text-xs font-mono outline-none transition-all",
                      tokenValidation.status === 'valid'
                        ? "border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 bg-emerald-50/20"
                        : tokenValidation.status === 'error'
                        ? "border-rose-400 focus:ring-2 focus:ring-rose-500/20 bg-rose-50/20"
                        : tokenValidation.status === 'warning'
                        ? "border-amber-400 focus:ring-2 focus:ring-amber-500/20 bg-amber-50/20"
                        : "border-slate-200 focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
                    )}
                  />
                  {testTokenInput && (
                    <button
                      type="button"
                      onClick={() => {
                        setTestTokenInput('');
                        if (quickTestResult) setQuickTestResult(null);
                      }}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-md"
                      title="Bersihkan input"
                    >
                      <X size={13} />
                    </button>
                  )}
                </div>

                {/* Instant Regex Validation Feedback */}
                {testTokenInput ? (
                  <div className="text-[11px] pt-0.5 space-y-1">
                    {tokenValidation.status === 'valid' && (
                      <div className="text-emerald-800 bg-emerald-50/90 p-2.5 rounded-lg border border-emerald-200 flex items-start gap-2">
                        <CheckCircle2 size={15} className="shrink-0 mt-0.5 text-emerald-600" />
                        <span className="leading-tight font-medium">{tokenValidation.message}</span>
                      </div>
                    )}
                    {tokenValidation.status === 'warning' && (
                      <div className="text-amber-900 bg-amber-50/90 p-2.5 rounded-lg border border-amber-200 flex items-start justify-between gap-2">
                        <div className="flex items-start gap-2">
                          <AlertCircle size={15} className="shrink-0 mt-0.5 text-amber-600" />
                          <span className="leading-tight font-medium">{tokenValidation.message}</span>
                        </div>
                        {tokenValidation.hasWhitespace && (
                          <button
                            type="button"
                            onClick={() => {
                              setTestTokenInput(tokenValidation.sanitized);
                              if (quickTestResult) setQuickTestResult(null);
                            }}
                            className="shrink-0 ml-2 px-2 py-0.5 bg-amber-600 hover:bg-amber-700 text-white rounded text-[9px] font-bold uppercase tracking-wider transition-colors cursor-pointer"
                          >
                            Bersihkan Spasi
                          </button>
                        )}
                      </div>
                    )}
                    {tokenValidation.status === 'error' && (
                      <div className="text-rose-900 bg-rose-50/90 p-2.5 rounded-lg border border-rose-200 flex items-start gap-2">
                        <XCircle size={15} className="shrink-0 mt-0.5 text-rose-600" />
                        <span className="leading-tight font-medium">{tokenValidation.message}</span>
                      </div>
                    )}
                  </div>
                ) : (
                  <p className="text-[10px] text-slate-400">
                    Dapatkan token dari dashboard Fonnte pada menu Device.
                  </p>
                )}
              </div>

              {quickTestResult && (
                <div className={cn(
                  "p-3.5 rounded-lg border flex items-start gap-2.5 text-xs",
                  quickTestResult.status === 'success'
                    ? "bg-emerald-50 border-emerald-300 text-emerald-900"
                    : "bg-rose-50 border-rose-300 text-rose-900"
                )}>
                  {quickTestResult.status === 'success' ? (
                    <CheckCircle2 size={18} className="text-emerald-600 shrink-0 mt-0.5" />
                  ) : (
                    <XCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                  )}
                  <div className="space-y-0.5">
                    <p className="font-bold">
                      {quickTestResult.status === 'success' ? '✓ Koneksi Berhasil' : '✗ Koneksi Gagal'}
                    </p>
                    <p className="text-[11px] leading-relaxed">{quickTestResult.message}</p>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  onClick={() => setIsTestModalOpen(false)}
                  className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-100 rounded-lg"
                >
                  Tutup
                </button>
                <button
                  onClick={handleQuickTest}
                  disabled={testLoading}
                  className="px-4 py-2 bg-brand-primary text-white text-xs font-bold uppercase tracking-wider rounded-lg hover:bg-brand-hover transition-colors disabled:opacity-50 flex items-center gap-1.5"
                >
                  {testLoading ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Menguji...</span>
                    </>
                  ) : (
                    <>
                      <Zap size={14} />
                      <span>Mulai Tes</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* MODAL KIRIM VIA WA WEB / APP (MANUAL FALLBACK) */}
      <AnimatePresence>
        {isDirectSendModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsDirectSendModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 z-10 flex flex-col max-h-[92vh]"
            >
              {/* Header */}
              <div className="bg-emerald-800 p-5 flex justify-between items-center text-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-emerald-700 flex items-center justify-center text-emerald-200 shadow-xs shrink-0">
                    <MessageSquare size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">
                      Kirim Pesan WhatsApp Langsung
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1.5 text-[11px] font-bold text-emerald-100 bg-emerald-900/60 px-2.5 py-0.5 rounded-md">
                        {isMobileOrTablet() ? (
                          <>
                            <Smartphone size={12} className="text-emerald-300" />
                            <span>Mode Mobile: Membuka Aplikasi WhatsApp</span>
                          </>
                        ) : (
                          <>
                            <Laptop size={12} className="text-emerald-300" />
                            <span>Mode Komputer: Membuka WhatsApp Web</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
                <button
                  onClick={() => setIsDirectSendModalOpen(false)}
                  className="p-1.5 hover:bg-emerald-900 rounded-lg text-emerald-200 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-5 space-y-4 overflow-y-auto flex-1 text-xs">
                {directError && (
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl flex items-center justify-between gap-2 text-rose-700 font-bold text-xs">
                    <div className="flex items-center gap-2">
                      <AlertCircle size={15} className="shrink-0" />
                      <span>{directError}</span>
                    </div>
                    <button onClick={() => setDirectError(null)} className="p-0.5 hover:opacity-75 cursor-pointer">
                      <X size={13} />
                    </button>
                  </div>
                )}
                {/* Solusi fallback callout */}
                <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5">
                  <Info size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-[11px] text-emerald-900 leading-relaxed font-medium">
                    Opsi ini dapat digunakan apabila integrasi <strong>WhatsApp Bot & Fonnte sedang offline</strong> atau Pengurus RT ingin mengirim pesan secara langsung menggunakan nomor WhatsApp pribadi.
                  </div>
                </div>

                {/* Switcher Mode: Pilih Warga vs Input Manual */}
                <div className="space-y-1.5">
                  <label className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                    Target Penerima
                  </label>
                  <div className="grid grid-cols-2 gap-2 p-1 bg-slate-100 rounded-xl">
                    <button
                      type="button"
                      onClick={() => setDirectRecipientMode('warga')}
                      className={cn(
                        "py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        directRecipientMode === 'warga'
                          ? "bg-white text-emerald-800 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      <Users size={14} />
                      <span>Pilih dari Data Warga</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectRecipientMode('manual')}
                      className={cn(
                        "py-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer",
                        directRecipientMode === 'manual'
                          ? "bg-white text-emerald-800 shadow-2xs"
                          : "text-slate-600 hover:text-slate-900"
                      )}
                    >
                      <Phone size={14} />
                      <span>Nomor Bebas / Baru</span>
                    </button>
                  </div>
                </div>

                {/* Form fields based on mode */}
                {directRecipientMode === 'warga' ? (
                  <div className="space-y-2">
                    <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                      Daftar Warga (RT / RW)
                    </label>
                    {directLoadingWarga ? (
                      <div className="py-4 text-center text-slate-400 flex items-center justify-center gap-2">
                        <Loader2 size={16} className="animate-spin text-emerald-600" />
                        <span>Memuat data warga...</span>
                      </div>
                    ) : (
                      <select
                        value={directSelectedWargaId}
                        onChange={(e) => handleSelectDirectWarga(e.target.value)}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-medium text-slate-800 focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      >
                        <option value="">-- Pilih Nama Warga --</option>
                        {directWargaList.map((w, idx) => {
                          const id = String(w.ID_WARGA || w.NIK || `w-${idx}`);
                          const rawPhone = w.HP_WHATSAPP || (w as any).HP || '';
                          return (
                            <option key={id} value={id}>
                              {w.NAMA_LENGKAP} (RT {w.RT || '-'} / RW {w.RW || '-'}) {rawPhone ? `• ${rawPhone}` : '• (Tanpa No HP)'}
                            </option>
                          );
                        })}
                      </select>
                    )}

                    {directPhone && (
                      <div className="flex items-center gap-2 px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-[11px] text-slate-600">
                        <span className="font-bold text-slate-700">Nomor Tujuan:</span>
                        <code className="text-emerald-700 font-mono font-bold">{directPhone}</code>
                        {isValidIndonesianPhone(directPhone) ? (
                          <span className="ml-auto text-[10px] text-emerald-600 font-bold">✓ Nomor Valid</span>
                        ) : (
                          <span className="ml-auto text-[10px] text-amber-600 font-bold">⚠ Periksa format nomor</span>
                        )}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Nama Penerima (Opsional)
                      </label>
                      <input
                        type="text"
                        placeholder="Contoh: Pak Ahmad"
                        value={directRecipientName}
                        onChange={(e) => setDirectRecipientName(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                        Nomor WhatsApp Tujuan *
                      </label>
                      <input
                        type="text"
                        placeholder="08123456789 atau 628..."
                        value={directPhone}
                        onChange={(e) => setDirectPhone(e.target.value)}
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-xl text-xs font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>
                )}

                {/* Preset Templates */}
                <div className="space-y-1.5 pt-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                    Template Cepat Pesan:
                  </label>
                  <div className="flex flex-wrap gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDirectMessage(
                        `*PEMBERITAHUAN KEGIATAN RT*\n\n` +
                        `Kepada Yth. Bapak/Ibu {nama},\n\n` +
                        `Kami mengundang kehadiran Bapak/Ibu dalam kegiatan warga pada:\n` +
                        `🗓 Hari/Tanggal: Minggu ini\n` +
                        `⏰ Waktu: 07.30 WIB s/d selesai\n` +
                        `📍 Lokasi: Balai RT\n\n` +
                        `Atas kehadiran dan partisipasinya kami ucapkan terima kasih.\n\n` +
                        `_Salam Hormat,_\n*Pengurus RT*`
                      )}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                    >
                      Kegiatan RT
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectMessage(
                        `*PENGINGAT IURAN WARGA RT*\n\n` +
                        `Halo Bapak/Ibu {nama},\n\n` +
                        `Mengingatkan kembali perihal pembayaran iuran kas dan kebersihan RT untuk bulan ini. Pembayaran dapat ditransfer atau diserahkan langsung ke bendahara RT.\n\n` +
                        `Terima kasih atas kerja sama dan dukungannya.\n\n` +
                        `_Salam,_\n*Bendahara RT*`
                      )}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                    >
                      Pengingat Iuran
                    </button>
                    <button
                      type="button"
                      onClick={() => setDirectMessage(
                        `*INFO PENTING WARGA RT*\n\n` +
                        `Kepada Yth. Bapak/Ibu {nama},\n\n` +
                        `Sehubungan dengan [keperluan penting], kami memohon perhatian warga terkait hal tersebut.\n\n` +
                        `Apabila ada pertanyaan, silakan hubungi pengurus RT.\n\n` +
                        `_Terima kasih,_\n*Pengurus RT*`
                      )}
                      className="px-2.5 py-1 bg-slate-100 hover:bg-emerald-50 hover:text-emerald-700 text-slate-600 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                    >
                      Info Penting
                    </button>
                  </div>
                </div>

                {/* Message Textarea */}
                <div className="space-y-1">
                  <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider flex items-center justify-between">
                    <span>Isi Pesan WhatsApp</span>
                    <span className="text-slate-400 font-normal">Gunakan *tebal* atau _miring_</span>
                  </label>
                  <textarea
                    rows={5}
                    value={directMessage}
                    onChange={(e) => setDirectMessage(e.target.value)}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs leading-relaxed focus:outline-none focus:ring-2 focus:ring-emerald-500/20 font-sans"
                    placeholder="Ketik isi pesan WhatsApp di sini..."
                  />
                </div>
              </div>

              {/* Footer Actions */}
              <div className="p-4 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5">
                <button
                  type="button"
                  onClick={() => {
                    setIsDirectSendModalOpen(false);
                    handleTabChange('broadcast');
                  }}
                  className="px-3.5 py-2 text-xs font-bold text-emerald-800 hover:bg-emerald-100/50 rounded-xl transition-colors flex items-center justify-center gap-1.5 cursor-pointer"
                >
                  <Send size={13} />
                  <span>Kirim ke Banyak Warga (Broadcast)</span>
                </button>

                <div className="flex items-center gap-2 justify-end">
                  <button
                    type="button"
                    onClick={() => setIsDirectSendModalOpen(false)}
                    className="px-4 py-2 text-xs font-bold text-slate-600 hover:bg-slate-200/60 rounded-xl cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    onClick={handleSendDirectWA}
                    className="px-5 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider rounded-xl shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95 transition-all"
                  >
                    <MessageSquare size={15} />
                    <span>{isMobileOrTablet() ? 'Buka di Aplikasi WhatsApp' : 'Buka di WhatsApp Web'}</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function CommandRow({ command, desc, response }: any) {
  return (
    <tr className="hover:bg-slate-50/50 transition-colors">
      <td className="px-6 py-4">
        <code className="px-2 py-1 bg-brand-sidebar text-brand-primary rounded-md font-mono font-bold">{command}</code>
      </td>
      <td className="px-6 py-4 font-bold text-slate-700">{desc}</td>
      <td className="px-6 py-4 italic text-slate-500 font-medium">"{response}"</td>
    </tr>
  );
}

function TemplateCard({ title, content }: any) {
  return (
    <div className="p-5 bg-slate-50 rounded-xl border border-slate-200 flex flex-col space-y-3">
      <div className="flex items-center justify-between">
        <span className="text-[10px] font-black text-slate-400 uppercase tracking-widest">{title}</span>
        <div className="w-2 h-2 bg-brand-primary rounded-full"></div>
      </div>
      <p className="text-xs font-bold text-slate-600 leading-relaxed italic">"{content}"</p>
    </div>
  );
}

function StatItem({ label, value, color }: any) {
  return (
    <div className="flex justify-between items-center">
      <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">{label}</span>
      <span className={cn("text-lg font-black font-mono", color)}>{value}</span>
    </div>
  );
}
