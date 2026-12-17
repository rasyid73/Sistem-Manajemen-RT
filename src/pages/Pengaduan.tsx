import { useState, useEffect, useRef } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  Plus, 
  Clock, 
  CheckCircle2, 
  MessageCircle, 
  MessageSquare,
  Camera,
  AlertCircle,
  X,
  Loader2,
  MapPin,
  Phone,
  User as UserIcon,
  Trash2,
  ExternalLink,
  Send,
  Image as ImageIcon,
  Check
} from 'lucide-react';
import { api } from '../services/api';
import { Pengaduan, User, Setting, Warga } from '../types';
import { formatDate, getLocalDateYMD, cn } from '../lib/utils';
import { openWhatsAppWeb, formatIndonesianPhone, validateIndonesianPhone, formatPhoneDisplay } from '../utils/phoneHelper';
import { compressImageFile } from '../utils/imageHelper';

export default function PengaduanPage({ user }: { user: User }) {
  const canManageStatus = ['admin', 'ketua', 'sekretaris', 'bendahara'].includes(user.ROLE);
  const [data, setData] = useState<Pengaduan[]>([]);
  const [wargaList, setWargaList] = useState<Warga[]>([]);
  const [settings, setSettings] = useState<Setting | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [selectedComplaint, setSelectedComplaint] = useState<Pengaduan | null>(null);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [tanggapanText, setTanggapanText] = useState('');
  const [deleteConfirmComplaint, setDeleteConfirmComplaint] = useState<Pengaduan | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  
  const [formData, setFormData] = useState({
    WARGA_ID: '',
    NAMA: user.ROLE === 'warga' ? user.NAMA : '',
    NO_WA: '',
    JENIS_PENGADUAN: 'Keamanan / Ketertiban',
    DESKRIPSI: '',
    LOKASI: '',
    FOTO: ''
  });

  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem('rt_draft_pengaduan_new');
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed && typeof parsed === 'object') {
          setFormData(prev => ({ ...prev, ...parsed }));
        }
      }
    } catch {}
    loadData();
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('rt_draft_pengaduan_new', JSON.stringify(formData));
      } catch {
        try {
          localStorage.setItem('rt_draft_pengaduan_new', JSON.stringify({ ...formData, FOTO: '' }));
        } catch {}
      }
    }, 300);
    return () => clearTimeout(timer);
  }, [formData, isModalOpen]);

  useEffect(() => {
    if (!isPreviewOpen || !selectedComplaint?.ID_PENGADUAN) return;
    const key = `rt_draft_pengaduan_tanggapan_${selectedComplaint.ID_PENGADUAN}`;
    const timer = setTimeout(() => {
      try {
        if (tanggapanText.trim()) {
          localStorage.setItem(key, tanggapanText);
        } else {
          localStorage.removeItem(key);
        }
      } catch {}
    }, 250);
    return () => clearTimeout(timer);
  }, [tanggapanText, isPreviewOpen, selectedComplaint?.ID_PENGADUAN]);

  // Pre-fill warga info if logged in as warga
  useEffect(() => {
    if (wargaList.length > 0 && user.ROLE === 'warga' && !formData.NO_WA) {
      const matched = wargaList.find(w => 
        (user.USERNAME && (w.NIK === user.USERNAME || w.ID_WARGA === user.USERNAME)) ||
        (user.NAMA && w.NAMA_LENGKAP?.trim().toLowerCase() === user.NAMA?.trim().toLowerCase()) ||
        (user.ID_USER && w.ID_WARGA === user.ID_USER)
      );
      if (matched) {
        setFormData(prev => ({
          ...prev,
          WARGA_ID: matched.ID_WARGA,
          NAMA: matched.NAMA_LENGKAP || prev.NAMA,
          NO_WA: matched.HP_WHATSAPP || prev.NO_WA
        }));
      }
    }
  }, [wargaList, user]);

  async function loadData() {
    setLoading(true);
    setLoadError(null);
    try {
      const [complaints, warga, settingsRes] = await Promise.all([
        api.fetch('getPengaduan'),
        api.fetch('getWarga'),
        api.fetch('getSettings')
      ]);
      setData(Array.isArray(complaints) ? complaints : []);
      setWargaList(Array.isArray(warga) ? warga : []);
      if (Array.isArray(settingsRes) && settingsRes.length > 0) {
        setSettings(settingsRes[0]);
      }
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Gagal memuat data pengaduan dari server.');
    } finally {
      setLoading(false);
    }
  }

  const handleSelectWarga = (wargaId: string) => {
    const w = wargaList.find(item => item.ID_WARGA === wargaId);
    if (w) {
      setFormData(prev => ({
        ...prev,
        WARGA_ID: w.ID_WARGA,
        NAMA: w.NAMA_LENGKAP || prev.NAMA,
        NO_WA: w.HP_WHATSAPP || prev.NO_WA
      }));
      setErrors(prev => ({ ...prev, NAMA: '', NO_WA: '' }));
    } else {
      setFormData(prev => ({ ...prev, WARGA_ID: '' }));
    }
  };

  const handleFotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('error', 'Ukuran foto terlalu besar. Maksimal 5MB.');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 900, 0.8);
      setFormData(prev => ({ ...prev, FOTO: compressed }));
    } catch {
      showToast('error', 'Gagal memproses file foto. Pastikan format JPG/PNG valid.');
    }
  };

  const handleRemoveFoto = () => {
    setFormData(prev => ({ ...prev, FOTO: '' }));
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const validateField = (name: string, value: any) => {
    let error = '';
    if (name === 'NAMA') {
      if (!value || !String(value).trim()) error = 'Nama pelapor wajib diisi';
    } else if (name === 'NO_WA') {
      error = validateIndonesianPhone(value, true);
    } else if (name === 'DESKRIPSI') {
      if (!value || !String(value).trim()) error = 'Deskripsi pengaduan wajib diisi';
      else if (String(value).trim().length < 8) error = 'Harap berikan rincian yang lebih jelas (min. 8 karakter)';
    } else if (name === 'LOKASI') {
      if (!value || !String(value).trim()) error = 'Lokasi kejadian / fasilitas wajib diisi';
    }
    
    setErrors(prev => ({ ...prev, [name]: error }));
    return error;
  };

  const handleSave = async () => {
    const eNama = validateField('NAMA', formData.NAMA);
    const eWA = validateField('NO_WA', formData.NO_WA);
    const eDeskr = validateField('DESKRIPSI', formData.DESKRIPSI);
    const eLokasi = validateField('LOKASI', formData.LOKASI);

    if (eNama || eWA || eDeskr || eLokasi) {
      showToast('error', 'Mohon lengkapi seluruh kolom formulir pengaduan dengan benar.');
      return;
    }

    setSaving(true);
    try {
      const cleanPhone = formatIndonesianPhone(formData.NO_WA);
      const payload = {
        TANGGAL: getLocalDateYMD(),
        WARGA_ID: formData.WARGA_ID || user.ID_USER || '',
        NAMA_PELAPOR: formData.NAMA.trim(),
        NAMA: formData.NAMA.trim(),
        HP_WHATSAPP: cleanPhone,
        NO_WA: cleanPhone,
        KATEGORI: formData.JENIS_PENGADUAN,
        JENIS_PENGADUAN: formData.JENIS_PENGADUAN,
        ISI_PENGADUAN: formData.DESKRIPSI.trim(),
        DESKRIPSI: formData.DESKRIPSI.trim(),
        LOKASI: formData.LOKASI.trim(),
        FOTO: formData.FOTO || '',
        STATUS: 'Masuk' as const
      };

      const res: any = await api.fetch('tambahPengaduan', { data: payload });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal mengirim pengaduan.');
      }

      try {
        localStorage.removeItem('rt_draft_pengaduan_new');
      } catch {}
      setIsModalOpen(false);
      setFormData({
        WARGA_ID: '',
        NAMA: user.ROLE === 'warga' ? user.NAMA : '',
        NO_WA: '',
        JENIS_PENGADUAN: 'Keamanan / Ketertiban',
        DESKRIPSI: '',
        LOKASI: '',
        FOTO: ''
      });
      showToast('success', 'Pengaduan warga berhasil dikirim dan dicatat ke sistem.');
      loadData();
    } catch (err: any) {
      showToast('error', 'Gagal mengirim pengaduan: ' + (err.message || 'Periksa koneksi server'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Helper kirim WA Web langsung ke Pelapor dari dialog
  const handleChatWAPelapor = (complaint: Pengaduan) => {
    const compAny = complaint as any;
    const phone = compAny.HP_WHATSAPP || compAny.NO_WA || '';
    if (!phone) {
      showToast('error', 'Nomor WhatsApp pelapor tidak tersedia');
      return;
    }
    const nama = compAny.NAMA_PELAPOR || compAny.NAMA || 'Bapak/Ibu Warga';
    const text = 
      `Halo Bapak/Ibu *${nama}*,\n` +
      `Kami dari Pengurus RT menindaklanjuti pengaduan Anda mengenai *${complaint.KATEGORI}*` +
      (compAny.LOKASI ? ` di *${compAny.LOKASI}*` : '') + `.\n\n` +
      `Status Laporan: *${complaint.STATUS.toUpperCase()}*\n` +
      (tanggapanText ? `*Tanggapan Pengurus:* ${tanggapanText}\n\n` : '\n') +
      `Apakah ada keterangan tambahan yang perlu disampaikan? Terima kasih.`;
    openWhatsAppWeb(phone, text);
  };

  // Helper teruskan pengaduan ke Pengurus RT via WA Web
  const handleForwardPengurusWA = (complaint: Pengaduan) => {
    const compAny = complaint as any;
    const pengurusPhone = settings?.HP_KETUA_RT || settings?.HP_SEKRETARIS || settings?.NOMOR_HP || '';
    const text = 
      `📢 *DISPOSISI PENGADUAN WARGA*\n\n` +
      `*ID:* ${complaint.ID_PENGADUAN}\n` +
      `*Pelapor:* ${compAny.NAMA_PELAPOR || compAny.NAMA || 'Warga RT'}\n` +
      (compAny.HP_WHATSAPP ? `*No. WA:* ${compAny.HP_WHATSAPP}\n` : '') +
      `*Jenis Pengaduan:* ${complaint.KATEGORI}\n` +
      (compAny.LOKASI ? `*Lokasi:* ${compAny.LOKASI}\n` : '') +
      `*Deskripsi:*\n"${complaint.ISI_PENGADUAN}"\n\n` +
      `*Status Saat Ini:* ${complaint.STATUS}\n` +
      (tanggapanText ? `*Catatan Pengurus:* ${tanggapanText}\n\n` : '') +
      `_Diteruskan melalui Portal RT._`;
    openWhatsAppWeb(pengurusPhone, text);
  };

  const handleDeletePengaduan = async (complaint: Pengaduan) => {
    if (!complaint?.ID_PENGADUAN) return;
    setIsDeleting(true);
    try {
      const res: any = await api.deletePengaduan(complaint.ID_PENGADUAN);
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menghapus data pengaduan.');
      }
      setData(prev => prev.filter(item => item.ID_PENGADUAN !== complaint.ID_PENGADUAN));
      if (selectedComplaint?.ID_PENGADUAN === complaint.ID_PENGADUAN) {
        setIsPreviewOpen(false);
        setSelectedComplaint(null);
      }
      setDeleteConfirmComplaint(null);
      showToast('success', 'Data pengaduan berhasil dihapus.');
    } catch (err: any) {
      showToast('error', 'Gagal menghapus data pengaduan: ' + (err.message || 'Terjadi kesalahan'));
    } finally {
      setIsDeleting(false);
    }
  };

  return (
    <div className="space-y-6">
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={cn(
              "p-3.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-xs border",
              toastMsg.type === 'success'
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            )}
          >
            <div className="flex items-center gap-2">
              {toastMsg.type === 'success' ? (
                <CheckCircle2 size={16} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertCircle size={16} className="text-rose-600 shrink-0" />
              )}
              <span>{toastMsg.text}</span>
            </div>
            <button onClick={() => setToastMsg(null)} className="p-1 opacity-70 hover:opacity-100 cursor-pointer">
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-4">
        <div>
          <h2 className="text-xl font-bold text-slate-800 tracking-tight flex items-center gap-2">
            <MessageCircle className="text-emerald-600" size={24} />
            Pusat Pengaduan & Aspirasi Warga
          </h2>
          <p className="text-xs text-slate-500 font-medium mt-1">
            Sampaikan laporan gangguan lingkungan, fasilitas, dan ketertiban RT dengan notifikasi WhatsApp terpadu.
          </p>
        </div>
        <button 
          onClick={() => {
            let restored = {
              WARGA_ID: '',
              NAMA: user.ROLE === 'warga' ? user.NAMA : '',
              NO_WA: '',
              JENIS_PENGADUAN: 'Keamanan / Ketertiban',
              DESKRIPSI: '',
              LOKASI: '',
              FOTO: ''
            };
            try {
              const savedDraft = localStorage.getItem('rt_draft_pengaduan_new');
              if (savedDraft) {
                const parsed = JSON.parse(savedDraft);
                if (parsed && typeof parsed === 'object') {
                  restored = { ...restored, ...parsed };
                }
              }
            } catch {}
            setFormData(restored);
            setErrors({});
            setIsModalOpen(true);
          }}
          className="flex items-center justify-center gap-2 px-6 py-2.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl transition-all shadow-md text-xs font-bold uppercase tracking-wider cursor-pointer"
        >
          <Plus size={18} />
          Buat Pengaduan Baru
        </button>
      </div>

      {loadError && !loading && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadData}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
        {loading ? (
          Array(3).fill(0).map((_, i) => (
            <div key={i} className="h-48 bg-white border border-slate-200 rounded-xl animate-pulse shadow-sm"></div>
          ))
        ) : data.length === 0 ? (
          <div className="col-span-full py-20 text-center bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col items-center">
            <MessageCircle size={44} className="text-slate-300 mb-3" />
            <p className="text-slate-500 font-bold text-sm">Belum ada data pengaduan masuk</p>
            <p className="text-slate-400 text-xs mt-1">Klik tombol di atas untuk mengajukan laporan warga pertama kali.</p>
          </div>
        ) : (
          data.map((p) => {
            const compAny = p as any;
            const reporter = wargaList.find(w => w.ID_WARGA === p.WARGA_ID);
            const namaPelapor = compAny.NAMA_PELAPOR || compAny.NAMA || reporter?.NAMA_LENGKAP || 'Warga RT';
            const phone = compAny.HP_WHATSAPP || compAny.NO_WA || reporter?.HP_WHATSAPP || '';
            const lokasi = compAny.LOKASI || compAny.lokasi || '';
            const hasFoto = Boolean(compAny.FOTO || compAny.foto);

            return (
              <div 
                key={p.ID_PENGADUAN} 
                className="bg-white rounded-xl border border-slate-200 shadow-xs p-5 flex flex-col hover:border-emerald-300 hover:shadow-md transition-all group"
              >
                <div className="flex items-center justify-between mb-3 gap-2">
                  <span className="text-[10px] font-black uppercase bg-slate-100 text-slate-700 px-2.5 py-1 rounded-md tracking-wider truncate">
                    {p.KATEGORI}
                  </span>
                  <StatusBadge status={p.STATUS} />
                </div>

                <p className="text-slate-800 font-semibold mb-3 line-clamp-3 text-sm leading-relaxed">
                  "{p.ISI_PENGADUAN}"
                </p>

                {lokasi && (
                  <div className="flex items-center gap-1.5 text-xs text-slate-600 mb-3 bg-slate-50 px-2.5 py-1.5 rounded-lg border border-slate-100">
                    <MapPin size={13} className="text-rose-500 shrink-0" />
                    <span className="truncate font-medium">{lokasi}</span>
                  </div>
                )}

                {hasFoto && (
                  <div className="flex items-center gap-1.5 text-[11px] text-emerald-700 mb-3 font-semibold">
                    <ImageIcon size={13} />
                    <span>Lampiran Foto Tersedia</span>
                  </div>
                )}

                <div className="mt-auto pt-3 border-t border-slate-100 flex flex-col gap-2.5">
                  <div className="flex items-center justify-between text-[11px]">
                    <div className="flex items-center gap-1 text-slate-400 font-medium">
                      <Clock size={12} className="text-emerald-600" />
                      <span>{formatDate(p.TANGGAL)}</span>
                    </div>
                    <span className="text-slate-700 font-semibold truncate max-w-[140px]">
                      Oleh: {namaPelapor}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 pt-1">
                    {phone && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          const waText = `Halo Bapak/Ibu *${namaPelapor}*, terkait pengaduan Anda "${p.ISI_PENGADUAN.slice(0, 40)}..." (Status: ${p.STATUS})...`;
                          openWhatsAppWeb(phone, waText);
                        }}
                        className="flex-1 flex items-center justify-center gap-1 py-1.5 px-2 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-[10px] font-bold uppercase transition-colors"
                        title="Hubungi pelapor via WhatsApp Web"
                      >
                        <MessageSquare size={12} />
                        <span>Kirim WA</span>
                      </button>
                    )}
                    <button 
                      onClick={() => {
                        setSelectedComplaint(p);
                        let draftNote = '';
                        try {
                          draftNote = localStorage.getItem(`rt_draft_pengaduan_tanggapan_${p.ID_PENGADUAN}`) || '';
                        } catch {}
                        setTanggapanText(draftNote || (p as any).TANGGAPAN || '');
                        setIsPreviewOpen(true);
                      }}
                      className="flex-1 py-1.5 px-2 bg-slate-900 hover:bg-black text-white rounded-lg text-[10px] font-bold uppercase tracking-wider transition-colors text-center"
                    >
                      Detail Laporan
                    </button>
                    {user.ROLE?.toLowerCase() === 'admin' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          setDeleteConfirmComplaint(p);
                        }}
                        className="p-1.5 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg border border-rose-200 transition-colors cursor-pointer"
                        title="Hapus Pengaduan (Khusus Akun Admin)"
                      >
                        <Trash2 size={13} />
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* MODAL PREVIEW DETAIL PENGADUAN */}
      <AnimatePresence>
        {isPreviewOpen && selectedComplaint && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => setIsPreviewOpen(false)}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="bg-slate-900 p-6 flex justify-between items-center text-white">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-emerald-500 rounded-lg flex items-center justify-center">
                    <AlertCircle size={22} />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider text-white">Rincian Pengaduan Warga</h3>
                    <p className="text-[10px] text-slate-400 font-mono mt-0.5">ID: {selectedComplaint.ID_PENGADUAN}</p>
                  </div>
                </div>
                <button onClick={() => setIsPreviewOpen(false)} className="p-2 hover:bg-slate-800 rounded-lg transition-colors cursor-pointer text-slate-400 hover:text-white">
                  <X size={20} />
                </button>
              </div>

              <div className="overflow-y-auto max-h-[70vh] p-6 space-y-6">
                <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                  {/* Left Column: Main info */}
                  <div className="space-y-4">
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                      <div>
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Jenis Pengaduan</p>
                        <p className="text-sm font-bold text-emerald-700 mt-0.5">{selectedComplaint.KATEGORI}</p>
                      </div>

                      <div className="grid grid-cols-2 gap-3 pt-2 border-t border-slate-200/60">
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Nama Pelapor</p>
                          <p className="text-xs font-bold text-slate-800 mt-0.5">
                            {(selectedComplaint as any).NAMA_PELAPOR || (selectedComplaint as any).NAMA || 'Warga RT'}
                          </p>
                        </div>
                        <div>
                          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">No. WhatsApp</p>
                          <p className="text-xs font-mono font-bold text-slate-800 mt-0.5">
                            {formatPhoneDisplay((selectedComplaint as any).HP_WHATSAPP || (selectedComplaint as any).NO_WA)}
                          </p>
                        </div>
                      </div>

                      <div className="pt-2 border-t border-slate-200/60">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Lokasi Kejadian</p>
                        <p className="text-xs font-medium text-slate-700 mt-0.5 flex items-center gap-1">
                          <MapPin size={13} className="text-rose-500 shrink-0" />
                          {(selectedComplaint as any).LOKASI || 'Tidak dicantumkan'}
                        </p>
                      </div>

                      <div className="pt-2 border-t border-slate-200/60">
                        <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">Tanggal Masuk</p>
                        <p className="text-xs font-medium text-slate-700 mt-0.5">{formatDate(selectedComplaint.TANGGAL)}</p>
                      </div>
                    </div>

                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Deskripsi / Isi Pengaduan</p>
                      <div className="bg-emerald-50/40 border border-emerald-200 rounded-xl p-4 text-slate-800 text-xs leading-relaxed font-medium">
                        "{selectedComplaint.ISI_PENGADUAN}"
                      </div>
                    </div>

                    {/* Quick WhatsApp Action Buttons */}
                    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3.5 space-y-2">
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider">Kirim Notifikasi / Pesan via WA Web</p>
                      <div className="flex flex-col gap-2">
                        {((selectedComplaint as any).HP_WHATSAPP || (selectedComplaint as any).NO_WA) && (
                          <button
                            type="button"
                            onClick={() => handleChatWAPelapor(selectedComplaint)}
                            className="w-full flex items-center justify-center gap-2 py-2.5 px-3 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                          >
                            <MessageSquare size={14} />
                            <span>Kirim WA ke Pelapor (Buka WA Web)</span>
                            <ExternalLink size={12} className="opacity-80" />
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => handleForwardPengurusWA(selectedComplaint)}
                          className="w-full flex items-center justify-center gap-2 py-2 px-3 bg-white hover:bg-slate-100 text-slate-700 border border-slate-300 rounded-lg text-xs font-bold transition-all cursor-pointer"
                        >
                          <Send size={13} />
                          <span>Teruskan ke Pengurus RT (Buka WA Web)</span>
                          <ExternalLink size={12} className="opacity-80" />
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Right Column: Foto & Status processing */}
                  <div className="space-y-4">
                    <div>
                      <p className="text-[10px] font-bold text-slate-500 uppercase tracking-wider mb-1.5">Foto Pendukung</p>
                      {(selectedComplaint as any).FOTO ? (
                        <div className="rounded-xl overflow-hidden border border-slate-200 aspect-video bg-slate-900 flex items-center justify-center">
                          <img 
                            src={(selectedComplaint as any).FOTO} 
                            alt="Bukti Pengaduan" 
                            className="max-w-full max-h-full object-contain" 
                            referrerPolicy="no-referrer" 
                          />
                        </div>
                      ) : (
                        <div className="rounded-xl border-2 border-dashed border-slate-200 aspect-video flex flex-col items-center justify-center text-slate-400 bg-slate-50">
                          <Camera size={28} className="mb-1.5 text-slate-300" />
                          <p className="text-xs font-medium">Tidak ada lampiran foto</p>
                        </div>
                      )}
                    </div>

                    {canManageStatus && (
                      <div className="bg-slate-50 border border-slate-200 rounded-xl p-4 space-y-3">
                        <div>
                          <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5 flex items-center justify-between">
                            <span>Tanggapan / Solusi Pengurus</span>
                            <span className="text-emerald-700 text-[10px] font-bold flex items-center gap-1">
                              <MessageSquare size={11} /> Otomatis Terkirim via WA
                            </span>
                          </label>
                          <textarea
                            rows={2}
                            value={tanggapanText}
                            onChange={(e) => setTanggapanText(e.target.value)}
                            placeholder="Tuliskan tindak lanjut atau tanggapan untuk warga..."
                            className="w-full p-2.5 bg-white border border-slate-300 rounded-lg text-xs font-medium text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500 resize-none"
                          />
                        </div>

                        <div>
                          <label className="text-[10px] font-bold text-slate-600 uppercase tracking-wider block mb-1.5">Perbarui Status Laporan</label>
                          <div className="grid grid-cols-2 gap-2">
                            {(['Masuk', 'Diproses', 'Selesai', 'Ditolak'] as const).map((st) => (
                              <button
                                key={st}
                                type="button"
                                disabled={saving}
                                onClick={async () => {
                                  setSaving(true);
                                  try {
                                    const compAny = selectedComplaint as any;
                                    const res: any = await api.fetch('updatePengaduan', { 
                                      id: selectedComplaint.ID_PENGADUAN, 
                                      status: st,
                                      STATUS: st,
                                      KATEGORI: selectedComplaint.KATEGORI,
                                      NAMA_PELAPOR: compAny.NAMA_PELAPOR || compAny.NAMA || 'Warga RT',
                                      HP_WHATSAPP: compAny.HP_WHATSAPP || compAny.NO_WA || '',
                                      TANGGAPAN: tanggapanText,
                                      PETUGAS: `${user.NAMA} (${user.ROLE})`,
                                      NOTIFY_PENGURUS: true
                                    });
                                    if (res && res.success === false) {
                                      throw new Error(res.message || 'Gagal memperbarui status pengaduan');
                                    }
                                    try {
                                      localStorage.removeItem(`rt_draft_pengaduan_tanggapan_${selectedComplaint.ID_PENGADUAN}`);
                                    } catch {}
                                    await loadData();
                                    setIsPreviewOpen(false);
                                    showToast('success', `Status pengaduan diperbarui menjadi ${st}.`);
                                  } catch (err: any) {
                                    showToast('error', 'Gagal update status: ' + (err.message || 'Terjadi kesalahan'));
                                  } finally {
                                    setSaving(false);
                                  }
                                }}
                                className={cn(
                                  "py-2 px-2.5 rounded-lg text-[11px] font-bold uppercase transition-all border flex items-center justify-center gap-1 cursor-pointer disabled:opacity-50",
                                  selectedComplaint.STATUS === st
                                    ? "bg-emerald-700 text-white border-emerald-700 shadow-xs"
                                    : "bg-white text-slate-700 border-slate-300 hover:border-emerald-500 hover:text-emerald-700"
                                )}
                              >
                                {saving ? <Loader2 size={12} className="animate-spin" /> : <Check size={12} />}
                                <span>{st}</span>
                              </button>
                            ))}
                          </div>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex items-center justify-between">
                {user.ROLE?.toLowerCase() === 'admin' ? (
                  <button 
                    type="button"
                    onClick={() => setDeleteConfirmComplaint(selectedComplaint)}
                    className="px-4 py-2.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
                  >
                    <Trash2 size={14} />
                    <span>Hapus Pengaduan</span>
                  </button>
                ) : <div />}
                <button 
                  onClick={() => setIsPreviewOpen(false)}
                  className="px-6 py-2.5 bg-slate-800 hover:bg-slate-900 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer"
                >
                  Tutup Detail
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* MODAL KONFIRMASI HAPUS PENGADUAN (KHUSUS ADMIN) */}
        {deleteConfirmComplaint && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setDeleteConfirmComplaint(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.95, y: 15 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 15 }}
              className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 overflow-hidden border border-rose-100"
            >
              <div className="w-12 h-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto mb-4">
                <Trash2 size={24} />
              </div>
              <h3 className="text-lg font-bold text-center text-slate-800">
                Hapus Pengaduan Warga?
              </h3>
              <p className="text-xs text-center text-slate-500 mt-2">
                Apakah Anda yakin ingin menghapus data pengaduan dari <strong className="text-slate-700 font-semibold">{deleteConfirmComplaint.NAMA_PELAPOR || (deleteConfirmComplaint as any).NAMA || 'Warga'}</strong>?
              </p>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 mt-3 text-xs text-slate-600 space-y-1">
                <p><span className="font-semibold text-slate-700">Kategori:</span> {deleteConfirmComplaint.KATEGORI || (deleteConfirmComplaint as any).JENIS_PENGADUAN}</p>
                <p className="line-clamp-2"><span className="font-semibold text-slate-700">Isi:</span> {deleteConfirmComplaint.ISI_PENGADUAN || (deleteConfirmComplaint as any).DESKRIPSI}</p>
              </div>
              <p className="text-[11px] text-rose-500 font-medium text-center mt-3">
                *Tindakan ini permanen dan data akan dihapus dari sistem portal RT.
              </p>
              <div className="flex items-center gap-3 mt-5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteConfirmComplaint(null)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleDeletePengaduan(deleteConfirmComplaint)}
                  className="flex-1 py-2.5 px-4 bg-rose-600 hover:bg-rose-700 text-white font-bold text-xs uppercase tracking-wider rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shadow-sm"
                >
                  {isDeleting ? (
                    <>
                      <Loader2 size={14} className="animate-spin" />
                      <span>Menghapus...</span>
                    </>
                  ) : (
                    <>
                      <Trash2 size={14} />
                      <span>Ya, Hapus</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* MODAL FORM PENGADUAN WARGA */}
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => !saving && setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-xl bg-white rounded-2xl shadow-2xl overflow-hidden"
            >
              <div className="bg-emerald-900 p-5 flex justify-between items-center text-white">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500/30 flex items-center justify-center">
                    <MessageCircle size={18} className="text-emerald-300" />
                  </div>
                  <div>
                    <h3 className="text-sm font-bold uppercase tracking-wider">Form Pengaduan Warga</h3>
                    <p className="text-[10px] text-emerald-200 font-medium">Sampaikan keluhan, aspirasi atau laporan lingkungan</p>
                  </div>
                </div>
                {!saving && (
                  <button onClick={() => setIsModalOpen(false)} className="p-1.5 hover:bg-emerald-800 rounded-lg text-emerald-200 hover:text-white transition-colors cursor-pointer">
                    <X size={20} />
                  </button>
                )}
              </div>
              
              <div className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
                {/* 1. Pilih Warga (Opsional untuk autocomplete) */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                    <span>Pilih Dari Data Warga (Opsional)</span>
                    <span className="text-[10px] text-slate-400 font-normal normal-case">Mengisi Nama & No. WA otomatis</span>
                  </label>
                  <select
                    value={formData.WARGA_ID}
                    onChange={(e) => handleSelectWarga(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-emerald-500 transition-all"
                  >
                    <option value="">-- Ketik nama manual atau pilih warga di sini --</option>
                    {wargaList.map((w, idx) => (
                      <option key={w.ID_WARGA ? `pgd-w-${w.ID_WARGA}` : `pgd-w-${idx}`} value={w.ID_WARGA}>
                        {w.NAMA_LENGKAP} {w.NIK ? `(${w.NIK})` : ''} - {w.HP_WHATSAPP || 'No WA (-) '}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  {/* 2. Nama Pelapor */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                      <UserIcon size={12} className="text-emerald-600" />
                      Nama Pelapor <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="text"
                      value={formData.NAMA}
                      onChange={(e) => {
                        setFormData(prev => ({ ...prev, NAMA: e.target.value }));
                        if (errors.NAMA) validateField('NAMA', e.target.value);
                      }}
                      placeholder="Contoh: Ahmad Fauzi"
                      className={cn(
                        "w-full p-2.5 bg-slate-50 border rounded-xl text-xs font-semibold text-slate-800 outline-none transition-all",
                        errors.NAMA ? "border-red-400 focus:ring-1 focus:ring-red-400" : "border-slate-200 focus:ring-1 focus:ring-emerald-500"
                      )}
                    />
                    {errors.NAMA && <p className="text-[10px] font-bold text-red-500 mt-0.5">{errors.NAMA}</p>}
                  </div>

                  {/* 3. No. WhatsApp */}
                  <div className="space-y-1">
                    <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                      <Phone size={12} className="text-emerald-600" />
                      No. WhatsApp <span className="text-red-500">*</span>
                    </label>
                    <input
                      type="tel"
                      value={formData.NO_WA}
                      onChange={(e) => {
                        setFormData(prev => ({ ...prev, NO_WA: e.target.value }));
                        if (errors.NO_WA) validateField('NO_WA', e.target.value);
                      }}
                      placeholder="Contoh: 081234567890"
                      className={cn(
                        "w-full p-2.5 bg-slate-50 border rounded-xl text-xs font-semibold text-slate-800 outline-none transition-all",
                        errors.NO_WA ? "border-red-400 focus:ring-1 focus:ring-red-400" : "border-slate-200 focus:ring-1 focus:ring-emerald-500"
                      )}
                    />
                    {errors.NO_WA && <p className="text-[10px] font-bold text-red-500 mt-0.5">{errors.NO_WA}</p>}
                  </div>
                </div>

                {/* 4. Jenis Pengaduan */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Jenis Pengaduan <span className="text-red-500">*</span>
                  </label>
                  <select 
                    value={formData.JENIS_PENGADUAN}
                    onChange={(e) => setFormData(prev => ({ ...prev, JENIS_PENGADUAN: e.target.value }))}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-xl focus:ring-1 focus:ring-emerald-500 outline-none text-xs font-semibold text-slate-800 transition-all"
                  >
                    <option>Keamanan / Ketertiban</option>
                    <option>Kebersihan Lingkungan & Sampah</option>
                    <option>Fasilitas Umum & Taman</option>
                    <option>Jalan & Saluran Air (Drainase)</option>
                    <option>Penerangan Jalan Umum (Lampu Rusak)</option>
                    <option>Gangguan Lingkungan & Kebisingan</option>
                    <option>Konflik Antar Warga</option>
                    <option>Pelayanan RT & Administrasi</option>
                    <option>Lainnya</option>
                  </select>
                </div>

                {/* 5. Lokasi */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center gap-1">
                    <MapPin size={12} className="text-rose-500" />
                    Lokasi Kejadian / Fasilitas <span className="text-red-500">*</span>
                  </label>
                  <input
                    type="text"
                    value={formData.LOKASI}
                    onChange={(e) => {
                      setFormData(prev => ({ ...prev, LOKASI: e.target.value }));
                      if (errors.LOKASI) validateField('LOKASI', e.target.value);
                    }}
                    placeholder="Contoh: Depan Pos Ronda RT 04 / Jl. Mawar No. 12"
                    className={cn(
                      "w-full p-2.5 bg-slate-50 border rounded-xl text-xs font-semibold text-slate-800 outline-none transition-all",
                      errors.LOKASI ? "border-red-400 focus:ring-1 focus:ring-red-400" : "border-slate-200 focus:ring-1 focus:ring-emerald-500"
                    )}
                  />
                  {errors.LOKASI && <p className="text-[10px] font-bold text-red-500 mt-0.5">{errors.LOKASI}</p>}
                </div>

                {/* 6. Deskripsi Pengaduan */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider">
                    Deskripsi Pengaduan <span className="text-red-500">*</span>
                  </label>
                  <textarea 
                    value={formData.DESKRIPSI}
                    onChange={(e) => {
                      setFormData(prev => ({ ...prev, DESKRIPSI: e.target.value }));
                      if (errors.DESKRIPSI) validateField('DESKRIPSI', e.target.value);
                    }}
                    rows={3}
                    className={cn(
                      "w-full p-3 bg-slate-50 border rounded-xl outline-none text-xs font-medium text-slate-800 transition-all resize-none",
                      errors.DESKRIPSI ? "border-red-400 focus:ring-1 focus:ring-red-400" : "border-slate-200 focus:ring-1 focus:ring-emerald-500"
                    )}
                    placeholder="Ceritakan detail persoalan yang ingin diadukan secara jelas..."
                  />
                  {errors.DESKRIPSI && <p className="text-[10px] font-bold text-red-500 mt-0.5">{errors.DESKRIPSI}</p>}
                </div>

                {/* 7. Foto Pendukung (Opsional) */}
                <div className="space-y-1">
                  <label className="text-[11px] font-bold text-slate-600 uppercase tracking-wider flex items-center justify-between">
                    <span>Foto Pendukung (Opsional)</span>
                    <span className="text-[10px] text-slate-400 font-normal">Maksimal 5MB (JPG/PNG)</span>
                  </label>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    accept="image/*" 
                    onChange={handleFotoUpload} 
                    className="hidden" 
                  />

                  {formData.FOTO ? (
                    <div className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-900 group">
                      <img 
                        src={formData.FOTO} 
                        alt="Preview Foto" 
                        className="w-full h-36 object-contain" 
                        referrerPolicy="no-referrer" 
                      />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center gap-3">
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="px-3 py-1.5 bg-white text-slate-800 rounded-lg text-xs font-bold hover:bg-slate-100 transition-colors cursor-pointer"
                        >
                          Ganti Foto
                        </button>
                        <button
                          type="button"
                          onClick={handleRemoveFoto}
                          className="p-1.5 bg-rose-600 text-white rounded-lg hover:bg-rose-700 transition-colors cursor-pointer"
                          title="Hapus foto"
                        >
                          <Trash2 size={16} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div 
                      onClick={() => fileInputRef.current?.click()}
                      className="p-4 border-2 border-dashed border-slate-300 hover:border-emerald-500 rounded-xl flex flex-col items-center justify-center text-slate-500 hover:text-emerald-700 bg-slate-50/50 hover:bg-emerald-50/30 transition-all cursor-pointer"
                    >
                      <Camera size={22} className="mb-1 text-emerald-600" />
                      <span className="text-xs font-bold">Pilih atau Ambil Foto Pendukung</span>
                      <span className="text-[10px] text-slate-400 mt-0.5">Klik untuk mengunggah berkas foto</span>
                    </div>
                  )}
                </div>
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row sm:items-center gap-2.5">
                <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1 mr-auto">
                  <CheckCircle2 size={13} className="shrink-0" />
                  Draf pengaduan tersimpan otomatis
                </span>
                <button 
                  id="btn-batal-pengaduan"
                  disabled={saving}
                  onClick={() => setIsModalOpen(false)}
                  className="py-2.5 px-5 rounded-xl border border-slate-300 text-slate-600 font-bold text-xs uppercase tracking-wider hover:bg-white disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button 
                  id="btn-simpan-kirim-aduan"
                  disabled={saving}
                  onClick={() => handleSave()}
                  className="flex-1 py-2.5 px-5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Menyimpan & Mengirim...</span>
                    </>
                  ) : (
                    <>
                      <Send size={15} />
                      <span>Simpan dan Kirim Aduan</span>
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

function StatusBadge({ status }: { status: string }) {
  const configs = {
    'Masuk': { color: 'bg-blue-50 text-blue-700 border-blue-200', icon: AlertCircle },
    'Diproses': { color: 'bg-amber-50 text-amber-700 border-amber-200', icon: Clock },
    'Selesai': { color: 'bg-emerald-50 text-emerald-700 border-emerald-200', icon: CheckCircle2 },
    'Ditolak': { color: 'bg-rose-50 text-rose-700 border-rose-200', icon: X }
  } as any;
  
  const config = configs[status] || configs['Masuk'];
  const Icon = config.icon;
  
  return (
    <div className={cn(
      "text-[10px] font-bold uppercase px-2 py-0.5 rounded-md flex items-center gap-1 tracking-wider border",
      config.color
    )}>
      <Icon size={11} strokeWidth={2.5} />
      {status.toUpperCase()}
    </div>
  );
}

