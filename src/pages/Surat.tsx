import { useState, useEffect, useRef, useMemo } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import { 
  FileText, 
  Send, 
  CheckCircle2, 
  History, 
  Download, 
  QrCode, 
  Loader2, 
  FileSearch, 
  Check, 
  X, 
  Printer, 
  Eye,
  FileSpreadsheet,
  MessageSquare,
  Smartphone,
  Paperclip,
  Trash2,
  Upload,
  ExternalLink,
  User as UserIcon,
  Phone,
  CreditCard,
  AlertCircle,
  Image as ImageIcon,
  Calendar,
  MapPin,
  Building2,
  FileCheck
} from 'lucide-react';
import { api } from '../services/api';
import { Surat, Warga, Setting, User } from '../types';
import { formatDate, getLocalDateYMD, getLocalOffsetDateYMD, cn } from '../lib/utils';
import { exportSuratToExcel, exportSuratToPdf, exportSingleSuratToPdf, formatNomorSuratResmi } from '../utils/exportHelper';
import { openWhatsAppWeb, formatIndonesianPhone, validateIndonesianPhone, formatPhoneDisplay } from '../utils/phoneHelper';
import { SuratKopLogo, BanjarnegaraEmblem } from '../components/OfficialLogo';
import { compressImageFile } from '../utils/imageHelper';

export default function SuratPage({ user }: { user: User }) {
  const canManageStatus = ['admin', 'ketua', 'sekretaris'].includes((user?.ROLE || '').toLowerCase());
  const [data, setData] = useState<Surat[]>([]);
  const [wargaList, setWargaList] = useState<Warga[]>([]);
  const [settings, setSettings] = useState<Setting | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  const [selectedSurat, setSelectedSurat] = useState<Surat | null>(null);
  const [statusModalSurat, setStatusModalSurat] = useState<Surat | null>(null);
  const [newStatus, setNewStatus] = useState<'Proses' | 'Selesai' | 'Ditolak'>('Selesai');
  const [statusNote, setStatusNote] = useState('');
  const [updatingStatus, setUpdatingStatus] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState('Semua');
  const [deleteConfirmSurat, setDeleteConfirmSurat] = useState<Surat | null>(null);
  const [isDeleting, setIsDeleting] = useState(false);
  const [printingPdfId, setPrintingPdfId] = useState<string | null>(null);
  const docInputRef = useRef<HTMLInputElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Logo KOP Surat (dapat diganti oleh pengguna & disimpan)
  const [kopLogo, setKopLogo] = useState<string>(() => {
    try {
      return localStorage.getItem('rt_kop_surat_logo') || '';
    } catch {
      return '';
    }
  });

  const [formData, setFormData] = useState(() => {
    const base = {
      WARGA_ID: '',
      JENIS_SURAT: 'Surat Keterangan Pengantar',
      NAMA_PEMOHON: user.ROLE === 'warga' ? user.NAMA : '',
      NIK: '',
      NOMOR_KK: '',
      TEMPAT_LAHIR: '',
      TANGGAL_LAHIR: '',
      JENIS_KELAMIN: 'Laki-laki',
      KEWARGANEGARAAN: 'WNI',
      AGAMA: 'Islam',
      STATUS_PERKAWINAN: 'Kawin',
      PEKERJAAN: '',
      ALAMAT: '',
      RT: '',
      RW: '',
      KELURAHAN_DESA: '',
      KECAMATAN: '',
      KABUPATEN_KOTA: '',
      NO_WA: '',
      KEPERLUAN: '',
      BERLAKU_MULAI: getLocalDateYMD(),
      BERLAKU_SAMPAI: getLocalOffsetDateYMD(30),
      KETERANGAN_LAIN: 'Surat pengantar ini diberikan untuk melengkapi berkas administrasi.',
      KETERANGAN_TAMBAHAN: '',
      DOKUMEN_PENDUKUNG: '',
      DOKUMEN_NAMA: ''
    };
    try {
      const saved = localStorage.getItem('rt_draft_surat_new');
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed && typeof parsed === 'object') {
          return { ...base, ...parsed };
        }
      }
    } catch {}
    return base;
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
    loadInitialData();
  }, []);

  useEffect(() => {
    if (!isModalOpen) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('rt_draft_surat_new', JSON.stringify(formData));
      } catch {
        try {
          localStorage.setItem(
            'rt_draft_surat_new',
            JSON.stringify({ ...formData, DOKUMEN_PENDUKUNG: '', DOKUMEN_NAMA: '' })
          );
        } catch {}
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [formData, isModalOpen]);

  // Autofill warga pemohon if logged-in as warga
  useEffect(() => {
    if (wargaList.length > 0 && user.ROLE === 'warga' && (!formData.NIK || !formData.NOMOR_KK)) {
      const matched = wargaList.find(w => 
        (user.USERNAME && (w.NIK === user.USERNAME || w.ID_WARGA === user.USERNAME)) ||
        (user.NAMA && w.NAMA_LENGKAP?.trim().toLowerCase() === user.NAMA?.trim().toLowerCase()) ||
        (user.ID_USER && w.ID_WARGA === user.ID_USER)
      );
      if (matched) {
        setFormData(prev => ({
          ...prev,
          WARGA_ID: matched.ID_WARGA,
          NAMA_PEMOHON: matched.NAMA_LENGKAP || prev.NAMA_PEMOHON,
          NIK: matched.NIK || prev.NIK,
          NOMOR_KK: matched.NOMOR_KK || prev.NOMOR_KK,
          NO_WA: matched.HP_WHATSAPP || prev.NO_WA,
          TEMPAT_LAHIR: matched.TEMPAT_LAHIR || prev.TEMPAT_LAHIR,
          TANGGAL_LAHIR: matched.TANGGAL_LAHIR ? matched.TANGGAL_LAHIR.split('T')[0] : prev.TANGGAL_LAHIR,
          JENIS_KELAMIN: matched.JENIS_KELAMIN || prev.JENIS_KELAMIN,
          KEWARGANEGARAAN: matched.KEWARGANEGARAAN || prev.KEWARGANEGARAAN || 'WNI',
          AGAMA: matched.AGAMA || prev.AGAMA,
          STATUS_PERKAWINAN: matched.STATUS_PERKAWINAN || prev.STATUS_PERKAWINAN,
          PEKERJAAN: matched.PEKERJAAN || prev.PEKERJAAN,
          ALAMAT: matched.ALAMAT || prev.ALAMAT || settings?.ALAMAT_LENGKAP || '',
          RT: matched.RT || settings?.RT || '004',
          RW: matched.RW || settings?.RW || '003',
          KELURAHAN_DESA: matched.DESA_KELURAHAN || settings?.KELURAHAN_DESA || 'Kutabanjarnegara',
          KECAMATAN: matched.KECAMATAN || settings?.KECAMATAN || 'Banjarnegara',
          KABUPATEN_KOTA: matched.KABUPATEN_KOTA || settings?.KABUPATEN_KOTA || 'Banjarnegara'
        }));
      }
    }
  }, [wargaList, user, settings]);

  async function loadInitialData() {
    setLoading(true);
    setLoadError(null);
    try {
      const [suratResult, wargaResult, settingsResult] = await Promise.all([
        api.fetch('getSurat'),
        api.fetch('getWarga'),
        api.fetch('getSettings')
      ]);
      setData(Array.isArray(suratResult) ? suratResult : []);
      setWargaList(Array.isArray(wargaResult) ? wargaResult : []);
      if (Array.isArray(settingsResult) && settingsResult.length > 0) {
        const s = settingsResult[0];
        setSettings(s);
        if (typeof s.LOGO_KOP_SURAT === 'string' && s.LOGO_KOP_SURAT.trim()) {
          setKopLogo(s.LOGO_KOP_SURAT);
          try {
            localStorage.setItem('rt_kop_surat_logo', s.LOGO_KOP_SURAT);
          } catch {}
        }
      }
    } catch (err: any) {
      console.error(err);
      setLoadError(err?.message || 'Gagal memuat data layanan persuratan.');
    } finally {
      setLoading(false);
    }
  }

  async function loadData() {
    try {
      const result = await api.fetch('getSurat');
      setData(Array.isArray(result) ? result : []);
    } catch (err) {
      console.error(err);
    }
  }

  const handleDeleteSurat = async (surat: Surat) => {
    if (!surat?.ID_SURAT) return;
    setIsDeleting(true);
    try {
      const res: any = await api.deleteSurat(surat.ID_SURAT);
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menghapus data surat');
      }
      setData(prev => prev.filter(item => item.ID_SURAT !== surat.ID_SURAT));
      if (selectedSurat?.ID_SURAT === surat.ID_SURAT) {
        setIsPreviewOpen(false);
        setSelectedSurat(null);
      }
      setDeleteConfirmSurat(null);
      showToast('success', 'Permohonan surat berhasil dihapus.');
    } catch (err: any) {
      showToast('error', 'Gagal menghapus data surat: ' + (err.message || 'Terjadi kesalahan sistem'));
    } finally {
      setIsDeleting(false);
    }
  };

  const handleSelectWarga = (wargaId: string) => {
    const w = wargaList.find(item => item.ID_WARGA === wargaId);
    if (w) {
      setFormData(prev => ({
        ...prev,
        WARGA_ID: w.ID_WARGA,
        NAMA_PEMOHON: w.NAMA_LENGKAP || prev.NAMA_PEMOHON,
        NIK: w.NIK || prev.NIK,
        NOMOR_KK: w.NOMOR_KK || prev.NOMOR_KK,
        NO_WA: w.HP_WHATSAPP || prev.NO_WA,
        TEMPAT_LAHIR: w.TEMPAT_LAHIR || prev.TEMPAT_LAHIR,
        TANGGAL_LAHIR: w.TANGGAL_LAHIR ? w.TANGGAL_LAHIR.split('T')[0] : prev.TANGGAL_LAHIR,
        JENIS_KELAMIN: w.JENIS_KELAMIN || prev.JENIS_KELAMIN,
        KEWARGANEGARAAN: w.KEWARGANEGARAAN || prev.KEWARGANEGARAAN || 'WNI',
        AGAMA: w.AGAMA || prev.AGAMA,
        STATUS_PERKAWINAN: w.STATUS_PERKAWINAN || prev.STATUS_PERKAWINAN,
        PEKERJAAN: w.PEKERJAAN || prev.PEKERJAAN,
        ALAMAT: w.ALAMAT || prev.ALAMAT || settings?.ALAMAT_LENGKAP || '',
        RT: w.RT || settings?.RT || '004',
        RW: w.RW || settings?.RW || '003',
        KELURAHAN_DESA: w.DESA_KELURAHAN || settings?.KELURAHAN_DESA || 'Kutabanjarnegara',
        KECAMATAN: w.KECAMATAN || settings?.KECAMATAN || 'Banjarnegara',
        KABUPATEN_KOTA: w.KABUPATEN_KOTA || settings?.KABUPATEN_KOTA || 'Banjarnegara'
      }));
      setErrors(prev => ({ ...prev, NAMA_PEMOHON: '', NIK: '', NO_WA: '' }));
    } else {
      setFormData(prev => ({ ...prev, WARGA_ID: '' }));
    }
  };

  // Handler untuk mengganti Logo KOP Surat
  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      showToast('error', 'Ukuran berkas logo maksimal 5MB');
      return;
    }
    try {
      const compressed = await compressImageFile(file, 450, 0.85);
      setKopLogo(compressed);
      try {
        localStorage.setItem('rt_kop_surat_logo', compressed);
      } catch (err) {
        console.warn('localStorage logo error:', err);
      }
      if (canManageStatus) {
        await api.fetch('updateSettings', { LOGO_KOP_SURAT: compressed }).catch(() => {});
      }
      showToast('success', 'Logo KOP Surat berhasil diperbarui.');
    } catch {
      showToast('error', 'Gagal memproses file logo. Pastikan file berupa gambar JPG/PNG.');
    }
  };

  const handleDocUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 8 * 1024 * 1024) {
      showToast('error', 'Ukuran berkas dokumen pendukung maksimal 8MB');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      setFormData(prev => ({ 
        ...prev, 
        DOKUMEN_PENDUKUNG: reader.result as string,
        DOKUMEN_NAMA: file.name
      }));
    };
    reader.readAsDataURL(file);
  };

  const handleRemoveDoc = () => {
    setFormData(prev => ({ ...prev, DOKUMEN_PENDUKUNG: '', DOKUMEN_NAMA: '' }));
    if (docInputRef.current) docInputRef.current.value = '';
  };

  const validateField = (name: string, value: any) => {
    let error = '';
    if (name === 'NAMA_PEMOHON') {
      if (!value || !String(value).trim()) error = 'Nama pemohon wajib diisi';
    } else if (name === 'NIK') {
      if (!value || !String(value).trim()) error = 'NIK pemohon wajib diisi';
      else if (String(value).trim().length < 8) error = 'NIK minimal 8 digit';
    } else if (name === 'NO_WA') {
      error = validateIndonesianPhone(value, true);
    } else if (name === 'KEPERLUAN') {
      if (!value || !String(value).trim()) error = 'Keperluan / perihal surat wajib diisi';
      else if (String(value).trim().length < 4) error = 'Keperluan terlalu singkat';
    }
    
    setErrors(prev => ({ ...prev, [name]: error }));
    return error;
  };

  const handleSave = async () => {
    const e1 = validateField('NAMA_PEMOHON', formData.NAMA_PEMOHON);
    const e2 = validateField('NIK', formData.NIK);
    const e3 = validateField('NO_WA', formData.NO_WA);
    const e4 = validateField('KEPERLUAN', formData.KEPERLUAN);

    if (e1 || e2 || e3 || e4) {
      showToast('error', 'Mohon lengkapi seluruh formulir permohonan surat dengan benar.');
      return;
    }

    setSaving(true);
    try {
      const cleanPhone = formatIndonesianPhone(formData.NO_WA);
      const generatedNoSurat = `SRT/${new Date().getFullYear()}/${Math.floor(1000 + Math.random() * 9000)}`;
      const payload = {
        TANGGAL: getLocalDateYMD(),
        WARGA_ID: formData.WARGA_ID || user.ID_USER || '',
        JENIS_SURAT: formData.JENIS_SURAT,
        KEPERLUAN: formData.KEPERLUAN.trim(),
        STATUS: 'Proses' as const,
        NOMOR_SURAT: generatedNoSurat,
        NAMA_PEMOHON: formData.NAMA_PEMOHON.trim(),
        NAMA_LENGKAP: formData.NAMA_PEMOHON.trim(),
        NIK: formData.NIK.trim(),
        NOMOR_KK: formData.NOMOR_KK.trim(),
        TEMPAT_LAHIR: formData.TEMPAT_LAHIR.trim(),
        TANGGAL_LAHIR: formData.TANGGAL_LAHIR,
        JENIS_KELAMIN: formData.JENIS_KELAMIN,
        KEWARGANEGARAAN: formData.KEWARGANEGARAAN,
        AGAMA: formData.AGAMA,
        STATUS_PERKAWINAN: formData.STATUS_PERKAWINAN,
        PEKERJAAN: formData.PEKERJAAN.trim(),
        ALAMAT: formData.ALAMAT.trim(),
        RT: formData.RT.trim() || settings?.RT || '004',
        RW: formData.RW.trim() || settings?.RW || '003',
        KELURAHAN_DESA: formData.KELURAHAN_DESA.trim() || settings?.KELURAHAN_DESA || 'Kutabanjarnegara',
        KECAMATAN: formData.KECAMATAN.trim() || settings?.KECAMATAN || 'Banjarnegara',
        KABUPATEN_KOTA: formData.KABUPATEN_KOTA.trim() || settings?.KABUPATEN_KOTA || 'Banjarnegara',
        HP_WHATSAPP: cleanPhone,
        NO_WA: cleanPhone,
        BERLAKU_MULAI: formData.BERLAKU_MULAI,
        BERLAKU_SAMPAI: formData.BERLAKU_SAMPAI,
        KETERANGAN_LAIN: formData.KETERANGAN_LAIN.trim(),
        KETERANGAN_TAMBAHAN: formData.KETERANGAN_TAMBAHAN.trim(),
        CATATAN: formData.KETERANGAN_TAMBAHAN.trim(),
        DOKUMEN_PENDUKUNG: formData.DOKUMEN_PENDUKUNG || '',
        DOKUMEN_NAMA: formData.DOKUMEN_NAMA || ''
      };

      const res: any = await api.fetch('tambahSurat', { data: payload });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal mengajukan surat');
      }

      try {
        localStorage.removeItem('rt_draft_surat_new');
      } catch {}
      setIsModalOpen(false);
      setFormData({
        WARGA_ID: '',
        JENIS_SURAT: 'Surat Keterangan Pengantar',
        NAMA_PEMOHON: user.ROLE === 'warga' ? user.NAMA : '',
        NIK: '',
        NOMOR_KK: '',
        TEMPAT_LAHIR: '',
        TANGGAL_LAHIR: '',
        JENIS_KELAMIN: 'Laki-laki',
        KEWARGANEGARAAN: 'WNI',
        AGAMA: 'Islam',
        STATUS_PERKAWINAN: 'Kawin',
        PEKERJAAN: '',
        ALAMAT: '',
        RT: '',
        RW: '',
        KELURAHAN_DESA: '',
        KECAMATAN: '',
        KABUPATEN_KOTA: '',
        NO_WA: '',
        KEPERLUAN: '',
        BERLAKU_MULAI: getLocalDateYMD(),
        BERLAKU_SAMPAI: getLocalOffsetDateYMD(30),
        KETERANGAN_LAIN: 'Surat pengantar ini diberikan untuk melengkapi berkas administrasi.',
        KETERANGAN_TAMBAHAN: '',
        DOKUMEN_PENDUKUNG: '',
        DOKUMEN_NAMA: ''
      });
      showToast('success', 'Pengajuan surat berhasil dikirim dan sedang diproses.');
      loadData();
    } catch (err: any) {
      showToast('error', 'Gagal mengajukan surat: ' + (err.message || 'Periksa koneksi server'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handlePrint = () => {
    window.print();
  };

  const handlePrintPdf = async (surat: Surat) => {
    if (!surat) return;
    setPrintingPdfId(surat.ID_SURAT);
    try {
      await exportSingleSuratToPdf(
        surat,
        wargaList,
        settings,
        kopLogo || surat.LOGO_URL || settings?.LOGO_KOP_SURAT
      );
      showToast('success', 'Surat berhasil dicetak / diunduh sebagai file PDF.');
    } catch (err: any) {
      showToast('error', 'Gagal membuat file PDF surat: ' + (err?.message || 'Terjadi kesalahan'));
    } finally {
      setPrintingPdfId(null);
    }
  };

  const handleUpdateSuratStatus = async () => {
    if (!statusModalSurat) return;
    setUpdatingStatus(true);
    try {
      const warga = wargaList.find(w => w.ID_WARGA === statusModalSurat.WARGA_ID);
      const suratAny = statusModalSurat as any;
      const res: any = await api.fetch('updateSurat', {
        id: statusModalSurat.ID_SURAT,
        ID_SURAT: statusModalSurat.ID_SURAT,
        STATUS: newStatus,
        status: newStatus,
        ALASAN: statusNote,
        CATATAN: statusNote,
        JENIS_SURAT: statusModalSurat.JENIS_SURAT,
        NOMOR_SURAT: statusModalSurat.NOMOR_SURAT,
        WARGA_ID: statusModalSurat.WARGA_ID,
        NAMA_LENGKAP: warga?.NAMA_LENGKAP || suratAny.NAMA_LENGKAP || 'Warga Pemohon',
        HP_WHATSAPP: warga?.HP_WHATSAPP || suratAny.HP_WHATSAPP || '',
        PETUGAS: `${user.NAMA} (${user.ROLE})`,
        NOTIFY_PENGURUS: true
      });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal memperbarui status surat');
      }
      await loadData();
      setStatusModalSurat(null);
      setStatusNote('');
      showToast('success', `Status surat berhasil diperbarui menjadi ${newStatus}.`);
    } catch (err: any) {
      showToast('error', 'Gagal memproses pengajuan surat: ' + (err.message || 'Periksa koneksi'));
    } finally {
      setUpdatingStatus(false);
    }
  };

  const filteredSurat = useMemo(() => {
    return data.filter(s => {
      const warga = wargaList.find(w => w.ID_WARGA === s.WARGA_ID);
      const searchStr = `${s.JENIS_SURAT} ${s.NOMOR_SURAT} ${warga?.NAMA_LENGKAP || ''} ${s.KEPERLUAN}`.toLowerCase();
      const matchesSearch = !searchTerm || searchStr.includes(searchTerm.toLowerCase());
      const matchesStatus = statusFilter === 'Semua' || s.STATUS === statusFilter;
      return matchesSearch && matchesStatus;
    });
  }, [data, wargaList, searchTerm, statusFilter]);

  return (
    <div className="space-y-8">
      <AnimatePresence>
        {toastMsg && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={cn(
              "p-3.5 rounded-xl text-xs font-bold flex items-center justify-between shadow-xs border print:hidden",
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
      {loadError && !loading && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3 print:hidden">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>{loadError}</span>
          </div>
          <button
            type="button"
            onClick={loadInitialData}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}
      {/* Top Banner */}
      <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm relative overflow-hidden flex flex-col md:flex-row items-center justify-between gap-6 print:hidden">
        <div className="relative z-10 text-center md:text-left">
          <h2 className="text-xl font-bold text-slate-800 tracking-tight mb-2 uppercase text-left italic">Layanan Administrasi Digital</h2>
          <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest mb-4 opacity-60 text-left">Citizen Service Portal v2</p>
          <p className="text-sm text-slate-600 font-medium max-w-lg mb-6 text-left">Ajukan surat pengantar atau keterangan domisili aman & cepat dengan verifikasi digital.</p>
          <button 
            onClick={() => {
              setErrors({});
              setIsModalOpen(true);
            }}
            className="flex items-center gap-2 px-8 py-3 bg-brand-primary text-white rounded-lg hover:bg-brand-hover transition-all shadow-md text-xs font-bold uppercase tracking-widest"
          >
            <Send size={18} />
            Ajukan Surat Baru
          </button>
        </div>
        <FileText size={160} className="absolute -right-6 -bottom-10 text-brand-primary/10 -rotate-12 select-none pointer-events-none" />
      </div>

      {/* Main Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-4 gap-8 print:hidden">
        {/* Status Tracker */}
        <div className="lg:col-span-3 space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 ml-2">
            <h3 className="text-lg font-bold text-slate-800 flex items-center gap-2">
              <History size={20} className="text-emerald-600" />
              Riwayat & Status Pengajuan
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative">
                <FileSearch size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                <input 
                  type="text" 
                  placeholder="Cari surat / pemohon..."
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  className="pl-9 pr-4 py-1.5 bg-white border border-slate-200 rounded-lg text-xs font-bold uppercase tracking-wider outline-none focus:ring-1 focus:ring-emerald-500 w-52 transition-all"
                />
              </div>

              {/* Export Buttons */}
              <button 
                type="button"
                disabled={loading || filteredSurat.length === 0}
                onClick={() => exportSuratToExcel(filteredSurat, wargaList, { statusFilter, searchTerm }, settings)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-bold uppercase tracking-wider disabled:opacity-50 shadow-xs"
                title={`Export ${filteredSurat.length} data pengajuan surat ke Excel (.xlsx)`}
              >
                <FileSpreadsheet size={14} />
                <span>Excel</span>
              </button>

              <button 
                type="button"
                disabled={loading || filteredSurat.length === 0}
                onClick={() => exportSuratToPdf(filteredSurat, wargaList, { statusFilter, searchTerm }, settings)}
                className="flex items-center gap-1.5 px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors text-xs font-bold uppercase tracking-wider disabled:opacity-50 shadow-xs"
                title={`Export ${filteredSurat.length} data pengajuan surat ke PDF`}
              >
                <FileText size={14} />
                <span>PDF</span>
              </button>
            </div>
          </div>

          {/* Status Tabs */}
          <div className="flex items-center gap-1 bg-slate-100/50 p-1 rounded-xl w-fit ml-2">
            {['Semua', 'Proses', 'Selesai', 'Ditolak'].map((s) => (
              <button
                key={s}
                onClick={() => setStatusFilter(s)}
                className={cn(
                  "px-4 py-1.5 rounded-lg text-[9px] font-black uppercase tracking-[0.15em] transition-all",
                  statusFilter === s ? "bg-white text-emerald-700 shadow-sm" : "text-slate-400 hover:text-slate-600"
                )}
              >
                {s}
              </button>
            ))}
          </div>
          
          <div className="space-y-3">
            {loading ? (
              Array(3).fill(0).map((_, i) => (
                <div key={i} className="h-20 bg-white border border-slate-200 rounded-xl animate-pulse"></div>
              ))
            ) : (() => {
              if (filteredSurat.length === 0) {
                return (
                  <div className="bg-white p-12 rounded-xl border border-slate-200 text-center">
                    <FileSearch size={40} className="text-slate-100 mx-auto mb-4" />
                    <p className="text-slate-400 font-bold uppercase tracking-widest text-[10px]">
                      {data.length === 0 ? "Belum ada riwayat pengajuan" : "Data tidak ditemukan"}
                    </p>
                  </div>
                );
              }

              return filteredSurat.map((s) => {
                const warga = wargaList.find(w => w.ID_WARGA === s.WARGA_ID);
                return (
                  <div key={s.ID_SURAT} className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm hover:border-emerald-200 transition-all flex flex-col md:flex-row md:items-center justify-between gap-4">
                    <div className="flex items-center gap-4">
                      <div className={cn(
                        "w-10 h-10 rounded-lg flex items-center justify-center",
                        s.STATUS === 'Selesai' ? "bg-emerald-100 text-emerald-600 shadow-inner" : 
                        s.STATUS === 'Ditolak' ? "bg-red-100 text-red-600" :
                        "bg-orange-100 text-orange-600 shadow-sm"
                      )}>
                        {s.STATUS === 'Selesai' ? <CheckCircle2 size={20} /> : 
                         s.STATUS === 'Ditolak' ? <X size={20} /> : 
                         <Loader2 className="animate-spin" size={20} />}
                      </div>
                      <div>
                        <div className="flex items-center gap-2 mb-0.5">
                          <h4 className="text-sm font-black text-slate-800 uppercase tracking-tight italic">{s.JENIS_SURAT}</h4>
                          <span className={cn(
                            "px-2 py-0.5 rounded text-[8px] font-black uppercase tracking-widest",
                            s.STATUS === 'Selesai' ? "bg-emerald-50 text-emerald-600" :
                            s.STATUS === 'Ditolak' ? "bg-red-50 text-red-600" :
                            "bg-orange-50 text-orange-600"
                          )}>
                            {s.STATUS}
                          </span>
                        </div>
                        <p className="text-[10px] font-black text-slate-400 tracking-wider uppercase">{s.NOMOR_SURAT || 'PENDING_APPROVAL'}</p>
                        <div className="flex flex-wrap items-center gap-1.5 mt-0.5">
                          {((s as any).NAMA_PEMOHON || (s as any).NAMA_LENGKAP || warga?.NAMA_LENGKAP) && (
                            <span className="text-[9px] font-bold text-emerald-700 uppercase">
                              {(s as any).NAMA_PEMOHON || (s as any).NAMA_LENGKAP || warga?.NAMA_LENGKAP}
                            </span>
                          )}
                          {((s as any).NIK || warga?.NIK) && (
                            <span className="text-[9px] font-mono text-slate-400">
                              • NIK: {(s as any).NIK || warga?.NIK}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="hidden md:block h-10 w-px bg-slate-100"></div>

                    <div className="md:flex-1">
                      <p className="text-[10px] font-black text-slate-400 uppercase tracking-widest mb-1">Keperluan</p>
                      <p className="text-xs font-bold text-slate-700 italic uppercase">"{s.KEPERLUAN}"</p>
                      {((s as any).KETERANGAN_TAMBAHAN || (s as any).CATATAN) && (
                        <p className="text-[10px] text-slate-500 mt-1">
                          Ket: {(s as any).KETERANGAN_TAMBAHAN || (s as any).CATATAN}
                        </p>
                      )}
                      {(s as any).DOKUMEN_PENDUKUNG && (
                        <div className="mt-1 flex items-center gap-1 text-[10px] text-emerald-700 font-bold">
                          <Paperclip size={12} />
                          <span>Dokumen Pendukung Terlampir</span>
                        </div>
                      )}
                    </div>

                    <div className="flex items-center justify-between md:justify-end gap-6 mt-2 md:mt-0 pt-4 md:pt-0 border-t md:border-t-0 border-slate-50">
                      <div className="text-right">
                        <p className="text-[10px] font-black text-slate-400 uppercase tracking-tighter">Diajukan</p>
                        <p className="text-[10px] font-bold text-slate-600">{formatDate(s.TANGGAL)}</p>
                      </div>
                      <div className="flex items-center gap-2">
                        {/* Tombol Kirim WA Web ke Pemohon */}
                        {((s as any).HP_WHATSAPP || (s as any).NO_WA || warga?.HP_WHATSAPP) && (
                          <button
                            type="button"
                            onClick={() => {
                              const phone = (s as any).HP_WHATSAPP || (s as any).NO_WA || warga?.HP_WHATSAPP || '';
                              const nama = (s as any).NAMA_PEMOHON || (s as any).NAMA_LENGKAP || warga?.NAMA_LENGKAP || 'Warga Pemohon';
                              const text = 
                                `Halo Bapak/Ibu *${nama}*,\n\n` +
                                `Mengenai permohonan surat *${s.JENIS_SURAT}* (${s.NOMOR_SURAT || 'Dalam Proses'}):\n` +
                                `Status saat ini: *${s.STATUS}*.\n` +
                                ((s as any).CATATAN || (s as any).KETERANGAN_TAMBAHAN ? `Catatan Pengurus: ${(s as any).CATATAN || (s as any).KETERANGAN_TAMBAHAN}\n\n` : '\n') +
                                `Salam,\nPengurus RT`;
                              openWhatsAppWeb(phone, text);
                            }}
                            className="flex items-center gap-1 px-2.5 py-1.5 bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 rounded-lg text-xs font-bold transition-all cursor-pointer shadow-2xs"
                            title="Kirim pesan status via WhatsApp Web ke nomor pemohon"
                          >
                            <MessageSquare size={13} />
                            <span className="hidden xl:inline">Kirim WA</span>
                          </button>
                        )}
                        {canManageStatus && (
                          <button
                            onClick={() => {
                              setStatusModalSurat(s);
                              setNewStatus((s.STATUS as any) === 'Selesai' ? 'Selesai' : (s.STATUS as any) === 'Ditolak' ? 'Ditolak' : 'Proses');
                              setStatusNote((s as any).CATATAN || (s as any).ALASAN || '');
                            }}
                            className="flex items-center gap-1.5 px-3 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg text-xs font-bold transition-all shadow-xs cursor-pointer"
                            title="Proses pengajuan surat dan kirim notifikasi WhatsApp ke pemohon"
                          >
                            <MessageSquare size={14} />
                            <span className="hidden sm:inline">Proses WA</span>
                          </button>
                        )}
                        {s.STATUS === 'Selesai' && (
                          <button 
                            onClick={() => {
                              setSelectedSurat(s);
                              setIsPreviewOpen(true);
                            }}
                            className="p-2 bg-emerald-50 text-emerald-600 rounded-lg hover:bg-emerald-100 transition-colors shadow-sm" 
                            title="Lihat & Cetak"
                          >
                            <Eye size={18} />
                          </button>
                        )}
                        <button
                          type="button"
                          disabled={printingPdfId === s.ID_SURAT}
                          onClick={() => handlePrintPdf(s)}
                          className="flex items-center gap-1 px-2.5 py-1.5 bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 rounded-lg text-xs font-bold transition-all cursor-pointer disabled:opacity-50"
                          title="Cetak Surat ke PDF"
                        >
                          {printingPdfId === s.ID_SURAT ? (
                            <Loader2 size={14} className="animate-spin" />
                          ) : (
                            <Download size={14} />
                          )}
                          <span className="hidden xl:inline">Cetak PDF</span>
                        </button>
                        <button 
                          onClick={() => {
                            setSelectedSurat(s);
                            setIsPreviewOpen(true);
                          }}
                          className="p-2 bg-slate-50 text-slate-400 rounded-lg hover:bg-slate-100 transition-colors" 
                          title="Detail Info"
                        >
                          <FileText size={18} />
                        </button>
                        {user.ROLE?.toLowerCase() === 'admin' && (
                          <button 
                            type="button"
                            onClick={() => setDeleteConfirmSurat(s)}
                            className="p-2 bg-rose-50 text-rose-600 rounded-lg hover:bg-rose-100 transition-colors border border-rose-200 cursor-pointer" 
                            title="Hapus Permohonan Surat (Khusus Akun Admin)"
                          >
                            <Trash2 size={18} />
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              });
            })()}
          </div>
        </div>

        {/* Requirements Box */}
        <div className="space-y-6">
          <div className="bg-emerald-950 p-8 rounded-xl text-white overflow-hidden relative shadow-lg shadow-emerald-900/20">
             <h4 className="text-sm font-bold mb-6 flex items-center gap-2 uppercase tracking-widest">
                <FileText size={16} className="text-emerald-500" />
                Persyaratan
             </h4>
             <ul className="space-y-4 text-xs font-bold uppercase tracking-widest text-emerald-300">
                <li className="flex gap-3">
                  <Check size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  KTP & KK Berwarna
                </li>
                <li className="flex gap-3">
                  <Check size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  Terdaftar di RT.ID
                </li>
                <li className="flex gap-3">
                  <Check size={14} className="text-emerald-500 shrink-0 mt-0.5" />
                  Alasan Keperluan
                </li>
             </ul>
             <QrCode size={100} className="absolute -right-6 -bottom-6 opacity-10" />
          </div>

          <div className="bg-white p-6 rounded-xl border border-slate-200">
             <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest mb-3">Keamanan Digital</p>
             <p className="text-[11px] text-slate-500 leading-relaxed font-bold uppercase tracking-tight">
               E-Signatures and QR verification are powered by Geometric Balance security protocols.
             </p>
          </div>
        </div>
      </div>

      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 overflow-y-auto">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => !saving && setIsModalOpen(false)}
              className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden shadow-emerald-950/20 my-8 max-h-[90vh] flex flex-col"
            >
              {/* Header */}
              <div className="bg-emerald-950 px-6 py-5 flex justify-between items-center text-white shrink-0">
                <div className="flex items-center gap-3">
                  <div className="w-9 h-9 rounded-xl bg-emerald-800/80 flex items-center justify-center text-emerald-300">
                    <FileText size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">
                      Form Permohonan Surat
                    </h3>
                    <p className="text-[10px] text-emerald-300">
                      Layanan administrasi persuratan resmi warga RT
                    </p>
                  </div>
                </div>
                {!saving && (
                  <button 
                    onClick={() => setIsModalOpen(false)} 
                    className="p-1.5 hover:bg-emerald-900 rounded-lg text-emerald-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={20} />
                  </button>
                )}
              </div>
              
              {/* Scrollable Form Body */}
              <div className="p-6 md:p-8 space-y-5 overflow-y-auto flex-1">
                {/* 1. Jenis Surat */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                    <FileText size={14} className="text-emerald-600" />
                    <span>Jenis Surat <span className="text-red-500">*</span></span>
                  </label>
                  <select 
                    value={formData.JENIS_SURAT}
                    onChange={(e) => setFormData({ ...formData, JENIS_SURAT: e.target.value })}
                    className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 transition-all cursor-pointer"
                  >
                    <option value="Surat Pengantar KTP / Kartu Keluarga">Surat Pengantar KTP / Kartu Keluarga</option>
                    <option value="Surat Keterangan Domisili">Surat Keterangan Domisili</option>
                    <option value="Surat Pengantar SKCK (Catatan Kepolisian)">Surat Pengantar SKCK (Catatan Kepolisian)</option>
                    <option value="Surat Keterangan Usaha (SKU)">Surat Keterangan Usaha (SKU)</option>
                    <option value="Surat Keterangan Belum Menikah">Surat Keterangan Belum Menikah</option>
                    <option value="Surat Keterangan Tidak Mampu (SKTM)">Surat Keterangan Tidak Mampu (SKTM)</option>
                    <option value="Surat Izin Keramaian / Kegiatan Warga">Surat Izin Keramaian / Kegiatan Warga</option>
                    <option value="Surat Keterangan Kelahiran">Surat Keterangan Kelahiran</option>
                    <option value="Surat Keterangan Kematian">Surat Keterangan Kematian</option>
                    <option value="Surat Keterangan Pindah Domisili">Surat Keterangan Pindah Domisili</option>
                    <option value="Surat Pengantar Nikah (N1-N4)">Surat Pengantar Nikah (N1-N4)</option>
                    <option value="Lainnya">Lainnya</option>
                  </select>
                </div>

                {/* Helper: Pilih dari Data Warga */}
                {wargaList.length > 0 && (
                  <div className="p-3 bg-emerald-50/60 border border-emerald-100 rounded-xl">
                    <div className="flex items-center justify-between mb-1.5">
                      <span className="text-[11px] font-bold text-emerald-800 flex items-center gap-1.5">
                        <UserIcon size={13} />
                        Isi Cepat dari Data Warga Terdaftar (Opsional):
                      </span>
                    </div>
                    <select
                      value={formData.WARGA_ID}
                      onChange={(e) => handleSelectWarga(e.target.value)}
                      className="w-full px-3 py-2 bg-white border border-emerald-200 rounded-lg text-xs font-semibold text-slate-700 outline-none focus:ring-1 focus:ring-emerald-500 cursor-pointer"
                    >
                      <option value="">-- Ketik manual atau pilih warga di sini --</option>
                      {wargaList.map((w, idx) => (
                        <option key={w.ID_WARGA ? `form-w-${w.ID_WARGA}` : `form-w-${w.NIK || idx}`} value={w.ID_WARGA}>
                          {w.NAMA_LENGKAP} • NIK: {w.NIK || '-'} • WA: {w.HP_WHATSAPP || '-'}
                        </option>
                      ))}
                    </select>
                  </div>
                )}

                {/* Section: Data Identitas Pemohon */}
                <div className="pt-2 border-t border-slate-100 space-y-4">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black flex items-center justify-center">1</span>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">Data Identitas Pemohon</h4>
                  </div>

                  {/* Nama Pemohon & NIK */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <UserIcon size={14} className="text-slate-400" />
                        <span>Nama Lengkap <span className="text-red-500">*</span></span>
                      </label>
                      <input
                        type="text"
                        value={formData.NAMA_PEMOHON}
                        onChange={(e) => {
                          setFormData({ ...formData, NAMA_PEMOHON: e.target.value });
                          if (errors.NAMA_PEMOHON) setErrors({ ...errors, NAMA_PEMOHON: '' });
                        }}
                        placeholder="Nama lengkap sesuai KTP"
                        className={cn(
                          "w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-slate-800 outline-none transition-all uppercase",
                          errors.NAMA_PEMOHON ? "border-red-300 focus:ring-2 focus:ring-red-500/20" : "border-slate-200 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                        )}
                      />
                      {errors.NAMA_PEMOHON && (
                        <p className="text-[10px] font-bold text-red-500 flex items-center gap-1">
                          <AlertCircle size={10} />
                          {errors.NAMA_PEMOHON}
                        </p>
                      )}
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <CreditCard size={14} className="text-slate-400" />
                        <span>NIK Pemohon (No. KTP) <span className="text-red-500">*</span></span>
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={formData.NIK}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^0-9]/g, '');
                          setFormData({ ...formData, NIK: val });
                          if (errors.NIK) setErrors({ ...errors, NIK: '' });
                        }}
                        placeholder="16 digit NIK"
                        className={cn(
                          "w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-slate-800 outline-none transition-all font-mono",
                          errors.NIK ? "border-red-300 focus:ring-2 focus:ring-red-500/20" : "border-slate-200 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                        )}
                      />
                      {errors.NIK && (
                        <p className="text-[10px] font-bold text-red-500 flex items-center gap-1">
                          <AlertCircle size={10} />
                          {errors.NIK}
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Nomor KK & Jenis Kelamin */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <CreditCard size={14} className="text-slate-400" />
                        <span>Nomor Kartu Keluarga (KK)</span>
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={formData.NOMOR_KK}
                        onChange={(e) => {
                          const val = e.target.value.replace(/[^0-9]/g, '');
                          setFormData({ ...formData, NOMOR_KK: val });
                        }}
                        placeholder="16 digit Nomor KK"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none transition-all font-mono focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Jenis Kelamin</label>
                      <select
                        value={formData.JENIS_KELAMIN}
                        onChange={(e) => setFormData({ ...formData, JENIS_KELAMIN: e.target.value as any })}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600 cursor-pointer"
                      >
                        <option value="Laki-laki">Laki-laki (Lk)</option>
                        <option value="Perempuan">Perempuan (Pr)</option>
                      </select>
                    </div>
                  </div>

                  {/* Tempat & Tanggal Lahir */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Tempat Lahir</label>
                      <input
                        type="text"
                        value={formData.TEMPAT_LAHIR}
                        onChange={(e) => setFormData({ ...formData, TEMPAT_LAHIR: e.target.value })}
                        placeholder="Contoh: Banjarnegara"
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none transition-all uppercase focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                        <Calendar size={14} className="text-slate-400" />
                        <span>Tanggal Lahir</span>
                      </label>
                      <input
                        type="date"
                        value={formData.TANGGAL_LAHIR}
                        onChange={(e) => setFormData({ ...formData, TANGGAL_LAHIR: e.target.value })}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      />
                    </div>
                  </div>

                  {/* Agama, Kewarganegaraan, Status Perkawinan & Pekerjaan */}
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Agama</label>
                      <select
                        value={formData.AGAMA}
                        onChange={(e) => setFormData({ ...formData, AGAMA: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                      >
                        <option value="Islam">Islam</option>
                        <option value="Kristen">Kristen</option>
                        <option value="Katolik">Katolik</option>
                        <option value="Hindu">Hindu</option>
                        <option value="Buddha">Buddha</option>
                        <option value="Konghucu">Konghucu</option>
                        <option value="Lainnya">Lainnya</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Kewarganegaraan</label>
                      <select
                        value={formData.KEWARGANEGARAAN}
                        onChange={(e) => setFormData({ ...formData, KEWARGANEGARAAN: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                      >
                        <option value="WNI">WNI</option>
                        <option value="WNA">WNA</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Status Kawin</label>
                      <select
                        value={formData.STATUS_PERKAWINAN}
                        onChange={(e) => setFormData({ ...formData, STATUS_PERKAWINAN: e.target.value })}
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20 cursor-pointer"
                      >
                        <option value="Kawin">Kawin</option>
                        <option value="Belum Kawin">Belum Kawin</option>
                        <option value="Cerai Hidup">Cerai Hidup</option>
                        <option value="Cerai Mati">Cerai Mati</option>
                      </select>
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Pekerjaan</label>
                      <input
                        type="text"
                        value={formData.PEKERJAAN}
                        onChange={(e) => setFormData({ ...formData, PEKERJAAN: e.target.value })}
                        placeholder="Contoh: Karyawan Swasta"
                        className="w-full px-3 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none transition-all uppercase focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>
                </div>

                {/* Section: Tempat Tinggal & Kontak */}
                <div className="pt-2 border-t border-slate-100 space-y-4">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black flex items-center justify-center">2</span>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">Alamat Tempat Tinggal & Kontak</h4>
                  </div>

                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <MapPin size={14} className="text-slate-400" />
                      <span>Alamat Jalan / Dusun / Gang</span>
                    </label>
                    <input
                      type="text"
                      value={formData.ALAMAT}
                      onChange={(e) => setFormData({ ...formData, ALAMAT: e.target.value })}
                      placeholder="Contoh: Jl. Jend. Sudirman, Gang Kebaon"
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none transition-all focus:ring-2 focus:ring-emerald-500/20 uppercase"
                    />
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">RT</label>
                      <input
                        type="text"
                        value={formData.RT}
                        onChange={(e) => setFormData({ ...formData, RT: e.target.value })}
                        placeholder="004"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">RW</label>
                      <input
                        type="text"
                        value={formData.RW}
                        onChange={(e) => setFormData({ ...formData, RW: e.target.value })}
                        placeholder="003"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none font-mono"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Kelurahan</label>
                      <input
                        type="text"
                        value={formData.KELURAHAN_DESA}
                        onChange={(e) => setFormData({ ...formData, KELURAHAN_DESA: e.target.value })}
                        placeholder="Kutabanjarnegara"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none uppercase"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Kecamatan</label>
                      <input
                        type="text"
                        value={formData.KECAMATAN}
                        onChange={(e) => setFormData({ ...formData, KECAMATAN: e.target.value })}
                        placeholder="Banjarnegara"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none uppercase"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-[10px] font-bold text-slate-500 uppercase">Kabupaten</label>
                      <input
                        type="text"
                        value={formData.KABUPATEN_KOTA}
                        onChange={(e) => setFormData({ ...formData, KABUPATEN_KOTA: e.target.value })}
                        placeholder="Banjarnegara"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none uppercase"
                      />
                    </div>
                  </div>

                  {/* No. WA */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                      <span className="flex items-center gap-1.5">
                        <Phone size={14} className="text-emerald-600" />
                        <span>No. WhatsApp Aktif <span className="text-red-500">*</span></span>
                      </span>
                      {formData.NO_WA && (
                        <span className="text-[11px] font-mono text-emerald-700">
                          {formatPhoneDisplay(formData.NO_WA)}
                        </span>
                      )}
                    </label>
                    <input
                      type="tel"
                      value={formData.NO_WA}
                      onChange={(e) => {
                        setFormData({ ...formData, NO_WA: e.target.value });
                        if (errors.NO_WA) setErrors({ ...errors, NO_WA: '' });
                      }}
                      placeholder="Contoh: 08123456789 atau 628123456789"
                      className={cn(
                        "w-full px-3.5 py-2.5 bg-slate-50 border rounded-xl text-xs font-bold text-slate-800 outline-none transition-all",
                        errors.NO_WA ? "border-red-300 focus:ring-2 focus:ring-red-500/20" : "border-slate-200 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      )}
                    />
                    {errors.NO_WA ? (
                      <p className="text-[10px] font-bold text-red-500 flex items-center gap-1">
                        <AlertCircle size={10} />
                        {errors.NO_WA}
                      </p>
                    ) : (
                      <p className="text-[10px] text-slate-400">
                        Pemberitahuan surat dan notifikasi otomatis diteruskan ke nomor WhatsApp ini.
                      </p>
                    )}
                  </div>
                </div>

                {/* Section: Keperluan & Masa Berlaku Surat */}
                <div className="pt-2 border-t border-slate-100 space-y-4">
                  <div className="flex items-center gap-2">
                    <span className="w-5 h-5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black flex items-center justify-center">3</span>
                    <h4 className="text-xs font-black uppercase tracking-wider text-slate-700">Keperluan & Masa Berlaku Surat</h4>
                  </div>

                  {/* Keperluan */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center gap-1.5">
                      <FileText size={14} className="text-slate-400" />
                      <span>Keperluan / Perihal Surat <span className="text-red-500">*</span></span>
                    </label>
                    <textarea 
                      value={formData.KEPERLUAN}
                      onChange={(e) => {
                        setFormData({ ...formData, KEPERLUAN: e.target.value });
                        if (errors.KEPERLUAN) setErrors({ ...errors, KEPERLUAN: '' });
                      }}
                      rows={2}
                      className={cn(
                        "w-full p-3 bg-slate-50 border rounded-xl outline-none text-xs font-bold text-slate-800 transition-all resize-none",
                        errors.KEPERLUAN ? "border-red-300 focus:ring-2 focus:ring-red-500/20" : "border-slate-200 focus:ring-2 focus:ring-emerald-500/20 focus:border-emerald-600"
                      )}
                      placeholder="Contoh: Persyaratan perpanjangan KTP-el / Pembuatan rekening bank / Pendaftaran sekolah"
                    />
                    {errors.KEPERLUAN && (
                      <p className="text-[10px] font-bold text-red-500 flex items-center gap-1">
                        <AlertCircle size={10} />
                        {errors.KEPERLUAN}
                      </p>
                    )}
                  </div>

                  {/* Masa Berlaku: Mulai s/d Sampai */}
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Berlaku Mulai</label>
                      <input
                        type="date"
                        value={formData.BERLAKU_MULAI}
                        onChange={(e) => setFormData({ ...formData, BERLAKU_MULAI: e.target.value })}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>

                    <div className="space-y-1.5">
                      <label className="text-xs font-bold text-slate-700">Berlaku Sampai</label>
                      <input
                        type="date"
                        value={formData.BERLAKU_SAMPAI}
                        onChange={(e) => setFormData({ ...formData, BERLAKU_SAMPAI: e.target.value })}
                        className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20"
                      />
                    </div>
                  </div>

                  {/* Keterangan Lain-lain */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                      <span>Keterangan Lain-lain</span>
                      <span className="text-[10px] text-slate-400">Poin No. 12 Surat Keterangan</span>
                    </label>
                    <input
                      type="text"
                      value={formData.KETERANGAN_LAIN}
                      onChange={(e) => setFormData({ ...formData, KETERANGAN_LAIN: e.target.value })}
                      placeholder="Surat pengantar ini diberikan untuk melengkapi berkas administrasi."
                      className="w-full px-3.5 py-2.5 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500/20"
                    />
                  </div>

                  {/* Keterangan Tambahan untuk Pengurus */}
                  <div className="space-y-1.5">
                    <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                      <span>Catatan Khusus untuk Pengurus RT (Opsional)</span>
                      <span className="text-[10px] text-slate-400">Pesan internal</span>
                    </label>
                    <textarea 
                      value={formData.KETERANGAN_TAMBAHAN}
                      onChange={(e) => setFormData({ ...formData, KETERANGAN_TAMBAHAN: e.target.value })}
                      rows={2}
                      className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl outline-none text-xs font-bold text-slate-800 transition-all resize-none focus:ring-2 focus:ring-emerald-500/20"
                      placeholder="Contoh: Berkas fotokopi KK asli sudah kami siapkan, dibutuhkan sebelum hari Kamis."
                    />
                  </div>
                </div>

                {/* 7. Dokumen Pendukung (opsional) */}
                <div className="space-y-1.5">
                  <label className="text-xs font-bold text-slate-700 flex items-center justify-between">
                    <span className="flex items-center gap-1.5">
                      <Paperclip size={14} className="text-slate-400" />
                      <span>Dokumen Pendukung (Opsional)</span>
                    </span>
                    <span className="text-[10px] text-slate-400">Foto KTP / KK / Berkas Penunjang (Maks 8MB)</span>
                  </label>

                  <input
                    ref={docInputRef}
                    type="file"
                    accept="image/*,application/pdf"
                    onChange={handleDocUpload}
                    className="hidden"
                  />

                  {formData.DOKUMEN_PENDUKUNG ? (
                    <div className="p-3 bg-emerald-50/70 border border-emerald-200 rounded-xl flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 overflow-hidden">
                        {formData.DOKUMEN_PENDUKUNG.startsWith('data:image') ? (
                          <img
                            src={formData.DOKUMEN_PENDUKUNG}
                            alt="Preview Dokumen"
                            className="w-10 h-10 object-cover rounded-lg border border-emerald-300 shrink-0"
                          />
                        ) : (
                          <div className="w-10 h-10 rounded-lg bg-emerald-100 flex items-center justify-center text-emerald-700 shrink-0">
                            <FileText size={20} />
                          </div>
                        )}
                        <div className="overflow-hidden">
                          <p className="text-xs font-bold text-slate-800 truncate">
                            {formData.DOKUMEN_NAMA || 'Dokumen_Pendukung.pdf'}
                          </p>
                          <p className="text-[10px] text-emerald-700 font-semibold">
                            Siap dilampirkan ke pengurus RT
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={handleRemoveDoc}
                        className="p-1.5 hover:bg-red-50 text-slate-400 hover:text-red-500 rounded-lg transition-colors cursor-pointer shrink-0"
                        title="Hapus berkas"
                      >
                        <Trash2 size={16} />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => docInputRef.current?.click()}
                      className="w-full py-4 border-2 border-dashed border-slate-200 hover:border-emerald-400 rounded-xl flex flex-col items-center justify-center gap-1 text-slate-500 hover:text-emerald-700 bg-slate-50 hover:bg-emerald-50/30 transition-all cursor-pointer"
                    >
                      <Upload size={20} className="text-slate-400" />
                      <span className="text-xs font-bold">Pilih Berkas atau Klik untuk Unggah Dokumen</span>
                      <span className="text-[10px] text-slate-400">Mendukung format JPG, PNG, atau PDF</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Footer Buttons */}
              <div className="p-4 md:p-6 bg-slate-50 border-t border-slate-100 flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
                <span className="text-[11px] font-medium text-emerald-700 flex items-center gap-1.5 mr-auto">
                  <CheckCircle2 size={13} className="shrink-0" />
                  Draf pengajuan otomatis tersimpan
                </span>
                <div className="flex flex-col sm:flex-row items-center gap-3 w-full sm:w-auto justify-end">
                  <button 
                    id="btn-batal-surat"
                    disabled={saving}
                    onClick={() => setIsModalOpen(false)}
                    className="w-full sm:w-auto px-6 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs uppercase tracking-wider hover:bg-white disabled:opacity-50 transition-colors cursor-pointer"
                  >
                    Batal
                  </button>

                <button 
                  id="btn-ajukan-surat"
                  disabled={saving}
                  onClick={() => handleSave()}
                  className="w-full sm:w-auto min-w-44 px-7 py-3 rounded-xl bg-emerald-600 text-white font-bold hover:bg-emerald-700 transition-all shadow-md shadow-emerald-600/20 text-xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {saving ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Mengajukan...</span>
                    </>
                  ) : (
                    <>
                      <Send size={16} />
                      <span>Ajukan</span>
                    </>
                  )}
                </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {isPreviewOpen && selectedSurat && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-0 md:p-4">
            <motion.div 
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => setIsPreviewOpen(false)}
              className="absolute inset-0 bg-slate-950/80 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.93, y: 20 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.94, y: 15 }}
              transition={{ type: "spring", damping: 25, stiffness: 300, mass: 0.8 }}
              className="bg-white w-full max-w-[210mm] min-h-screen md:min-h-0 md:max-h-[90vh] overflow-y-auto shadow-2xl relative print:m-0 print:shadow-none z-10 rounded-xl"
            >
              <div className="sticky top-0 right-0 p-4 flex justify-between items-start gap-2 bg-white/80 backdrop-blur-sm z-10 border-b border-slate-100 print:hidden">
                <div className="flex flex-wrap gap-2">
                  {canManageStatus && selectedSurat.STATUS !== 'Selesai' && (
                    <button 
                      onClick={async () => {
                        setSaving(true);
                        try {
                          const applicant = wargaList.find(w => w.ID_WARGA === selectedSurat.WARGA_ID);
                          const res: any = await api.fetch('updateSurat', { 
                            id: selectedSurat.ID_SURAT, 
                            status: 'Selesai',
                            STATUS: 'Selesai',
                            JENIS_SURAT: selectedSurat.JENIS_SURAT,
                            NOMOR_SURAT: selectedSurat.NOMOR_SURAT,
                            NAMA_LENGKAP: applicant?.NAMA_LENGKAP || (selectedSurat as any).NAMA_LENGKAP || 'Warga',
                            HP_WHATSAPP: applicant?.HP_WHATSAPP || ''
                          });
                          if (res && res.success === false) {
                            throw new Error(res.message || 'Gagal memperbarui status surat');
                          }
                          loadData();
                          setIsPreviewOpen(false);
                          showToast('success', 'Surat disetujui dan diterbitkan.');
                        } catch (err: any) {
                          showToast('error', 'Gagal update status: ' + (err.message || 'Terjadi kesalahan'));
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 font-bold text-xs uppercase"
                    >
                      <CheckCircle2 size={16} />
                      Selesaikan & Terbitkan
                    </button>
                  )}
                  {canManageStatus && (selectedSurat.STATUS === 'Proses' || selectedSurat.STATUS === 'Pending') && (
                    <button 
                      onClick={async () => {
                        setSaving(true);
                        try {
                          const applicant = wargaList.find(w => w.ID_WARGA === selectedSurat.WARGA_ID);
                          const res: any = await api.fetch('updateSurat', { 
                            id: selectedSurat.ID_SURAT, 
                            status: 'Ditolak',
                            STATUS: 'Ditolak',
                            JENIS_SURAT: selectedSurat.JENIS_SURAT,
                            NOMOR_SURAT: selectedSurat.NOMOR_SURAT,
                            NAMA_LENGKAP: applicant?.NAMA_LENGKAP || (selectedSurat as any).NAMA_LENGKAP || 'Warga',
                            HP_WHATSAPP: applicant?.HP_WHATSAPP || ''
                          });
                          if (res && res.success === false) {
                            throw new Error(res.message || 'Gagal memperbarui status surat');
                          }
                          loadData();
                          setIsPreviewOpen(false);
                          showToast('success', 'Status surat ditolak.');
                        } catch (err: any) {
                          showToast('error', 'Gagal update status: ' + (err.message || 'Terjadi kesalahan'));
                        } finally {
                          setSaving(false);
                        }
                      }}
                      className="flex items-center gap-2 px-4 py-2 bg-red-600 text-white rounded-lg hover:bg-red-700 font-bold text-xs uppercase"
                    >
                      <X size={16} />
                      Tolak
                    </button>
                  )}
                  {/* Tombol Ganti Logo KOP Surat */}
                  {canManageStatus && (
                    <>
                      <input
                        type="file"
                        ref={logoInputRef}
                        onChange={handleLogoUpload}
                        accept="image/*"
                        className="hidden"
                      />
                      <button 
                        type="button"
                        onClick={() => logoInputRef.current?.click()}
                        className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 text-emerald-800 border border-emerald-300 rounded-lg hover:bg-emerald-100 font-bold text-xs uppercase cursor-pointer"
                        title="Ganti logo KOP surat (Logo bisa diganti)"
                      >
                        <ImageIcon size={15} />
                        <span>Ganti Logo</span>
                      </button>
                    </>
                  )}

                  <button 
                    type="button"
                    disabled={printingPdfId === selectedSurat.ID_SURAT}
                    onClick={() => handlePrintPdf(selectedSurat)}
                    className="flex items-center gap-2 px-4 py-2 bg-rose-600 text-white rounded-lg hover:bg-rose-700 font-bold text-xs uppercase cursor-pointer shadow-xs disabled:opacity-50"
                    title="Unduh / Cetak Surat Keterangan Pengantar ke PDF"
                  >
                    {printingPdfId === selectedSurat.ID_SURAT ? (
                      <Loader2 size={16} className="animate-spin" />
                    ) : (
                      <Download size={16} />
                    )}
                    <span>{printingPdfId === selectedSurat.ID_SURAT ? 'Membuat PDF...' : 'Cetak PDF'}</span>
                  </button>

                  <button 
                    onClick={handlePrint}
                    className="flex items-center gap-2 px-4 py-2 bg-slate-800 text-white rounded-lg hover:bg-slate-900 font-bold text-xs uppercase cursor-pointer"
                  >
                    <Printer size={16} />
                    Cetak
                  </button>
                  {user.ROLE?.toLowerCase() === 'admin' && (
                    <button 
                      type="button"
                      onClick={() => setDeleteConfirmSurat(selectedSurat)}
                      className="flex items-center gap-2 px-4 py-2 bg-rose-50 text-rose-700 border border-rose-200 rounded-lg hover:bg-rose-100 font-bold text-xs uppercase cursor-pointer"
                      title="Hapus Permohonan Surat (Khusus Akun Admin)"
                    >
                      <Trash2 size={16} />
                      Hapus
                    </button>
                  )}
                </div>
                <button 
                  onClick={() => setIsPreviewOpen(false)}
                  className="p-2 hover:bg-slate-100 rounded-full text-slate-400 transition-colors cursor-pointer"
                >
                  <X size={24} />
                </button>
              </div>

              {/* Certificate Template - Blanko Resmi Surat Keterangan / Pengantar */}
              <div className="p-[18mm] md:p-[20mm] bg-white text-black font-serif text-sm leading-relaxed mx-auto max-w-[210mm]" id="certificate-print-area">
                {/* Header / Kop Surat dengan Logo yang bisa diganti */}
                <div className="flex items-center gap-5 border-b-4 border-double border-black pb-4 mb-6">
                  <div className="w-24 h-28 flex-shrink-0 flex items-center justify-center p-1">
                    <SuratKopLogo 
                      logoUrl={kopLogo || selectedSurat.LOGO_URL || settings?.LOGO_KOP_SURAT} 
                      className="w-22 h-26 object-contain"
                    />
                  </div>
                  <div className="flex-1 text-center pr-6">
                    <h1 className="text-lg font-bold leading-tight uppercase tracking-wider">
                      PEMERINTAH KABUPATEN {settings?.KABUPATEN_KOTA || 'BANJARNEGARA'}
                    </h1>
                    <h2 className="text-base font-bold leading-tight uppercase tracking-wide">
                      KECAMATAN {settings?.KECAMATAN || 'BANJARNEGARA'}
                    </h2>
                    <h3 className="text-base font-bold leading-tight uppercase tracking-wide">
                      KELURAHAN {settings?.KELURAHAN_DESA || 'KUTABANJARNEGARA'}
                    </h3>
                    <h4 className="text-sm font-bold leading-tight uppercase tracking-wider text-black mt-0.5">
                      RUKUN TETANGGA {selectedSurat.RT || settings?.RT || '004'} - RUKUN WARGA {selectedSurat.RW || settings?.RW || '003'}
                    </h4>
                    <p className="text-xs font-normal mt-1 font-serif text-black uppercase leading-tight">
                      Alamat: {settings?.ALAMAT_LENGKAP || 'Jl. Jend. Sudirman, Gang Kebaon RT 004 / RW 003 Kutabanjarnegara'}
                    </p>
                  </div>
                </div>

                {/* Surat Title */}
                <div className="text-center mb-6">
                  <h4 className="text-lg font-bold uppercase underline tracking-wider decoration-1 underline-offset-4 mb-1">
                    SURAT KETERANGAN PENGANTAR
                  </h4>
                  <p className="text-sm font-sans font-semibold">
                    Nomor : {formatNomorSuratResmi(selectedSurat, settings)}
                  </p>
                </div>

                {/* Body Content - Mengisi 12 Poin sesuai Form Pengajuan & Blanko Resmi */}
                <div className="space-y-4 text-justify">
                  <p className="indent-8">
                    Yang bertanda tangan di bawah ini Ketua Rukun Tetangga {selectedSurat.RT || settings?.RT || '004'} Rukun Warga {selectedSurat.RW || settings?.RW || '003'} Kelurahan {selectedSurat.KELURAHAN_DESA || settings?.KELURAHAN_DESA || 'Kutabanjarnegara'} Kecamatan {selectedSurat.KECAMATAN || settings?.KECAMATAN || 'Banjarnegara'} Kabupaten {selectedSurat.KABUPATEN_KOTA || settings?.KABUPATEN_KOTA || 'Banjarnegara'}, dengan ini menerangkan bahwa :
                  </p>
                  
                  {(() => {
                    const applicantWarga = wargaList.find(w => w.ID_WARGA === selectedSurat.WARGA_ID);
                    const s = selectedSurat as any;
                    const nama = s.NAMA_LENGKAP || s.NAMA_PEMOHON || applicantWarga?.NAMA_LENGKAP || '...................................................';
                    const tempat = s.TEMPAT_LAHIR || applicantWarga?.TEMPAT_LAHIR || 'Banjarnegara';
                    const tglLahir = s.TANGGAL_LAHIR ? formatDate(s.TANGGAL_LAHIR) : (applicantWarga?.TANGGAL_LAHIR ? formatDate(applicantWarga.TANGGAL_LAHIR) : '................');
                    const jkRaw = s.JENIS_KELAMIN || applicantWarga?.JENIS_KELAMIN || '';
                    const jk = jkRaw ? (jkRaw.toLowerCase().startsWith('l') ? 'Laki-laki (Lk)' : 'Perempuan (Pr)') : 'Lk / Pr';
                    const wnaWni = s.KEWARGANEGARAAN || applicantWarga?.KEWARGANEGARAAN || 'WNI';
                    const agama = s.AGAMA || applicantWarga?.AGAMA || 'Islam';
                    const statusNikah = s.STATUS_PERKAWINAN || applicantWarga?.STATUS_PERKAWINAN || 'Kawin';
                    const pekerjaan = s.PEKERJAAN || applicantWarga?.PEKERJAAN || 'Karyawan Swasta';
                    const alamat = s.ALAMAT || applicantWarga?.ALAMAT || settings?.ALAMAT_LENGKAP || 'Kutabanjarnegara';
                    const rtVal = s.RT || applicantWarga?.RT || settings?.RT || '004';
                    const rwVal = s.RW || applicantWarga?.RW || settings?.RW || '003';
                    const kelVal = s.KELURAHAN_DESA || applicantWarga?.DESA_KELURAHAN || settings?.KELURAHAN_DESA || 'Kutabanjarnegara';
                    const kecVal = s.KECAMATAN || applicantWarga?.KECAMATAN || settings?.KECAMATAN || 'Banjarnegara';
                    const kabVal = s.KABUPATEN_KOTA || applicantWarga?.KABUPATEN_KOTA || settings?.KABUPATEN_KOTA || 'Banjarnegara';
                    const nik = s.NIK || applicantWarga?.NIK || '...................................................';
                    const noKk = s.NOMOR_KK || applicantWarga?.NOMOR_KK || '...................................................';
                    const keperluan = s.KEPERLUAN || '...................................................';
                    const berlakuMulai = s.BERLAKU_MULAI ? formatDate(s.BERLAKU_MULAI) : formatDate(selectedSurat.TANGGAL || getLocalDateYMD());
                    const berlakuSampai = s.BERLAKU_SAMPAI ? formatDate(s.BERLAKU_SAMPAI) : '30 (Tiga Puluh) Hari Sejak Diterbitkan';
                    const ketLain = s.KETERANGAN_LAIN || s.KETERANGAN_TAMBAHAN || 'Surat pengantar ini diberikan untuk melengkapi berkas administrasi.';

                    return (
                      <div className="pl-4 pr-2 space-y-3 font-serif">
                        <table className="w-full text-sm leading-relaxed border-separate border-spacing-y-1.5">
                          <tbody>
                            <tr className="align-top">
                              <td className="w-6 font-bold">1.</td>
                              <td className="w-48 font-semibold">Nama Lengkap</td>
                              <td className="w-4">:</td>
                              <td className="font-bold uppercase tracking-wide">{nama}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">2.</td>
                              <td className="font-semibold">Tempat & Tanggal Lahir</td>
                              <td>:</td>
                              <td>{tempat}, {tglLahir}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">3.</td>
                              <td className="font-semibold">Jenis Kelamin</td>
                              <td>:</td>
                              <td className="font-medium">{jk}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">4.</td>
                              <td className="font-semibold">Kewarganegaraan</td>
                              <td>:</td>
                              <td className="font-medium">{wnaWni}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">5.</td>
                              <td className="font-semibold">Agama</td>
                              <td>:</td>
                              <td>{agama}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">6.</td>
                              <td className="font-semibold">Status Perkawinan</td>
                              <td>:</td>
                              <td>{statusNikah}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">7.</td>
                              <td className="font-semibold">Pekerjaan</td>
                              <td>:</td>
                              <td>{pekerjaan}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">8.</td>
                              <td className="font-semibold">Tempat Tinggal / Alamat</td>
                              <td>:</td>
                              <td>
                                <p className="uppercase font-medium">{alamat}</p>
                                <p className="text-xs uppercase mt-0.5 text-slate-700">
                                  RT. {rtVal} / RW. {rwVal}, KEL. {kelVal}, KEC. {kecVal}, KAB. {kabVal}
                                </p>
                              </td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">9.</td>
                              <td className="font-semibold">Surat Bukti Diri</td>
                              <td>:</td>
                              <td>
                                <div className="space-y-1">
                                  <div className="flex items-center gap-2">
                                    <span className="w-36 inline-block">• No. KTP / NIK</span>
                                    <span>:</span>
                                    <span className="font-mono font-bold">{nik}</span>
                                  </div>
                                  <div className="flex items-center gap-2">
                                    <span className="w-36 inline-block">• No. Kartu Keluarga</span>
                                    <span>:</span>
                                    <span className="font-mono font-bold">{noKk}</span>
                                  </div>
                                </div>
                              </td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">10.</td>
                              <td className="font-semibold">Keperluan / Perihal</td>
                              <td>:</td>
                              <td className="font-bold uppercase underline decoration-dotted underline-offset-4">{keperluan}</td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">11.</td>
                              <td className="font-semibold">Berlaku</td>
                              <td>:</td>
                              <td>mulai tanggal <span className="font-bold">{berlakuMulai}</span> s/d <span className="font-bold">{berlakuSampai}</span></td>
                            </tr>
                            <tr className="align-top">
                              <td className="font-bold">12.</td>
                              <td className="font-semibold">Keterangan Lain-lain</td>
                              <td>:</td>
                              <td className="italic">{ketLain}</td>
                            </tr>
                          </tbody>
                        </table>

                        <p className="pt-3 text-justify indent-8">
                          Demikian untuk menjadikan periksa dan dapat dipergunakan sebagaimana mestinya bagi yang berkepentingan.
                        </p>

                        {/* Signature Section 2 Columns: Pemohon & Ketua RT dilengkapi RW */}
                        <div className="mt-14 grid grid-cols-2 gap-8 text-center">
                          {/* Kolom 1: Pemohon */}
                          <div className="flex flex-col justify-between h-36">
                            <p className="text-xs font-bold uppercase tracking-wider">Tanda Tangan Pemohon,</p>
                            <div>
                              <p className="font-bold underline decoration-1 underline-offset-2 uppercase text-xs">
                                ( {nama} )
                              </p>
                            </div>
                          </div>

                          {/* Kolom 2: Ketua RT dilengkapi dengan RW */}
                          <div className="flex flex-col justify-between h-36">
                            <div>
                              <p className="text-xs">{kabVal}, {formatDate(selectedSurat.TANGGAL || getLocalDateYMD())}</p>
                              <p className="text-xs font-bold uppercase mt-0.5">Ketua RT. {rtVal} / RW. {rwVal}</p>
                            </div>
                            <div>
                              <p className="font-bold underline decoration-1 underline-offset-2 uppercase text-xs">
                                ( {settings?.KETUA_RT || '........................................'} )
                              </p>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                </div>

                {/* Validator / Hash */}
                <div className="mt-16 pt-6 border-t border-slate-200 flex items-center justify-between opacity-40 text-[8px] uppercase tracking-tighter print:hidden font-mono">
                  <div className="flex items-center gap-2">
                    <div className="w-8 h-8 bg-slate-100 flex items-center justify-center rounded">
                      <FileText size={16} />
                    </div>
                    <div>
                      <p className="font-black">Digital-Certified Document</p>
                      <p>RTID-{selectedSurat.ID_SURAT}-{(() => {
                        const seed = `${selectedSurat.ID_SURAT}|${selectedSurat.NOMOR_SURAT || ''}|${selectedSurat.TANGGAL || ''}`;
                        let h = 2166136261;
                        for (let i = 0; i < seed.length; i++) {
                          h ^= seed.charCodeAt(i);
                          h = Math.imul(h, 16777619);
                        }
                        return (h >>> 0).toString(16).toUpperCase().padStart(8, '0');
                      })()}</p>
                    </div>
                  </div>
                  <p>Dokumen ini diterbitkan secara sah melalui Sistem Manajemen RT.ID v2.0</p>
                </div>
              </div>
            </motion.div>
          </div>
        )}

        {statusModalSurat && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => !updatingStatus && setStatusModalSurat(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-sm"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-lg bg-white rounded-xl shadow-2xl overflow-hidden shadow-emerald-950/20"
            >
              <div className="bg-emerald-950 p-6 flex justify-between items-center text-white">
                <div className="flex items-center gap-2.5">
                  <div className="w-8 h-8 rounded-lg bg-emerald-800/80 flex items-center justify-center text-emerald-300">
                    <MessageSquare size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider italic">Proses Surat & Kirim WhatsApp</h3>
                    <p className="text-[10px] text-emerald-300/80 font-medium">Notifikasi otomatis via WhatsApp Gateway</p>
                  </div>
                </div>
                {!updatingStatus && (
                  <button onClick={() => setStatusModalSurat(null)} className="p-1.5 hover:bg-emerald-900 rounded-lg text-slate-300 hover:text-white transition-colors cursor-pointer">
                    <X size={20} />
                  </button>
                )}
              </div>

              <div className="p-6 space-y-4">
                {(() => {
                  const pemohon = wargaList.find(w => w.ID_WARGA === statusModalSurat.WARGA_ID);
                  return (
                    <div className="bg-slate-50 p-4 rounded-xl border border-slate-200 text-xs space-y-2">
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase text-[10px]">Jenis Surat:</span>
                        <span className="font-bold text-slate-800 uppercase">{statusModalSurat.JENIS_SURAT}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase text-[10px]">Pemohon:</span>
                        <span className="font-bold text-emerald-700 uppercase">{pemohon?.NAMA_LENGKAP || (statusModalSurat as any).NAMA_LENGKAP || 'Warga'}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase text-[10px]">No. WhatsApp:</span>
                        <span className="font-mono font-bold text-slate-700">{pemohon?.HP_WHATSAPP || (statusModalSurat as any).HP_WHATSAPP || 'Belum terdaftar'}</span>
                      </div>
                      <div className="flex justify-between items-center">
                        <span className="text-slate-400 font-bold uppercase text-[10px]">Keperluan:</span>
                        <span className="text-slate-700 italic">"{statusModalSurat.KEPERLUAN}"</span>
                      </div>
                    </div>
                  );
                })()}

                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-2">Tentukan Status Surat</label>
                  <div className="grid grid-cols-3 gap-2">
                    {[
                      { val: 'Selesai', label: 'Disetujui / Selesai', color: 'border-emerald-500 text-emerald-700 bg-emerald-50' },
                      { val: 'Proses', label: 'Sedang Diproses', color: 'border-amber-500 text-amber-700 bg-amber-50' },
                      { val: 'Ditolak', label: 'Tolak Permohonan', color: 'border-rose-500 text-rose-700 bg-rose-50' },
                    ].map(st => (
                      <button
                        key={st.val}
                        type="button"
                        onClick={() => setNewStatus(st.val as any)}
                        className={cn(
                          "py-2.5 px-2 rounded-xl text-[11px] font-black uppercase tracking-wider border-2 transition-all cursor-pointer text-center",
                          newStatus === st.val 
                            ? st.color + " shadow-xs font-bold" 
                            : "border-slate-200 bg-white text-slate-500 hover:border-slate-300"
                        )}
                      >
                        {st.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest block mb-1.5 flex items-center justify-between">
                    <span>Catatan / Instruksi Pengambilan</span>
                    <span className="text-emerald-600 font-bold normal-case text-[10px]">Otomatis terkirim ke WhatsApp</span>
                  </label>
                  <textarea
                    rows={3}
                    value={statusNote}
                    onChange={(e) => setStatusNote(e.target.value)}
                    placeholder={newStatus === 'Ditolak' ? 'Tuliskan alasan penolakan berkas...' : 'Contoh: Berkas fisik dapat diambil di rumah RT malam ini pukul 19.30 WIB.'}
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-xl text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-emerald-500 transition-all resize-none"
                  />
                </div>

                {/* Quick WhatsApp Web Action */}
                {(() => {
                  const applicant = wargaList.find(w => w.ID_WARGA === statusModalSurat.WARGA_ID);
                  const suratAny = statusModalSurat as any;
                  const phone = suratAny.HP_WHATSAPP || suratAny.NO_WA || applicant?.HP_WHATSAPP || '';
                  if (!phone) return null;
                  return (
                    <button
                      type="button"
                      onClick={() => {
                        const nama = suratAny.NAMA_PEMOHON || suratAny.NAMA_LENGKAP || applicant?.NAMA_LENGKAP || 'Warga';
                        const text = 
                          `Halo Bapak/Ibu *${nama}*,\n\n` +
                          `Status permohonan *${statusModalSurat.JENIS_SURAT}* (${statusModalSurat.NOMOR_SURAT || 'Dalam Proses'}) Anda saat ini: *${newStatus.toUpperCase()}*.\n` +
                          (statusNote ? `*Catatan Pengurus RT:* ${statusNote}\n\n` : '\n') +
                          `Salam,\nPengurus RT`;
                        openWhatsAppWeb(phone, text);
                      }}
                      className="w-full py-2.5 px-3 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-xl text-xs font-bold flex items-center justify-center gap-2 transition-colors cursor-pointer"
                    >
                      <MessageSquare size={14} />
                      <span>Buka & Kirim Pesan via WhatsApp Web</span>
                      <ExternalLink size={12} className="opacity-70" />
                    </button>
                  );
                })()}
              </div>

              <div className="p-4 bg-slate-50 border-t border-slate-100 flex gap-3">
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={() => setStatusModalSurat(null)}
                  className="flex-1 py-3 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs uppercase tracking-wider hover:bg-white disabled:opacity-50 cursor-pointer"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={updatingStatus}
                  onClick={handleUpdateSuratStatus}
                  className="flex-1 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
                >
                  {updatingStatus ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      <span>Memproses...</span>
                    </>
                  ) : (
                    <>
                      <MessageSquare size={16} />
                      <span>Simpan & Kirim WA</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}

        {/* MODAL KONFIRMASI HAPUS PERMOHONAN SURAT (KHUSUS ADMIN) */}
        {deleteConfirmSurat && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              onClick={() => !isDeleting && setDeleteConfirmSurat(null)}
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
                Hapus Permohonan Surat?
              </h3>
              <p className="text-xs text-center text-slate-500 mt-2">
                Apakah Anda yakin ingin menghapus permohonan surat dari <strong className="text-slate-700 font-semibold">{(deleteConfirmSurat as any).NAMA_PEMOHON || (deleteConfirmSurat as any).NAMA_LENGKAP || 'Warga'}</strong>?
              </p>
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 mt-3 text-xs text-slate-600 space-y-1">
                <p><span className="font-semibold text-slate-700">Jenis Surat:</span> {deleteConfirmSurat.JENIS_SURAT}</p>
                <p><span className="font-semibold text-slate-700">Nomor:</span> {deleteConfirmSurat.NOMOR_SURAT || 'Belum terbit'}</p>
                <p><span className="font-semibold text-slate-700">Status:</span> {deleteConfirmSurat.STATUS}</p>
              </div>
              <p className="text-[11px] text-rose-500 font-medium text-center mt-3">
                *Tindakan ini permanen dan data pengajuan surat akan dihapus dari sistem RT.
              </p>
              <div className="flex items-center gap-3 mt-5">
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => setDeleteConfirmSurat(null)}
                  className="flex-1 py-2.5 px-4 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider rounded-xl transition-all cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={isDeleting}
                  onClick={() => handleDeleteSurat(deleteConfirmSurat)}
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
      </AnimatePresence>

      <style>{`
        @media print {
          body * { visibility: hidden; }
          #certificate-print-area, #certificate-print-area * { visibility: visible; }
          #certificate-print-area { 
            position: absolute; 
            left: 0; 
            top: 0; 
            width: 210mm;
            min-height: 297mm;
            padding: 20mm;
            background: white !important;
            -webkit-print-color-adjust: exact;
          }
          .print\\:hidden { display: none !important; }
        }
      `}</style>
    </div>
  );
}
