import React, { useState, useRef, useMemo } from 'react';
import { 
  BookOpen, 
  ExternalLink, 
  Smartphone, 
  QrCode, 
  Key, 
  CheckCircle2, 
  XCircle, 
  ChevronRight, 
  Copy, 
  Check, 
  Sparkles, 
  AlertCircle,
  HelpCircle,
  Zap,
  ArrowRight,
  ShieldCheck,
  Settings
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Link } from 'react-router-dom';
import { api } from '../services/api';
import { cn } from '../lib/utils';
import { validateFonnteToken, sanitizeFonnteToken } from '../utils/fonnteValidator';

export default function PanduanSetupWhatsApp() {
  const [activeStep, setActiveStep] = useState<number>(1);
  const [copiedText, setCopiedText] = useState<string | null>(null);
  const [testToken, setTestToken] = useState<string>('');
  const [testing, setTesting] = useState<boolean>(false);
  const [savingToken, setSavingToken] = useState<boolean>(false);
  const [tokenSaved, setTokenSaved] = useState<boolean>(false);
  const [testResult, setTestResult] = useState<{
    status: 'success' | 'error';
    message: string;
    details?: any;
  } | null>(null);

  // Real-time Fonnte Token Regex Validation
  const tokenValidation = useMemo(() => {
    return validateFonnteToken(testToken);
  }, [testToken]);

  const handlePasteToken = (e: React.ClipboardEvent<HTMLInputElement>) => {
    const pastedText = e.clipboardData.getData('text');
    if (pastedText) {
      const sanitized = sanitizeFonnteToken(pastedText);
      if (sanitized !== pastedText) {
        e.preventDefault();
        setTestToken(sanitized);
        if (testResult) setTestResult(null);
      }
    }
  };

  const stepContentRef = useRef<HTMLDivElement>(null);

  const handleStepSelect = (stepNum: number) => {
    setActiveStep(stepNum);
    // Smooth scroll into view for the step content
    setTimeout(() => {
      if (stepContentRef.current) {
        stepContentRef.current.scrollIntoView({
          behavior: 'smooth',
          block: 'start',
        });
      }
    }, 60);
  };

  const fallbackCopy = (text: string) => {
    try {
      const el = document.createElement('textarea');
      el.value = text;
      el.setAttribute('readonly', '');
      el.style.position = 'absolute';
      el.style.left = '-9999px';
      document.body.appendChild(el);
      el.select();
      document.execCommand('copy');
      document.body.removeChild(el);
    } catch {
      // ignore
    }
  };

  const handleCopy = (text: string, id: string) => {
    try {
      if (navigator?.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {
          fallbackCopy(text);
        });
      } else {
        fallbackCopy(text);
      }
    } catch {
      fallbackCopy(text);
    }
    setCopiedText(id);
    setTimeout(() => setCopiedText(null), 2000);
  };

  const handleTestToken = async () => {
    const validation = validateFonnteToken(testToken);
    if (!validation.isValid) {
      setTestResult({
        status: 'error',
        message: validation.message
      });
      return;
    }

    try {
      setTesting(true);
      setTestResult(null);
      const res = await api.testFonnte(validation.sanitized || testToken);
      if (res.success) {
        setTestResult({
          status: 'success',
          message: res.message || 'Koneksi Berhasil! Token Fonnte aktif & perangkat terhubung.'
        });
      } else {
        setTestResult({
          status: 'error',
          message: res.message || 'Koneksi gagal. Pastikan token benar dan perangkat sudah terhubung di Fonnte.'
        });
      }
    } catch (err: any) {
      setTestResult({
        status: 'error',
        message: err.message || 'Terjadi kesalahan saat menguji token.'
      });
    } finally {
      setTesting(false);
    }
  };

  const handleAutoSaveToken = async () => {
    const cleanToken = testToken.trim();
    if (!cleanToken) return;

    try {
      setSavingToken(true);
      const res: any = await api.fetch('updateSettings', { TOKEN_FONNTE: cleanToken });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan token');
      }

      setTokenSaved(true);
      setTestResult(prev => prev ? {
        ...prev,
        status: 'success',
        message: 'Koneksi Berhasil! Token Fonnte telah disimpan aman ke server RT. WhatsApp Bot & Notifikasi kini aktif.'
      } : {
        status: 'success',
        message: 'Token Fonnte berhasil disimpan ke server RT.'
      });
    } catch (err: any) {
      setTestResult({
        status: 'error',
        message: 'Gagal menyimpan token ke database: ' + (err.message || 'Terjadi kesalahan jaringan')
      });
    } finally {
      setSavingToken(false);
    }
  };

  const steps = [
    {
      step: 1,
      title: 'Daftar Akun di Fonnte',
      icon: ExternalLink,
      badge: 'Registrasi',
      desc: 'Fonnte adalah gateway resmi pihak ketiga yang digunakan sistem untuk mengirim pesan otomatis WhatsApp.',
      instructions: [
        'Buka portal resmi Fonnte di browser Anda: fonnte.com atau md.fonnte.com',
        'Klik tombol "Register" atau "Daftar Gratis" jika belum memiliki akun.',
        'Lengkapi formulir nama, email aktif, dan kata sandi.',
        'Verifikasi email Anda lalu login ke Dashboard Fonnte.'
      ],
      action: {
        text: 'Buka Website Fonnte',
        url: 'https://fonnte.com'
      }
    },
    {
      step: 2,
      title: 'Tambah Perangkat (Device)',
      icon: Smartphone,
      badge: 'Device Setup',
      desc: 'Tambahkan nomor WhatsApp pengurus RT yang akan dijadikan bot pengirim notifikasi.',
      instructions: [
        'Pada dashboard Fonnte, klik menu "Device" di bilah menu kiri.',
        'Klik tombol "+ Add Device" di pojok kanan atas.',
        'Masukkan nama identifikasi perangkat, contoh: "WhatsApp Official RT" atau "Bot RT 01".',
        'Pilih opsi standar lalu klik "Submit / Simpan".'
      ]
    },
    {
      step: 3,
      title: 'Pindai QR Code WhatsApp (Scan QR)',
      icon: QrCode,
      badge: 'Tautkan WA',
      desc: 'Hubungkan nomor WhatsApp resmi RT ke server Fonnte dengan scan QR code.',
      instructions: [
        'Klik ikon QR Code di samping nama device yang baru dibuat pada dashboard Fonnte.',
        'Buka aplikasi WhatsApp di HP pengurus RT.',
        'Buka Pengaturan WhatsApp > Perangkat Tertaut (Linked Devices) > Tautkan Perangkat.',
        'Arahkan kamera smartphone ke QR Code di layar hingga status berubah menjadi "Connected" (Warna Hijau).'
      ]
    },
    {
      step: 4,
      title: 'Salin API Token Perangkat',
      icon: Key,
      badge: 'API Token',
      desc: 'Setiap perangkat di Fonnte memiliki Token API unik sebagai kunci keamanan koneksi.',
      instructions: [
        'Setelah perangkat terhubung, perhatikan kolom "Token" pada daftar device.',
        'Klik tombol "Copy Token" atau klik Manage untuk melihat kode token unik Anda.',
        'Token berupa string karakter acak (contoh: 2a9X...k8Lq).'
      ]
    },
    {
      step: 5,
      title: 'Simpan di Pengaturan & Tes Koneksi',
      icon: ShieldCheck,
      badge: 'Hubungkan ke Dashboard',
      desc: 'Masukkan token ke menu Pengaturan Sistem RT ini dan uji konektivitasnya.',
      instructions: [
        'Buka menu Pengaturan pada Sistem Administrasi RT ini.',
        'Masukkan Nomor HP Official RT dengan format 628... (tanpa tanda +).',
        'Tempelkan token ke kolom "Fonnte API Token".',
        'Klik tombol "Tes Koneksi" untuk memastikan status terverifikasi (muncul tanda ceklis hijau).',
        'Klik tombol "Simpan Perubahan". Notifikasi otomatis sekarang siap aktif!'
      ],
      linkToSetting: true
    }
  ];

  return (
    <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
      {/* Header Banner */}
      <div className="p-6 md:p-8 bg-gradient-to-r from-brand-sidebar via-brand-sidebar to-brand-sidebar/95 text-white relative overflow-hidden">
        <div className="relative z-10 max-w-3xl space-y-3">
          <div className="inline-flex items-center gap-2 px-3 py-1 bg-brand-primary/20 text-brand-sidebar-text rounded-full text-xs font-black uppercase tracking-widest border border-brand-primary/30">
            <BookOpen size={14} />
            <span>Panduan Setup WhatsApp Gateway</span>
          </div>

          <h3 className="text-xl md:text-2xl font-bold tracking-tight">
            Cara Menghubungkan WhatsApp & Fonnte Token ke Dashboard
          </h3>

          <p className="text-xs md:text-sm text-slate-300 leading-relaxed font-normal">
            Ikuti 5 langkah mudah berikut agar sistem dapat mengirimkan notifikasi pengaduan warga, bukti iuran, status pengajuan surat, serta menjawab pesan otomatis warga 24 jam.
          </p>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <a
              href="https://fonnte.com"
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-2 px-4 py-2 bg-brand-primary hover:bg-brand-hover text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-colors shadow-md shadow-brand-primary/20"
            >
              <span>Buka Website Fonnte</span>
              <ExternalLink size={14} />
            </a>

            <Link
              to="/pengaturan"
              className="inline-flex items-center gap-2 px-4 py-2 bg-white/10 hover:bg-white/20 text-white rounded-lg text-xs font-bold uppercase tracking-wider transition-colors border border-white/15"
            >
              <Settings size={14} />
              <span>Buka Menu Pengaturan</span>
            </Link>
          </div>
        </div>

        <Sparkles size={220} className="absolute -right-12 -bottom-16 text-white/5 pointer-events-none" />
      </div>

      {/* Step Pills Navigation */}
      <div className="p-4 bg-slate-50 border-b border-slate-200 overflow-x-auto sticky top-0 z-10 backdrop-blur bg-slate-50/95">
        <div className="flex items-center gap-2 min-w-max">
          {steps.map((s) => (
            <button
              key={s.step}
              onClick={() => handleStepSelect(s.step)}
              className={cn(
                "flex items-center gap-2 px-3.5 py-2 rounded-lg text-xs font-bold transition-all cursor-pointer",
                activeStep === s.step
                  ? "bg-brand-primary text-white shadow-sm ring-2 ring-brand-primary/30"
                  : "bg-white text-slate-600 hover:bg-slate-100 border border-slate-200 hover:border-slate-300"
              )}
            >
              <span className={cn(
                "w-5 h-5 rounded-full flex items-center justify-center text-[10px] font-black",
                activeStep === s.step ? "bg-white text-brand-sidebar" : "bg-slate-100 text-slate-600"
              )}>
                {s.step}
              </span>
              <span>{s.badge}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Active Step Content */}
      <div ref={stepContentRef} className="p-6 md:p-8 scroll-mt-16">
        <AnimatePresence mode="wait">
          {steps.map((s) => {
            if (s.step !== activeStep) return null;
            const Icon = s.icon;

            return (
              <motion.div
                key={s.step}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0, y: -10 }}
                transition={{ duration: 0.2 }}
                className="space-y-6"
              >
                {/* Step Title Header */}
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-xl bg-brand-primary/15 text-brand-primary flex items-center justify-center shrink-0">
                      <Icon size={24} />
                    </div>
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-brand-primary bg-brand-primary/10 px-2 py-0.5 rounded">
                          Langkah {s.step} dari 5
                        </span>
                        <span className="text-xs font-bold text-slate-400">
                          {s.badge}
                        </span>
                      </div>
                      <h4 className="text-lg font-bold text-slate-900 mt-0.5">
                        {s.title}
                      </h4>
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    {s.step > 1 && (
                      <button
                        onClick={() => handleStepSelect(s.step - 1)}
                        className="px-3.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        Kembali
                      </button>
                    )}
                    {s.step < 5 ? (
                      <button
                        onClick={() => handleStepSelect(s.step + 1)}
                        className="px-4 py-1.5 rounded-lg bg-brand-primary text-white text-xs font-bold hover:bg-brand-hover transition-colors flex items-center gap-1 shadow-xs cursor-pointer"
                      >
                        <span>Lanjut ke Langkah {s.step + 1}</span>
                        <ChevronRight size={14} />
                      </button>
                    ) : (
                      <Link
                        to="/pengaturan"
                        className="px-4 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 transition-colors flex items-center gap-1 shadow-xs"
                      >
                        <span>Buka Pengaturan Sekarang</span>
                        <ArrowRight size={14} />
                      </Link>
                    )}
                  </div>
                </div>

                <p className="text-xs md:text-sm text-slate-600 leading-relaxed font-medium">
                  {s.desc}
                </p>

                {/* Instruction List */}
                <div className="bg-slate-50 rounded-xl p-5 border border-slate-200/80 space-y-3">
                  <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-2">
                    <CheckCircle2 size={16} className="text-brand-primary" />
                    Instruksi Langkah Demi Langkah:
                  </h5>

                  <ul className="space-y-2.5">
                    {s.instructions.map((inst, idx) => (
                      <li key={idx} className="flex items-start gap-3 text-xs text-slate-700 leading-relaxed">
                        <span className="w-5 h-5 rounded-full bg-white border border-slate-200 text-slate-700 font-black text-[10px] flex items-center justify-center shrink-0 mt-0.5 shadow-2xs">
                          {idx + 1}
                        </span>
                        <span>{inst}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                {/* Step specific interactive card */}
                {s.step === 1 && (
                  <div className="p-4 bg-blue-50 border border-blue-200 rounded-xl flex items-center justify-between gap-4">
                    <div className="space-y-1">
                      <span className="text-xs font-bold text-blue-900">Belum punya akun Fonnte?</span>
                      <p className="text-xs text-blue-700">Kunjungi Fonnte.com untuk pendaftaran gratis dan memulai uji coba pengiriman pesan WA.</p>
                    </div>
                    <a
                      href="https://fonnte.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-blue-600 text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-blue-700 transition-colors shrink-0 inline-flex items-center gap-1.5"
                    >
                      <span>Buka Fonnte</span>
                      <ExternalLink size={13} />
                    </a>
                  </div>
                )}

                {s.step === 4 && (
                  <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl space-y-2">
                    <div className="flex items-center gap-2 text-amber-900 font-bold text-xs">
                      <AlertCircle size={16} className="text-amber-600" />
                      <span>Keamanan API Token:</span>
                    </div>
                    <p className="text-xs text-amber-800 leading-relaxed">
                      Token API Fonnte bersifat rahasia dan memberikan akses untuk mengirim pesan melalui nomor WA Anda. Jangan bagikan token kepada pihak lain selain pengurus RT yang berwenang.
                    </p>
                  </div>
                )}

                {s.step === 5 && (
                  <div className="p-5 bg-slate-50 border border-slate-200 rounded-xl space-y-4">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Zap size={16} className="text-brand-primary" />
                        <h5 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                          Uji Coba Token Fonnte Langsung di Sini
                        </h5>
                      </div>
                      {testToken ? (
                        <span className={cn(
                          "text-[9px] font-mono px-2 py-0.5 rounded-full font-bold",
                          tokenValidation.status === 'valid' && "bg-emerald-100 text-emerald-800",
                          tokenValidation.status === 'warning' && "bg-amber-100 text-amber-800",
                          tokenValidation.status === 'error' && "bg-rose-100 text-rose-800"
                        )}>
                          {tokenValidation.status === 'valid' ? '✓ Regex Valid' : 'Regex Belum Cocok'} ({tokenValidation.charCount} Karakter)
                        </span>
                      ) : (
                        <span className="text-[10px] text-slate-400 font-bold uppercase">Tes Live Fonnte API</span>
                      )}
                    </div>

                    <div className="flex flex-col sm:flex-row gap-2">
                      <div className="relative flex-1">
                        <input
                          type="text"
                          value={testToken}
                          onPaste={handlePasteToken}
                          onChange={(e) => {
                            setTestToken(e.target.value);
                            if (testResult) setTestResult(null);
                          }}
                          placeholder="Tempelkan Fonnte API Token Anda di sini..."
                          className={cn(
                            "w-full px-4 py-2.5 bg-white border rounded-lg text-xs font-mono font-medium outline-none transition-all",
                            tokenValidation.status === 'valid'
                              ? "border-emerald-400 focus:ring-2 focus:ring-emerald-500/20 bg-emerald-50/20"
                              : tokenValidation.status === 'error'
                              ? "border-rose-400 focus:ring-2 focus:ring-rose-500/20 bg-rose-50/20"
                              : tokenValidation.status === 'warning'
                              ? "border-amber-400 focus:ring-2 focus:ring-amber-500/20 bg-amber-50/20"
                              : "border-slate-200 focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary"
                          )}
                        />
                        {testToken && (
                          <button
                            type="button"
                            onClick={() => {
                              setTestToken('');
                              if (testResult) setTestResult(null);
                            }}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1"
                            title="Hapus token"
                          >
                            <XCircle size={14} />
                          </button>
                        )}
                      </div>
                      <button
                        onClick={handleTestToken}
                        disabled={testing}
                        className="px-5 py-2.5 bg-brand-primary text-white rounded-lg text-xs font-bold uppercase tracking-wider hover:bg-brand-hover transition-colors disabled:opacity-50 shrink-0 inline-flex items-center justify-center gap-2"
                      >
                        {testing ? (
                          <>
                            <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                            <span>Menguji...</span>
                          </>
                        ) : (
                          <>
                            <Zap size={14} />
                            <span>Tes Koneksi</span>
                          </>
                        )}
                      </button>
                    </div>

                    {/* Instant Regex Validation Warning & Feedback */}
                    {testToken && (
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
                                  setTestToken(tokenValidation.sanitized);
                                  if (testResult) setTestResult(null);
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
                    )}

                    {/* Visual Feedback: Green check or Red Cross */}
                    {testResult && (
                      <motion.div
                        initial={{ opacity: 0, y: 5 }}
                        animate={{ opacity: 1, y: 0 }}
                        className={cn(
                          "p-4 rounded-xl border flex items-start gap-3 text-xs transition-all",
                          testResult.status === 'success'
                            ? "bg-emerald-50/90 border-emerald-300 text-emerald-900"
                            : "bg-rose-50/90 border-rose-300 text-rose-900"
                        )}
                      >
                        {testResult.status === 'success' ? (
                          <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
                        ) : (
                          <XCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
                        )}
                        <div className="space-y-1">
                          <p className="font-bold">
                            {testResult.status === 'success' ? '✓ Koneksi Berhasil!' : '✗ Koneksi Gagal!'}
                          </p>
                          <p className="leading-relaxed text-[11px]">
                            {testResult.message}
                          </p>
                          {testResult.status === 'success' && (
                            <div className="pt-2 flex items-center gap-2 flex-wrap">
                              {tokenSaved ? (
                                <div className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-700 text-white rounded-lg text-xs font-bold shadow-xs">
                                  <Check size={14} className="stroke-[3]" />
                                  <span>✓ Token Berhasil Disimpan ke Sistem!</span>
                                </div>
                              ) : (
                                <button
                                  onClick={handleAutoSaveToken}
                                  disabled={savingToken}
                                  className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer disabled:opacity-50"
                                  title="Simpan token ini langsung ke database tanpa perlu mengetik manual di menu Pengaturan"
                                >
                                  {savingToken ? (
                                    <>
                                      <div className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin"></div>
                                      <span>Menyimpan ke Database...</span>
                                    </>
                                  ) : (
                                    <>
                                      <ShieldCheck size={14} />
                                      <span>Simpan Otomatis ke Database Sistem</span>
                                    </>
                                  )}
                                </button>
                              )}
                              
                              <Link
                                to="/pengaturan"
                                className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-white border border-emerald-300 text-emerald-800 rounded-lg text-xs font-bold hover:bg-emerald-50 transition-colors"
                              >
                                <span>Buka Pengaturan</span>
                                <ArrowRight size={12} />
                              </Link>
                            </div>
                          )}
                        </div>
                      </motion.div>
                    )}
                  </div>
                )}
              </motion.div>
            );
          })}
        </AnimatePresence>
      </div>

      {/* Footer Info Box */}
      <div className="p-4 bg-slate-50/70 border-t border-slate-100 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs text-slate-500">
        <div className="flex items-center gap-2">
          <HelpCircle size={15} className="text-slate-400" />
          <span>Butuh bantuan lebih lanjut? Konsultasikan di dokumentasi resmi Fonnte di <a href="https://fonnte.com" target="_blank" rel="noopener noreferrer" className="text-brand-primary font-bold hover:underline">docs.fonnte.com</a></span>
        </div>
        <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
          Sistem Administrasi RT • WhatsApp API Gateway
        </span>
      </div>
    </div>
  );
}
