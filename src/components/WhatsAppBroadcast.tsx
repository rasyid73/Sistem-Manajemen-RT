import React, { useState, useEffect, useMemo, useRef } from 'react';
import { 
  Send, 
  Users, 
  Filter, 
  CheckSquare, 
  Square, 
  Search, 
  MessageSquare, 
  Sparkles, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  Smartphone,
  Info,
  Calendar,
  Layers,
  ChevronRight,
  ShieldAlert,
  Loader2,
  Phone,
  Video,
  MoreVertical,
  CheckCheck,
  Smile,
  Paperclip,
  Mic,
  ArrowLeft,
  Eye,
  Tag,
  Wifi,
  Laptop,
  ExternalLink,
  X,
  Check
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { Warga, User, Setting } from '../types';
import { api } from '../services/api';
import { 
  formatIndonesianPhone, 
  isValidIndonesianPhone, 
  openWhatsAppWeb, 
  isMobileOrTablet, 
  getWhatsAppTargetLabel,
  formatPhoneDisplay 
} from '../utils/phoneHelper';
import { getTimeBasedGreeting } from '../utils/whatsappGreeting';
import { cn } from '../lib/utils';

interface WhatsAppBroadcastProps {
  user: User;
  initialDraft?: string;
  onBroadcastSuccess?: () => void;
}

const TEMPLATE_PRESETS = [
  {
    title: 'Kerja Bakti Lingkungan',
    tag: 'Kebersihan',
    kegiatan: 'Kerja Bakti Bersih Lingkungan',
    text: `*PEMBERITAHUAN {kegiatan} WARGA RT {rt} / RW {rw}*\n\n` +
          `{sapaan_waktu} Bapak/Ibu *{nama}*,\n\n` +
          `Dalam rangka menjaga kebersihan, kesehatan, dan kenyamanan lingkungan bersama, Pengurus RT mengundang seluruh warga untuk mengikuti *{kegiatan}* yang akan dilaksanakan pada:\n\n` +
          `🗓 *Hari / Tanggal:* Minggu ini ({tanggal})\n` +
          `⏰ *Pukul:* {jam_kegiatan}\n` +
          `📍 *Titik Kumpul:* {lokasi}\n` +
          `🧹 *Agenda:* Pembersihan drainase dan pemotongan rumput liar.\n\n` +
          `Diharapkan membawa peralatan kebersihan masing-masing. Partisipasi Bapak/Ibu *{nama}* sangat berarti bagi keasrian lingkungan kita.\n\n` +
          `_Salam Hangat,_\n` +
          `*Pengurus RT {rt} / RW {rw}*`
  },
  {
    title: 'Pengingat Iuran Kas RT',
    tag: 'Keuangan',
    kegiatan: 'Pembayaran Iuran Kas RT',
    text: `*PENGINGAT IURAN KAS WARGA RT {rt} / RW {rw}*\n\n` +
          `Halo Bapak/Ibu *{nama}*,\n\n` +
          `Semoga senantiasa dalam keadaan sehat dan berkah. Kami dari Bendahara RT mengingatkan pembayaran iuran kas dan kebersihan RT untuk periode *{bulan}*:\n\n` +
          `• *Total Tagihan Iuran:* {nominal}\n` +
          `• *Batas Pembayaran:* Tanggal 10 setiap bulan\n\n` +
          `Pembayaran dapat diserahkan langsung kepada Bendahara RT atau ditransfer melalui:\n` +
          `💳 *{rekening}*\n\n` +
          `_Terima kasih atas kepedulian dan partisipasi aktif Bapak/Ibu *{nama}* demi lingkungan RT yang nyaman._\n\n` +
          `*Bendahara RT {rt} / RW {rw}*`
  },
  {
    title: 'Undangan Pertemuan Warga',
    tag: 'Rapat',
    kegiatan: 'Musyawarah Warga RT',
    text: `*UNDANGAN {kegiatan} RT {rt} / RW {rw}*\n\n` +
          `Kepada Yth. Bapak/Ibu *{nama}*,\n\n` +
          `Dengan hormat,\n` +
          `Mengharap kehadiran Bapak/Ibu warga RT {rt} pada pertemuan rutin bulanan yang akan dilaksanakan pada:\n\n` +
          `🗓 *Hari / Tanggal:* Malam Minggu ini ({tanggal})\n` +
          `⏰ *Pukul:* {jam_kegiatan}\n` +
          `📍 *Tempat:* {lokasi}\n` +
          `📋 *Agenda:* Evaluasi keamanan lingkungan dan rencana kegiatan warga.\n\n` +
          `Mengingat pentingnya agenda tersebut, dimohon hadir tepat waktu. Atas perhatian dan kehadiran Bapak/Ibu *{nama}* kami ucapkan terima kasih.\n\n` +
          `_Wassalamu'alaikum Wr. Wb._\n` +
          `*Ketua & Pengurus RT {rt}*`
  },
  {
    title: 'Pengumuman Keamanan & Ronda',
    tag: 'Keamanan',
    kegiatan: 'Jadwal Ronda Malam',
    text: `*HIMBAUAN KEAMANAN & {kegiatan} RT {rt} / RW {rw}*\n\n` +
          `Kepada Yth. Warga RT {rt} / RW {rw},\nBapak/Ibu *{nama}*,\n\n` +
          `Demi meningkatkan ketertiban dan keamanan lingkungan, kami menghimbau seluruh warga:\n` +
          `1. Memastikan pintu pagar dan rumah terkunci saat malam hari atau bepergian.\n` +
          `2. Memarkir kendaraan di dalam pagar dan menggunakan kunci ganda.\n` +
          `3. Bagi petugas ronda malam, mohon hadir sesuai jadwal giliran di Pos Kamling ({lokasi}).\n` +
          `4. Laporkan segera ke pengurus RT jika ada orang asing yang mencurigakan (Kontak: {kontak_pengurus}).\n\n` +
          `Mari bersama kita jaga lingkungan yang aman dan nyaman.\n\n` +
          `_Koordinator Keamanan RT {rt}_`
  }
];

export default function WhatsAppBroadcast({ user, initialDraft, onBroadcastSuccess }: WhatsAppBroadcastProps) {
  const [wargaList, setWargaList] = useState<Warga[]>([]);
  const [loadingWarga, setLoadingWarga] = useState(true);

  const [searchQuery, setSearchQuery] = useState<string>('');

  // Selection
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());

  // Composer
  const [messageTitle, setMessageTitle] = useState<string>('Pengumuman Warga RT');
  const [namaKegiatan, setNamaKegiatan] = useState<string>('Kerja Bakti Bersih Lingkungan');
  const [previewTargetId, setPreviewTargetId] = useState<string>('');
  const [messageContent, setMessageContent] = useState<string>(initialDraft || TEMPLATE_PRESETS[0].text);
  const [isConfirmModalOpen, setIsConfirmModalOpen] = useState(false);
  const [isManualModalOpen, setIsManualModalOpen] = useState(false);
  const [manualSentIds, setManualSentIds] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);
  const [sendResult, setSendResult] = useState<{ success: boolean; message: string } | null>(null);

  useEffect(() => {
    if (initialDraft && initialDraft.trim()) {
      setMessageContent(initialDraft);
    }
  }, [initialDraft]);

  // Dynamic Variables Parameters
  const [nominalIuran, setNominalIuran] = useState<string>('Rp 50.000');
  const [periodeIuran, setPeriodeIuran] = useState<string>(() => {
    try {
      return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());
    } catch {
      return 'Bulan Ini';
    }
  });
  const [lokasiKegiatan, setLokasiKegiatan] = useState<string>('Balai Pertemuan RT');
  const [jamKegiatan, setJamKegiatan] = useState<string>('08.00 WIB s/d selesai');
  const [rekeningRT, setRekeningRT] = useState<string>('');
  const [kontakPengurus, setKontakPengurus] = useState<string>('');
  const [defaultRT, setDefaultRT] = useState<string>('004');
  const [defaultRW, setDefaultRW] = useState<string>('003');
  const [waSettings, setWaSettings] = useState<Partial<Setting> | null>(null);
  const [wargaError, setWargaError] = useState<string | null>(null);
  const [showVariableParams, setShowVariableParams] = useState<boolean>(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Load warga & settings data
  useEffect(() => {
    async function loadData() {
      try {
        setLoadingWarga(true);
        setWargaError(null);
        const [res, settingsRes] = await Promise.all([
          api.fetch('getWarga'),
          api.fetch('getSettings').catch(() => [])
        ]);

        if (Array.isArray(settingsRes) && settingsRes[0]) {
          const s = settingsRes[0];
          setWaSettings(s);
          if (s.RT) setDefaultRT(String(s.RT));
          if (s.RW) setDefaultRW(String(s.RW));
          if (s.REKENING_RT) setRekeningRT(String(s.REKENING_RT));
          const kontakStr = s.HP_KETUA_RT || s.NOMOR_HP || s.HP_BENDAHARA || '';
          const ketuaLabel = s.KETUA_RT ? `Ketua RT (${s.KETUA_RT})` : 'Pengurus RT';
          if (kontakStr) setKontakPengurus(`${kontakStr} (${ketuaLabel})`);
          const tarifVals = Object.values(s.TARIF_IURAN || {}).filter((n: any) => Number(n) > 0) as number[];
          if (tarifVals.length > 0) {
            const total = tarifVals.reduce((a, b) => a + Number(b), 0);
            setNominalIuran(`Rp ${total.toLocaleString('id-ID')}`);
          }
        }

        const list: Warga[] = Array.isArray(res) ? res : [];
        setWargaList(list);

        // Pre-select all matching active citizens with phone numbers
        const initialSelected = new Set<string>();
        list.forEach(w => {
          if (!w) return;
          const ket = String(w.KETERANGAN ?? '').toLowerCase();
          const st = String(w.STATUS_WARGA ?? '').toLowerCase();
          const isMeninggal = ket.includes('meninggal') || st.includes('meninggal');
          const hasPhone = isValidIndonesianPhone(w.HP_WHATSAPP || (w as any).HP);
          const id = String(w.ID_WARGA || w.NIK || '');
          if (!isMeninggal && hasPhone && id) {
            initialSelected.add(id);
          }
        });
        setSelectedIds(initialSelected);
      } catch (e: any) {
        console.error('Failed to load warga:', e);
        setWargaError(e?.message || 'Gagal memuat daftar warga dari server.');
      } finally {
        setLoadingWarga(false);
      }
    }
    loadData();
  }, []);

  // Valid phone list auto-detected without manual RT/RW filter UI

  // Filtered residents list: Otomatis seluruh warga dengan nomor WhatsApp valid dan bukan almarhum
  const filteredWarga = useMemo(() => {
    return wargaList.filter(w => {
      if (!w) return false;

      // Exclude Meninggal Dunia
      const ket = String(w.KETERANGAN ?? '').toLowerCase();
      const st = String(w.STATUS_WARGA ?? '').toLowerCase();
      if (ket.includes('meninggal') || st.includes('meninggal')) return false;

      // Otomatis hanya nomor WhatsApp valid
      const phone = w.HP_WHATSAPP || (w as any).HP;
      const hasValidPhone = isValidIndonesianPhone(phone);
      if (!hasValidPhone) return false;

      // Search Query (opsional untuk pencarian cepat nama/NIK)
      if (searchQuery.trim()) {
        const q = searchQuery.toLowerCase();
        const nama = String(w.NAMA_LENGKAP ?? '').toLowerCase();
        const nik = String(w.NIK ?? '').toLowerCase();
        const noHp = String(phone ?? '').toLowerCase();
        if (!nama.includes(q) && !nik.includes(q) && !noHp.includes(q)) return false;
      }

      return true;
    });
  }, [wargaList, searchQuery]);

  // Selected citizens that match current filtered list
  const selectedEligibleWarga = useMemo(() => {
    return filteredWarga.filter(w => {
      const id = String(w.ID_WARGA || w.NIK || '');
      const phone = w.HP_WHATSAPP || (w as any).HP;
      return id && selectedIds.has(id) && isValidIndonesianPhone(phone);
    });
  }, [filteredWarga, selectedIds]);

  // Selection handlers
  const handleToggleSelectAll = () => {
    const next = new Set(selectedIds);
    const allFilteredSelected = filteredWarga.every(w => {
      const id = String(w.ID_WARGA || w.NIK || '');
      return id && next.has(id);
    });

    if (allFilteredSelected) {
      // Unselect all currently filtered
      filteredWarga.forEach(w => {
        const id = String(w.ID_WARGA || w.NIK || '');
        if (id) next.delete(id);
      });
    } else {
      // Select all currently filtered with valid phone
      filteredWarga.forEach(w => {
        const phone = w.HP_WHATSAPP || (w as any).HP;
        const id = String(w.ID_WARGA || w.NIK || '');
        if (id && isValidIndonesianPhone(phone)) {
          next.add(id);
        }
      });
    }
    setSelectedIds(next);
  };

  const handleToggleSingle = (w: Warga) => {
    const id = String(w.ID_WARGA || w.NIK || '');
    if (!id) return;
    const next = new Set(selectedIds);
    if (next.has(id)) {
      next.delete(id);
    } else {
      next.add(id);
    }
    setSelectedIds(next);
  };

  const handleSelectOnlyKepalaKeluarga = () => {
    const next = new Set<string>();
    filteredWarga.forEach(w => {
      const hub = String(w.HUBUNGAN_KELUARGA ?? '').toLowerCase();
      const phone = w.HP_WHATSAPP || (w as any).HP;
      const id = String(w.ID_WARGA || w.NIK || '');
      if (id && hub.includes('kepala') && isValidIndonesianPhone(phone)) {
        next.add(id);
      }
    });
    setSelectedIds(next);
  };

  const handleInsertTag = (tag: string) => {
    const textarea = textareaRef.current;
    if (textarea) {
      const start = textarea.selectionStart ?? messageContent.length;
      const end = textarea.selectionEnd ?? messageContent.length;
      const before = messageContent.substring(0, start);
      const after = messageContent.substring(end);
      
      const padLeft = (before.length > 0 && !before.endsWith(' ') && !before.endsWith('\n')) ? ' ' : '';
      const padRight = (after.length > 0 && !after.startsWith(' ') && !after.startsWith('\n')) ? ' ' : '';
      
      const newText = before + padLeft + tag + padRight + after;
      setMessageContent(newText);
      
      const newCursorPos = start + padLeft.length + tag.length + padRight.length;
      setTimeout(() => {
        if (textareaRef.current) {
          textareaRef.current.focus();
          textareaRef.current.setSelectionRange(newCursorPos, newCursorPos);
        }
      }, 30);
    } else {
      setMessageContent(prev => prev + ` ${tag} `);
    }
  };

  const getPersonalizedMessageForWarga = (w: Partial<Warga>) => {
    const name = String(w.NAMA_LENGKAP || 'Warga RT');
    const rt = String(w.RT || defaultRT || '004');
    const rw = String(w.RW || defaultRW || '003');
    const alamat = String(w.ALAMAT || `RT ${rt} / RW ${rw}`);
    const statusWarga = String(w.STATUS_WARGA || 'Asli');
    const rawNik = String(w.NIK || '');
    const maskedNik = rawNik.length >= 8 
      ? rawNik.substring(0, 4) + '********' + rawNik.substring(rawNik.length - 4) 
      : rawNik || '-';

    let todayStr = '';
    try {
      todayStr = new Intl.DateTimeFormat('id-ID', { dateStyle: 'full' }).format(new Date());
    } catch {
      todayStr = new Date().toLocaleDateString('id-ID');
    }

    const kegiatan = namaKegiatan.trim() || messageTitle.trim() || 'Kegiatan Warga RT';
    const nominal = nominalIuran.trim() || 'Rp 40.000';
    const periode = periodeIuran.trim() || 'Bulan Ini';
    const lokasi = lokasiKegiatan.trim() || 'Balai Pertemuan RT';
    const jam = jamKegiatan.trim() || '08.00 WIB s/d selesai';
    const rekening = rekeningRT.trim() || 'Hubungi Bendahara RT';
    const kontak = kontakPengurus.trim() || 'Pengurus RT';
    const sapaanWaktu =
      waSettings?.WA_AUTO_GREETING_ENABLED === false
        ? 'Halo'
        : getTimeBasedGreeting(waSettings);

    return messageContent
      .replace(/{sapaan_waktu}/gi, () => sapaanWaktu)
      .replace(/{sapaan}/gi, () => sapaanWaktu)
      .replace(/{nama_warga}/gi, () => name)
      .replace(/{nama}/gi, () => name)
      .replace(/{nominal_iuran}/gi, () => nominal)
      .replace(/{nominal}/gi, () => nominal)
      .replace(/{periode_iuran}/gi, () => periode)
      .replace(/{bulan}/gi, () => periode)
      .replace(/{nama_kegiatan}/gi, () => kegiatan)
      .replace(/{kegiatan}/gi, () => kegiatan)
      .replace(/{tanggal}/gi, () => todayStr)
      .replace(/{jam_kegiatan}/gi, () => jam)
      .replace(/{waktu}/gi, () => jam)
      .replace(/{lokasi}/gi, () => lokasi)
      .replace(/{rekening_rt}/gi, () => rekening)
      .replace(/{rekening}/gi, () => rekening)
      .replace(/{kontak_pengurus}/gi, () => kontak)
      .replace(/{rt}/gi, () => rt)
      .replace(/{rw}/gi, () => rw)
      .replace(/{alamat}/gi, () => alamat)
      .replace(/{status_warga}/gi, () => statusWarga)
      .replace(/{nik}/gi, () => maskedNik);
  };

  const handleSendSingleViaWeb = (w: Warga) => {
    const rawPhone = w.HP_WHATSAPP || (w as any).HP || '';
    if (!rawPhone) {
      setSendResult({ success: false, message: `Warga ${w.NAMA_LENGKAP || ''} tidak memiliki nomor WhatsApp.` });
      return;
    }
    const text = getPersonalizedMessageForWarga(w);
    openWhatsAppWeb(rawPhone, text);

    const id = String(w.ID_WARGA || w.NIK || '');
    if (id) {
      setManualSentIds(prev => new Set(prev).add(id));
    }
  };

  // Broadcast Submission via Fonnte
  const handleSendBroadcast = async () => {
    if (selectedEligibleWarga.length === 0) return;
    if (!messageContent.trim()) return;

    setSending(true);
    setSendResult(null);

    try {
      const itemsToQueue = selectedEligibleWarga.map(w => {
        const phone = formatIndonesianPhone(w.HP_WHATSAPP || (w as any).HP);
        const name = String(w.NAMA_LENGKAP || 'Warga RT');
        const personalizedMsg = getPersonalizedMessageForWarga(w);

        return {
          target: phone,
          recipientName: name,
          message: personalizedMsg,
          type: 'broadcast'
        };
      });

      const res = await api.enqueueWhatsAppMessages(itemsToQueue);
      if (res.success) {
        setSendResult({
          success: true,
          message: `Berhasil! ${res.count || itemsToQueue.length} pesan broadcast telah dijadwalkan ke antrean background dengan proteksi Auto-Retry.`
        });
        setIsConfirmModalOpen(false);
        if (onBroadcastSuccess) {
          setTimeout(onBroadcastSuccess, 1200);
        }
      } else {
        setSendResult({
          success: false,
          message: res.message || 'Gagal menjadwalkan broadcast.'
        });
      }
    } catch (err: any) {
      setSendResult({
        success: false,
        message: err.message || 'Terjadi kesalahan sistem saat mengirim pesan.'
      });
    } finally {
      setSending(false);
    }
  };

  // Sample recipient for live preview bubble
  const sampleRecipient = useMemo(() => {
    if (previewTargetId) {
      const found = wargaList.find(w => String(w.ID_WARGA || w.NIK) === previewTargetId);
      if (found) return found;
    }
    return selectedEligibleWarga[0] || filteredWarga[0] || {
      NAMA_LENGKAP: 'Bpk. Ahmad Fauzi',
      RT: '04',
      RW: '03'
    };
  }, [previewTargetId, selectedEligibleWarga, filteredWarga, wargaList]);

  const previewMessage = useMemo(() => {
    return getPersonalizedMessageForWarga(sampleRecipient);
  }, [messageContent, sampleRecipient, namaKegiatan, messageTitle, nominalIuran, periodeIuran, lokasiKegiatan, jamKegiatan, rekeningRT, kontakPengurus, waSettings]);

  return (
    <div className="space-y-6">
      {wargaError && (
        <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex items-center gap-2 font-medium">
          <AlertCircle size={16} className="text-rose-600 shrink-0" />
          <span>{wargaError}</span>
        </div>
      )}

      {/* SUCCESS / ERROR BANNER */}
      <AnimatePresence>
        {sendResult && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={cn(
              "p-4 rounded-xl border flex items-start gap-3 shadow-xs",
              sendResult.success 
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            )}
          >
            {sendResult.success ? (
              <CheckCircle2 size={20} className="text-emerald-600 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle size={20} className="text-rose-600 shrink-0 mt-0.5" />
            )}
            <div className="flex-1 text-xs">
              <p className="font-bold">{sendResult.success ? 'Pengiriman Berhasil Dijadwalkan' : 'Pengiriman Gagal'}</p>
              <p className="mt-0.5">{sendResult.message}</p>
            </div>
            <button
              onClick={() => setSendResult(null)}
              className="text-xs font-bold underline opacity-70 hover:opacity-100"
            >
              Tutup
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* TOP STATS & GUIDANCE */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
            <Users size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Total Warga Terpilih</p>
            <p className="text-2xl font-black text-slate-800 tracking-tight">
              {selectedEligibleWarga.length} <span className="text-xs font-semibold text-slate-400">/ {filteredWarga.length} Warga</span>
            </p>
            <p className="text-[11px] text-emerald-600 font-medium mt-0.5">
              Semua memiliki nomor WhatsApp valid
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-blue-50 text-blue-600 border border-blue-100 flex items-center justify-center shrink-0">
            <Clock size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Proteksi Pengiriman</p>
            <p className="text-base font-bold text-slate-800 tracking-tight">
              Background Auto-Retry
            </p>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              3x pengulangan otomatis jika pesan error
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-xs flex items-center gap-4">
          <div className="w-12 h-12 rounded-xl bg-purple-50 text-purple-600 border border-purple-100 flex items-center justify-center shrink-0">
            <Sparkles size={24} />
          </div>
          <div>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">Format Pesan Dinamis</p>
            <p className="text-base font-bold text-slate-800 tracking-tight">
              Personalisasi Nama & RT
            </p>
            <p className="text-[11px] text-slate-500 font-medium mt-0.5">
              Tag variabel otomatis diganti per warga
            </p>
          </div>
        </div>
      </div>

      {/* MAIN TWO-COLUMN WORKBENCH */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* LEFT COLUMN: CITIZEN SELECTOR (7 cols) - Otomatis seluruh nomor WA valid */}
        <div className="lg:col-span-7 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            {/* Header: Sasaran Otomatis Nomor WA Valid */}
            <div className="p-4 border-b border-slate-100 bg-slate-50/50 space-y-3">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-100 text-emerald-700 flex items-center justify-center font-bold">
                    <Smartphone size={16} />
                  </div>
                  <div>
                    <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                      Sasaran Broadcast Warga (Otomatis Nomor WA Valid)
                    </h3>
                    <p className="text-[10px] text-emerald-700 font-semibold mt-0.5">
                      Semua warga dengan nomor WhatsApp valid otomatis siap menerima pesan
                    </p>
                  </div>
                </div>
                <span className="text-[11px] font-bold text-slate-700 bg-white border border-slate-200 px-2.5 py-1 rounded-lg self-start sm:self-auto font-mono">
                  {filteredWarga.length} nomor aktif
                </span>
              </div>

              {/* Quick Search Input */}
              <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input
                  type="text"
                  placeholder="Cari nama warga / NIK / nomor HP WhatsApp..."
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  className="w-full pl-8 pr-3 py-2 bg-white border border-slate-200 rounded-lg text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-primary/20 text-slate-800"
                />
              </div>
            </div>

            {/* Selection Toolbar */}
            <div className="p-3 bg-slate-100/70 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleToggleSelectAll}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 text-[11px]"
                >
                  {filteredWarga.length > 0 && filteredWarga.every(w => selectedIds.has(w.ID_WARGA || w.NIK)) ? (
                    <>
                      <CheckSquare size={14} className="text-brand-primary" />
                      <span>Batalkan Semua</span>
                    </>
                  ) : (
                    <>
                      <Square size={14} className="text-slate-400" />
                      <span>Pilih Semua Terlihat</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleSelectOnlyKepalaKeluarga}
                  className="px-2.5 py-1 bg-white border border-slate-200 rounded font-bold text-slate-700 hover:bg-slate-50 flex items-center gap-1.5 text-[11px]"
                  title="Pilih hanya warga dengan status Kepala Keluarga"
                >
                  <Users size={14} className="text-blue-600" />
                  <span>Hanya Kepala Keluarga</span>
                </button>
              </div>

              <div className="text-[11px] font-bold text-slate-700">
                <span className="text-brand-primary">{selectedEligibleWarga.length}</span> warga terpilih untuk kirim
              </div>
            </div>

            {/* Recipient Table List */}
            <div className="max-h-[380px] overflow-y-auto divide-y divide-slate-100">
              {loadingWarga ? (
                <div className="py-12 flex flex-col items-center justify-center text-slate-400">
                  <Loader2 size={24} className="animate-spin text-brand-primary mb-2" />
                  <p className="text-xs">Memuat data kependudukan warga...</p>
                </div>
              ) : filteredWarga.length === 0 ? (
                <div className="py-12 text-center text-slate-400">
                  <Users size={32} className="mx-auto mb-2 opacity-40" />
                  <p className="text-xs font-semibold text-slate-600">Tidak ada data warga yang cocok dengan filter</p>
                  <p className="text-[11px] text-slate-400 mt-0.5">Silakan sesuaikan filter RT, RW, atau kata kunci pencarian</p>
                </div>
              ) : (
                filteredWarga.map((w, index) => {
                  const id = String(w.ID_WARGA || w.NIK || `warga-${index}`);
                  const isSelected = selectedIds.has(id);
                  const rawPhone = w.HP_WHATSAPP || (w as any).HP || '';
                  const isValid = isValidIndonesianPhone(rawPhone);
                  const formattedPhone = formatIndonesianPhone(rawPhone);
                  const isPendatang = String(w.STATUS_WARGA ?? '').toLowerCase() === 'pendatang';
                  const isKepala = String(w.HUBUNGAN_KELUARGA ?? '').toLowerCase().includes('kepala');

                  return (
                    <div
                      key={id}
                      onClick={() => isValid && handleToggleSingle(w)}
                      className={cn(
                        "p-3 flex items-center justify-between gap-3 transition-colors select-none",
                        isValid ? "cursor-pointer hover:bg-slate-50/80" : "opacity-50 cursor-not-allowed bg-slate-50/40",
                        isSelected && isValid && "bg-brand-primary/5"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <input
                          type="checkbox"
                          checked={isSelected && isValid}
                          disabled={!isValid}
                          onChange={() => {}} // handled by parent div click
                          className="rounded text-brand-primary focus:ring-brand-primary/20 w-4 h-4 shrink-0"
                        />
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <p className="text-xs font-bold text-slate-800 truncate">{w.NAMA_LENGKAP}</p>
                            <span className={cn(
                              "text-[9px] font-black uppercase px-1.5 py-0.5 rounded tracking-wider",
                              isPendatang ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"
                            )}>
                              {w.STATUS_WARGA || 'Asli'}
                            </span>
                            {isKepala && (
                              <span className="text-[9px] font-bold bg-blue-50 text-blue-700 px-1.5 py-0.5 rounded border border-blue-100">
                                Kepala Keluarga
                              </span>
                            )}
                          </div>
                          <p className="text-[10px] text-slate-400 mt-0.5">
                            RT {w.RT || '-'} / RW {w.RW || '-'} • NIK: {w.NIK || '-'}
                          </p>
                        </div>
                      </div>

                      <div className="text-right shrink-0 flex items-center gap-2">
                        {isValid ? (
                          <>
                            <div className="inline-flex items-center gap-1.5 px-2 py-1 bg-emerald-50 text-emerald-700 border border-emerald-200/60 rounded text-[11px] font-mono font-medium">
                              <Smartphone size={12} className="text-emerald-500" />
                              <span>+{formattedPhone}</span>
                            </div>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleSendSingleViaWeb(w);
                              }}
                              className={cn(
                                "inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-[10px] font-bold transition-all shadow-2xs cursor-pointer active:scale-95",
                                manualSentIds.has(id)
                                  ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                  : "bg-emerald-600 hover:bg-emerald-700 text-white"
                              )}
                              title={isMobileOrTablet() ? "Buka di Aplikasi WhatsApp" : "Buka di WhatsApp Web"}
                            >
                              {manualSentIds.has(id) ? (
                                <>
                                  <Check size={11} className="text-emerald-700" />
                                  <span>Terkirim</span>
                                </>
                              ) : (
                                <>
                                  <MessageSquare size={11} />
                                  <span>Kirim WA</span>
                                </>
                              )}
                            </button>
                          </>
                        ) : (
                          <span className="text-[10px] text-rose-500 italic bg-rose-50 px-2 py-0.5 rounded border border-rose-100">
                            {rawPhone ? 'Nomor Tidak Valid' : 'Belum Ada No. WA'}
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          </div>
        </div>

        {/* RIGHT COLUMN: MESSAGE COMPOSER & PREVIEW (5 cols) */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <MessageSquare size={16} className="text-brand-primary" />
                <h3 className="text-xs font-black uppercase tracking-wider text-slate-800">
                  Susun Pesan Broadcast
                </h3>
              </div>
              <span className="text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                Gateway Fonnte
              </span>
            </div>

            {/* Template Presets Chooser */}
            <div>
              <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">
                Pilih Template Cepat:
              </label>
              <div className="flex flex-wrap gap-1.5">
                {TEMPLATE_PRESETS.map((tmpl, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => {
                      setMessageTitle(tmpl.title);
                      if (tmpl.kegiatan) setNamaKegiatan(tmpl.kegiatan);
                      setMessageContent(tmpl.text);
                    }}
                    className={cn(
                      "px-2.5 py-1 rounded-md text-[11px] font-bold transition-colors border",
                      messageTitle === tmpl.title
                        ? "bg-brand-primary text-white border-brand-primary"
                        : "bg-slate-50 text-slate-600 hover:bg-slate-100 border-slate-200"
                    )}
                  >
                    {tmpl.title}
                  </button>
                ))}
              </div>
            </div>

            {/* Dynamic Variables Selector (Dropdown & Quick Tags) */}
            <div className="bg-slate-50/80 p-3 rounded-xl border border-slate-200 space-y-2.5">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                  <Tag size={13} className="text-brand-primary" />
                  <span>Sistem Variabel Dinamis Pesan</span>
                </label>
                <span className="text-[10px] text-brand-primary font-bold">
                  Pilih untuk menyisipkan ke kursor
                </span>
              </div>

              {/* Dropdown Selector */}
              <div className="relative">
                <select
                  id="dropdown-dynamic-variable"
                  value=""
                  onChange={(e) => {
                    if (e.target.value) {
                      handleInsertTag(e.target.value);
                    }
                  }}
                  className="w-full text-xs font-bold bg-white border-2 border-brand-primary/40 hover:border-brand-primary text-slate-800 rounded-xl px-3 py-2.5 shadow-2xs focus:outline-none focus:ring-2 focus:ring-brand-primary/30 transition-all cursor-pointer"
                >
                  <option value="">➕ Pilih Variabel Dinamis dari Dropdown...</option>
                  <optgroup label="👤 Data Warga Penerima">
                    <option value="{sapaan_waktu}">&#123;sapaan_waktu&#125; — Sapaan Otomatis Pagi/Siang/Sore/Malam (WIB)</option>
                    <option value="{nama_warga}">&#123;nama_warga&#125; — Nama Lengkap Warga (cth: Bpk. Ahmad Fauzi)</option>
                    <option value="{rt}">&#123;rt&#125; — Nomor RT Warga (cth: 04)</option>
                    <option value="{rw}">&#123;rw&#125; — Nomor RW Warga (cth: 03)</option>
                    <option value="{alamat}">&#123;alamat&#125; — Alamat Rumah Warga</option>
                    <option value="{status_warga}">&#123;status_warga&#125; — Status Kependudukan (Asli/Pendatang)</option>
                    <option value="{nik}">&#123;nik&#125; — NIK Warga (Disamarkan)</option>
                  </optgroup>
                  <optgroup label="💰 Keuangan & Iuran Kas">
                    <option value="{nominal_iuran}">&#123;nominal_iuran&#125; — Nominal Tagihan Iuran (cth: Rp 50.000)</option>
                    <option value="{periode_iuran}">&#123;periode_iuran&#125; — Bulan / Periode Iuran (cth: September 2026)</option>
                    <option value="{rekening_rt}">&#123;rekening_rt&#125; — No. Rekening Bank Kas RT</option>
                  </optgroup>
                  <optgroup label="📅 Agenda & Kegiatan Lingkungan">
                    <option value="{nama_kegiatan}">&#123;nama_kegiatan&#125; — Judul Agenda / Kegiatan RT</option>
                    <option value="{tanggal}">&#123;tanggal&#125; — Hari & Tanggal Pelaksanaan</option>
                    <option value="{jam_kegiatan}">&#123;jam_kegiatan&#125; — Waktu / Jam Kegiatan</option>
                    <option value="{lokasi}">&#123;lokasi&#125; — Lokasi Acara / Titik Kumpul</option>
                  </optgroup>
                  <optgroup label="📞 Pengurus & Kontak">
                    <option value="{kontak_pengurus}">&#123;kontak_pengurus&#125; — No WhatsApp Kontak Pengurus</option>
                  </optgroup>
                </select>
              </div>

              {/* Variable Picker Buttons */}
              <div className="space-y-1.5 pt-0.5">
                <span className="text-[10px] font-black text-slate-500 uppercase tracking-wider block">
                  Variable Picker (Klik untuk Menyisipkan Tag Otomatis):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{sapaan_waktu}')}
                    className="px-2.5 py-1.5 bg-sky-50 text-sky-700 hover:bg-sky-100 border border-sky-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {sapaan_waktu} - Sapaan Otomatis Pagi/Siang/Sore/Malam"
                  >
                    <span className="text-sky-600 font-mono font-black">+</span> &#123;sapaan_waktu&#125;
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{nama}')}
                    className="px-2.5 py-1.5 bg-blue-50 text-blue-700 hover:bg-blue-100 border border-blue-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {nama} - Nama Lengkap Warga"
                  >
                    <span className="text-blue-600 font-mono font-black">+</span> &#123;nama&#125;
                    <span className="text-[10px] text-blue-600 font-normal hidden sm:inline">(Nama Warga)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{bulan}')}
                    className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {bulan} - Periode/Bulan Iuran"
                  >
                    <span className="text-emerald-600 font-mono font-black">+</span> &#123;bulan&#125;
                    <span className="text-[10px] text-emerald-700 font-normal hidden sm:inline">(Bulan Iuran)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{nominal}')}
                    className="px-2.5 py-1.5 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 border border-emerald-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {nominal} - Besaran Iuran Kas"
                  >
                    <span className="text-emerald-600 font-mono font-black">+</span> &#123;nominal&#125;
                    <span className="text-[10px] text-emerald-700 font-normal hidden sm:inline">(Nominal)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{tanggal}')}
                    className="px-2.5 py-1.5 bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {tanggal} - Tanggal Hari Ini / Pelaksanaan"
                  >
                    <span className="text-teal-600 font-mono font-black">+</span> &#123;tanggal&#125;
                    <span className="text-[10px] text-teal-700 font-normal hidden sm:inline">(Tanggal)</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{kegiatan}')}
                    className="px-2.5 py-1.5 bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {kegiatan} - Judul Agenda/Kegiatan"
                  >
                    <span className="text-amber-600 font-mono font-black">+</span> &#123;kegiatan&#125;
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{lokasi}')}
                    className="px-2.5 py-1.5 bg-slate-50 text-slate-700 hover:bg-slate-100 border border-slate-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {lokasi} - Titik Kumpul / Tempat"
                  >
                    <span className="text-slate-500 font-mono font-black">+</span> &#123;lokasi&#125;
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{rekening}')}
                    className="px-2.5 py-1.5 bg-indigo-50 text-indigo-800 hover:bg-indigo-100 border border-indigo-300 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {rekening} - No Rekening RT"
                  >
                    <span className="text-indigo-600 font-mono font-black">+</span> &#123;rekening&#125;
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{rt}')}
                    className="px-2.5 py-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {rt} - Nomor RT Warga"
                  >
                    <span className="text-purple-600 font-mono font-black">+</span> &#123;rt&#125;
                  </button>
                  <button
                    type="button"
                    onClick={() => handleInsertTag('{rw}')}
                    className="px-2.5 py-1.5 bg-purple-50 text-purple-700 hover:bg-purple-100 border border-purple-200 rounded-lg text-xs font-bold transition-all shadow-2xs flex items-center gap-1 active:scale-95 cursor-pointer"
                    title="Sisipkan {rw} - Nomor RW Warga"
                  >
                    <span className="text-purple-600 font-mono font-black">+</span> &#123;rw&#125;
                  </button>
                </div>
              </div>

              {/* Toggle to configure variable parameters */}
              <div className="pt-1 border-t border-slate-200/80">
                <button
                  type="button"
                  onClick={() => setShowVariableParams(prev => !prev)}
                  className="text-[11px] font-bold text-slate-700 hover:text-brand-primary flex items-center justify-between w-full py-1"
                >
                  <span className="flex items-center gap-1.5">
                    <span>⚙️</span>
                    <span>Atur Nilai Parameter Variabel ({nominalIuran}, {periodeIuran})</span>
                  </span>
                  <span className="text-[10px] text-brand-primary bg-brand-primary/10 px-2 py-0.5 rounded-full font-bold">
                    {showVariableParams ? 'Tutup Pengaturan' : 'Buka Pengaturan'}
                  </span>
                </button>

                {showVariableParams && (
                  <div className="mt-2.5 p-3 bg-white rounded-xl border border-slate-200 space-y-3 shadow-2xs">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                          Nominal Iuran (&#123;nominal_iuran&#125;)
                        </label>
                        <input
                          type="text"
                          value={nominalIuran}
                          onChange={(e) => setNominalIuran(e.target.value)}
                          placeholder="Rp 50.000"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-emerald-700 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                        <div className="flex gap-1 mt-1">
                          {['Rp 25.000', 'Rp 35.000', 'Rp 50.000', 'Rp 100.000'].map(val => (
                            <button
                              key={val}
                              type="button"
                              onClick={() => setNominalIuran(val)}
                              className="text-[9px] px-1.5 py-0.5 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded font-medium"
                            >
                              {val}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                          Periode Iuran (&#123;periode_iuran&#125;)
                        </label>
                        <input
                          type="text"
                          value={periodeIuran}
                          onChange={(e) => setPeriodeIuran(e.target.value)}
                          placeholder="Contoh: September 2026"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                          Lokasi / Tempat (&#123;lokasi&#125;)
                        </label>
                        <input
                          type="text"
                          value={lokasiKegiatan}
                          onChange={(e) => setLokasiKegiatan(e.target.value)}
                          placeholder="Balai Pertemuan RT"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>

                      <div>
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                          Jam / Waktu (&#123;jam_kegiatan&#125;)
                        </label>
                        <input
                          type="text"
                          value={jamKegiatan}
                          onChange={(e) => setJamKegiatan(e.target.value)}
                          placeholder="08.00 WIB s/d selesai"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>

                      <div className="sm:col-span-2">
                        <label className="block text-[10px] font-bold text-slate-600 uppercase mb-1">
                          No. Rekening Bank Kas RT (&#123;rekening_rt&#125;)
                        </label>
                        <input
                          type="text"
                          value={rekeningRT}
                          onChange={(e) => setRekeningRT(e.target.value)}
                          placeholder="Contoh: Bank BCA No. xxxx a.n Kas RT 04"
                          className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* Subject and Activity Inputs */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1">
                  Topik / Judul Broadcast
                </label>
                <input
                  type="text"
                  value={messageTitle}
                  onChange={(e) => setMessageTitle(e.target.value)}
                  placeholder="Contoh: Kerja Bakti Lingkungan RT"
                  className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>
              <div>
                <label className="block text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1 flex items-center justify-between">
                  <span>Nama Kegiatan (tag &#123;nama_kegiatan&#125;)</span>
                  <span className="text-amber-600 font-normal lowercase text-[9px] bg-amber-50 px-1.5 py-0.5 rounded border border-amber-200">Variabel Dinamis</span>
                </label>
                <input
                  type="text"
                  value={namaKegiatan}
                  onChange={(e) => setNamaKegiatan(e.target.value)}
                  placeholder="Contoh: Kerja Bakti Bersih Drainase"
                  className="w-full px-3 py-2 bg-amber-50/40 border border-amber-200 rounded-lg text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-amber-500/20"
                />
              </div>
            </div>

            {/* Textarea Content with ref for cursor insertion */}
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">
                  Isi Pesan WhatsApp
                </label>
                <span className="text-[10px] text-slate-400 font-medium">
                  {messageContent.length} karakter
                </span>
              </div>
              <textarea
                ref={textareaRef}
                rows={7}
                value={messageContent}
                onChange={(e) => setMessageContent(e.target.value)}
                placeholder="Tuliskan isi pesan pengumuman untuk warga..."
                className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-800 font-mono leading-relaxed focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
              />
              <p className="text-[10px] text-slate-400 mt-1">
                Tips format WA: <span className="font-mono font-bold text-slate-600">*tebal*</span>, <span className="font-mono italic text-slate-600">_miring_</span>, <span className="font-mono line-through text-slate-600">~coret~</span>
              </p>
            </div>

            {/* REAL-TIME WHATSAPP SCREEN PREVIEW CARD */}
            <div id="broadcast-preview-card" className="pt-2 space-y-2">
              <div className="flex items-center justify-between">
                <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1.5">
                  <Smartphone size={13} className="text-emerald-600" />
                  <span>Pratinjau Layar WhatsApp Warga (Real-Time)</span>
                </label>
                <span className="text-[10px] font-medium text-emerald-600 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span>
                  Live Update
                </span>
              </div>

              {/* Simulation Bar: Change Recipient */}
              <div className="bg-slate-50 p-2.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2">
                  <Eye size={13} className="text-slate-400 shrink-0" />
                  <span className="text-[11px] font-medium text-slate-600">Simulasi Penerima:</span>
                  <select
                    value={previewTargetId || String((sampleRecipient as any).ID_WARGA || (sampleRecipient as any).NIK || '')}
                    onChange={(e) => setPreviewTargetId(e.target.value)}
                    className="bg-white border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  >
                    {wargaList.slice(0, 30).map((w) => (
                      <option key={String(w.ID_WARGA || w.NIK)} value={String(w.ID_WARGA || w.NIK)}>
                        {w.NAMA_LENGKAP} (RT {w.RT || '-'})
                      </option>
                    ))}
                  </select>
                </div>

                {/* Variable Values Pill Indicator */}
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-blue-100 text-blue-800 text-[10px] font-mono">
                    &#123;nama_warga&#125; ➔ {sampleRecipient.NAMA_LENGKAP?.split(' ')[0] || 'Warga'}
                  </span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 text-[10px] font-mono">
                    &#123;nominal_iuran&#125; ➔ {nominalIuran}
                  </span>
                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 text-[10px] font-mono">
                    &#123;nama_kegiatan&#125; ➔ {namaKegiatan.slice(0, 15) || 'Kegiatan'}
                  </span>
                </div>
              </div>

              {/* WHATSAPP PHONE MOCKUP FRAME */}
              <div className="rounded-2xl border-4 border-slate-800/80 bg-slate-900 shadow-xl overflow-hidden max-w-md mx-auto">
                {/* Phone Top Status Bar */}
                <div className="bg-[#075e54] text-white/90 px-4 py-1 flex items-center justify-between text-[10px] font-mono font-medium border-b border-[#065047]">
                  <span>09:41</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px]">4G</span>
                    <Wifi size={11} />
                    <div className="w-4 h-2 rounded-xs border border-white/80 p-0.5 flex items-center">
                      <div className="w-full h-full bg-white rounded-2xs"></div>
                    </div>
                  </div>
                </div>

                {/* WhatsApp Chat App Bar */}
                <div className="bg-[#075e54] text-white px-3 py-2 flex items-center justify-between shadow-xs">
                  <div className="flex items-center gap-2 min-w-0">
                    <ArrowLeft size={16} className="shrink-0 cursor-pointer opacity-90 hover:opacity-100" />
                    <div className="relative shrink-0">
                      <div className="w-8 h-8 rounded-full bg-emerald-100 text-emerald-800 border-2 border-white/60 flex items-center justify-center font-black text-xs">
                        RT
                      </div>
                      <span className="absolute bottom-0 right-0 w-2.5 h-2.5 rounded-full bg-emerald-400 border border-white"></span>
                    </div>
                    <div className="min-w-0">
                      <h4 className="text-xs font-bold leading-tight truncate">
                        Pengurus RT {sampleRecipient.RT || '04'} Official
                      </h4>
                      <p className="text-[10px] text-emerald-200/90 leading-none truncate">
                        online • Siaran Resmi Warga
                      </p>
                    </div>
                  </div>

                  <div className="flex items-center gap-3 text-white/90 shrink-0">
                    <Video size={16} className="cursor-pointer hover:text-white" />
                    <Phone size={15} className="cursor-pointer hover:text-white" />
                    <MoreVertical size={16} className="cursor-pointer hover:text-white" />
                  </div>
                </div>

                {/* WhatsApp Chat Area Background */}
                <div 
                  className="p-3.5 min-h-[220px] max-h-[340px] overflow-y-auto space-y-3"
                  style={{
                    backgroundColor: '#efeae2',
                    backgroundImage: `radial-gradient(#dfd8cd 1px, transparent 1px)`,
                    backgroundSize: '16px 16px'
                  }}
                >
                  {/* End-to-end Encryption Notice */}
                  <div className="bg-[#ffecb3]/80 border border-[#ffe082] text-amber-900 px-3 py-1.5 rounded-lg text-[10px] text-center leading-tight mx-auto max-w-[90%] shadow-2xs">
                    🔒 Pesan dienkripsi secara end-to-end melalui Fonnte Gateway. Warga menerima siaran resmi RT.
                  </div>

                  {/* Today Date Pill */}
                  <div className="flex justify-center">
                    <span className="bg-[#ffffff]/90 text-slate-600 px-2.5 py-0.5 rounded-md text-[10px] font-bold shadow-2xs uppercase tracking-wider">
                      HARI INI
                    </span>
                  </div>

                  {/* Incoming Chat Bubble */}
                  <div className="flex items-start justify-start max-w-[92%]">
                    <div className="relative bg-white text-slate-800 rounded-lg rounded-tl-none p-3 shadow-xs border border-slate-200/50 space-y-1.5 text-xs font-sans leading-relaxed">
                      {/* Triangle Tail */}
                      <div 
                        className="absolute -left-2 top-0 w-0 h-0 border-solid"
                        style={{
                          borderWidth: '0 8px 8px 0',
                          borderColor: 'transparent #ffffff transparent transparent'
                        }}
                      />

                      {/* Formatted Message Body */}
                      <div className="space-y-1">
                        {previewMessage.split('\n').map((line, lIdx) => {
                          const parts = line.split(/(\*[^*]+\*|_[^_]+_|~[^~]+~)/g);
                          return (
                            <p key={lIdx} className="min-h-[1.15em] text-[11.5px] leading-relaxed break-words">
                              {parts.map((p, pIdx) => {
                                if (p.startsWith('*') && p.endsWith('*') && p.length > 2) {
                                  return <strong key={pIdx} className="font-bold text-slate-950">{p.slice(1, -1)}</strong>;
                                }
                                if (p.startsWith('_') && p.endsWith('_') && p.length > 2) {
                                  return <em key={pIdx} className="italic text-slate-700">{p.slice(1, -1)}</em>;
                                }
                                if (p.startsWith('~') && p.endsWith('~') && p.length > 2) {
                                  return <del key={pIdx} className="line-through text-slate-400">{p.slice(1, -1)}</del>;
                                }
                                return p;
                              })}
                            </p>
                          );
                        })}
                      </div>

                      {/* Timestamp & Double Blue Checkmark */}
                      <div className="flex items-center justify-end gap-1 text-[9px] text-slate-400 pt-1 select-none">
                        <span>
                          {new Intl.DateTimeFormat('id-ID', { hour: '2-digit', minute: '2-digit' }).format(new Date())}
                        </span>
                        <CheckCheck size={13} className="text-sky-500 font-black" />
                      </div>
                    </div>
                  </div>
                </div>

                {/* WhatsApp Chat Input Bar Mockup */}
                <div className="bg-[#f0f2f5] px-2.5 py-2 flex items-center gap-2 border-t border-slate-200">
                  <div className="flex-1 bg-white rounded-full px-3 py-1.5 flex items-center justify-between border border-slate-200 text-slate-400 text-xs shadow-2xs">
                    <div className="flex items-center gap-2">
                      <Smile size={16} className="text-slate-400 hover:text-slate-600 cursor-pointer" />
                      <span className="text-[11px] text-slate-400 select-none">Balas pesan RT...</span>
                    </div>
                    <Paperclip size={15} className="text-slate-400 hover:text-slate-600 cursor-pointer" />
                  </div>
                  <div className="w-8 h-8 rounded-full bg-[#00a884] text-white flex items-center justify-center shadow-xs cursor-pointer">
                    <Mic size={16} />
                  </div>
                </div>
              </div>
            </div>

            {/* Send Action Triggers */}
            <div className="pt-2 space-y-2">
              {/* Option 1: Direct Kirim via WA Web / App (Solusi jika Fonnte offline atau pengurus ingin kirim langsung) */}
              <button
                type="button"
                disabled={selectedEligibleWarga.length === 0 || !messageContent.trim() || sending}
                onClick={() => {
                  if (selectedEligibleWarga.length === 1) {
                    handleSendSingleViaWeb(selectedEligibleWarga[0]);
                  } else {
                    setIsManualModalOpen(true);
                  }
                }}
                className={cn(
                  "w-full py-3 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 shadow-md transition-all cursor-pointer active:scale-[0.99]",
                  selectedEligibleWarga.length > 0 && messageContent.trim() && !sending
                    ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20"
                    : "bg-slate-200 text-slate-400 cursor-not-allowed shadow-none"
                )}
                title={isMobileOrTablet() ? "Buka di Aplikasi WhatsApp" : "Buka di WhatsApp Web"}
              >
                <MessageSquare size={16} />
                <span>
                  {isMobileOrTablet() 
                    ? `Kirim via Aplikasi WhatsApp (${selectedEligibleWarga.length} Warga)` 
                    : `Kirim via WhatsApp Web (${selectedEligibleWarga.length} Warga)`}
                </span>
              </button>

              {/* Option 2: Kirim via Background Bot Fonnte */}
              <button
                type="button"
                disabled={selectedEligibleWarga.length === 0 || !messageContent.trim() || sending}
                onClick={() => setIsConfirmModalOpen(true)}
                className="w-full py-2.5 rounded-xl font-bold text-xs uppercase tracking-wider flex items-center justify-center gap-2 border border-slate-300 text-slate-700 hover:bg-slate-100 bg-white transition-all cursor-pointer disabled:opacity-50"
                title="Kirim pesan serentak melalui server background bot WhatsApp Fonnte"
              >
                <Send size={14} className="text-emerald-600" />
                <span>Kirim Otomatis via Bot Fonnte</span>
              </button>

              {/* Device and Fallback explanation */}
              <div className="flex items-center justify-center gap-1.5 text-[10px] text-slate-500 pt-1">
                {isMobileOrTablet() ? (
                  <>
                    <Smartphone size={12} className="text-emerald-600 shrink-0" />
                    <span>Perangkat HP/Tablet terdeteksi: Pesan otomatis membuka Aplikasi WhatsApp</span>
                  </>
                ) : (
                  <>
                    <Laptop size={12} className="text-emerald-600 shrink-0" />
                    <span>Perangkat Laptop/PC terdeteksi: Pesan otomatis membuka WhatsApp Web</span>
                  </>
                )}
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* ASISTEN PENGIRIMAN WA WEB / APP MODAL */}
      <AnimatePresence>
        {isManualModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setIsManualModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden border border-slate-200 z-10 flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="bg-emerald-800 p-5 flex justify-between items-center text-white">
                <div className="flex items-center gap-2.5">
                  <div className="w-10 h-10 rounded-xl bg-emerald-700 flex items-center justify-center text-emerald-200 shadow-xs">
                    <MessageSquare size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">
                      Asisten Pengiriman {isMobileOrTablet() ? 'Aplikasi WhatsApp' : 'WhatsApp Web'}
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-100 bg-emerald-900/60 px-2 py-0.5 rounded-md">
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
                  onClick={() => setIsManualModalOpen(false)}
                  className="p-1.5 hover:bg-emerald-900 rounded-lg text-emerald-200 hover:text-white transition-colors cursor-pointer"
                >
                  <X size={18} />
                </button>
              </div>

              {/* Body */}
              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {/* Fallback explanation banner */}
                <div className="p-3.5 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5">
                  <Info size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                  <div className="text-xs text-emerald-900 leading-relaxed font-medium">
                    Opsi ini sangat cocok jika <strong>Bot Fonnte belum terhubung</strong> atau Anda ingin mengirim pesan langsung dari WhatsApp pribadi Anda.
                    Setiap pesan telah dipersonalisasi dengan nama dan wilayah warga penerima secara otomatis.
                  </div>
                </div>

                {/* Progress bar */}
                <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold">
                    <span className="text-slate-700">Kemajuan Pengiriman:</span>
                    <span className="text-emerald-700">
                      {selectedEligibleWarga.filter(w => manualSentIds.has(String(w.ID_WARGA || w.NIK || ''))).length} dari {selectedEligibleWarga.length} Terkirim
                    </span>
                  </div>
                  <div className="w-full bg-slate-200 h-2 rounded-full overflow-hidden">
                    <div 
                      className="bg-emerald-600 h-full transition-all duration-300"
                      style={{ 
                        width: `${(selectedEligibleWarga.filter(w => manualSentIds.has(String(w.ID_WARGA || w.NIK || ''))).length / (selectedEligibleWarga.length || 1)) * 100}%` 
                      }}
                    />
                  </div>

                  {/* Sequential next button */}
                  {(() => {
                    const nextUnsent = selectedEligibleWarga.find(w => !manualSentIds.has(String(w.ID_WARGA || w.NIK || '')));
                    if (!nextUnsent) {
                      return (
                        <div className="p-2.5 bg-emerald-100 text-emerald-800 rounded-lg text-xs font-bold flex items-center justify-center gap-2 mt-2">
                          <CheckCircle2 size={16} className="text-emerald-700" />
                          <span>Semua penerima yang dipilih telah berhasil dikirim!</span>
                        </div>
                      );
                    }
                    return (
                      <button
                        type="button"
                        onClick={() => handleSendSingleViaWeb(nextUnsent)}
                        className="w-full mt-2 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer active:scale-95"
                      >
                        <MessageSquare size={14} />
                        <span>Kirim ke Warga Berikutnya: <strong>{nextUnsent.NAMA_LENGKAP}</strong></span>
                      </button>
                    );
                  })()}
                </div>

                {/* Recipient list */}
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-slate-700">
                    Daftar Penerima Broadcast ({selectedEligibleWarga.length} Warga):
                  </div>

                  <div className="max-h-64 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/50">
                    {selectedEligibleWarga.map((w, idx) => {
                      const id = String(w.ID_WARGA || w.NIK || idx);
                      const isSent = manualSentIds.has(id);
                      return (
                        <div key={id} className="p-3 flex items-center justify-between gap-3 hover:bg-white transition-colors">
                          <div className="min-w-0">
                            <p className="text-xs font-bold text-slate-800 truncate">{w.NAMA_LENGKAP}</p>
                            <p className="text-[10px] text-slate-500 font-mono">
                              {formatPhoneDisplay(w.HP_WHATSAPP || (w as any).HP || '')} • RT {w.RT || '-'} / RW {w.RW || '-'}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleSendSingleViaWeb(w)}
                            className={cn(
                              "inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all shadow-2xs cursor-pointer active:scale-95",
                              isSent 
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-300"
                                : "bg-emerald-600 hover:bg-emerald-700 text-white"
                            )}
                          >
                            {isSent ? (
                              <>
                                <Check size={13} className="text-emerald-700" />
                                <span>Terkirim (Kirim Ulang)</span>
                              </>
                            ) : (
                              <>
                                <MessageSquare size={13} />
                                <span>Kirim WA</span>
                              </>
                            )}
                          </button>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

              {/* Bottom footer */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex justify-end">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className="px-5 py-2 rounded-xl bg-slate-800 text-white text-xs font-bold uppercase tracking-wider hover:bg-slate-900 cursor-pointer"
                >
                  Selesai
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CONFIRMATION MODAL */}
      <AnimatePresence>
        {isConfirmModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !sending && setIsConfirmModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-lg bg-white rounded-2xl shadow-2xl p-6 space-y-5 border border-slate-200 z-10"
            >
              <div className="flex items-center gap-3 border-b border-slate-100 pb-4">
                <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-600 border border-emerald-100 flex items-center justify-center shrink-0">
                  <Send size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">
                    Konfirmasi Pengiriman Broadcast
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Pesan serentak akan dijadwalkan ke antrean WhatsApp warga
                  </p>
                </div>
              </div>

              {/* Summary Stats */}
              <div className="bg-slate-50 rounded-xl p-3.5 border border-slate-200 space-y-2 text-xs">
                <div className="flex items-center justify-between text-slate-600">
                  <span>Jumlah Penerima:</span>
                  <span className="font-bold text-slate-900">{selectedEligibleWarga.length} Warga</span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Sasaran Otomatis:</span>
                  <span className="font-bold text-slate-900">
                    Seluruh Warga dengan Nomor WhatsApp Valid
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-600">
                  <span>Sistem Pengiriman:</span>
                  <span className="font-bold text-emerald-700">Auto-Retry Background Queue (Maks. 3x)</span>
                </div>
              </div>

              {/* Brief Warning */}
              <div className="p-3 bg-blue-50 border border-blue-100 rounded-xl text-blue-800 text-xs flex items-start gap-2">
                <Info size={16} className="shrink-0 mt-0.5 text-blue-600" />
                <p className="text-[11px] leading-relaxed">
                  Pengiriman akan dieksekusi secara bertahap oleh server agar mematuhi batas pengiriman WhatsApp Fonnte. Anda dapat memantau status setiap pesan pada tab <strong>Antrean & Auto-Retry</strong>.
                </p>
              </div>

              {/* Buttons */}
              <div className="flex items-center justify-end gap-3 pt-2">
                <button
                  type="button"
                  disabled={sending}
                  onClick={() => setIsConfirmModalOpen(false)}
                  className="px-4 py-2 border border-slate-200 rounded-lg text-xs font-bold text-slate-600 hover:bg-slate-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={sending}
                  onClick={handleSendBroadcast}
                  className="px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold flex items-center gap-2 shadow-sm"
                >
                  {sending ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Menjadwalkan...</span>
                    </>
                  ) : (
                    <>
                      <Send size={14} />
                      <span>Kirim Sekarang</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
