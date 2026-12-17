import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CalendarDays,
  Clock,
  MapPin,
  UserCheck,
  Plus,
  Search,
  Edit2,
  Trash2,
  Download,
  Loader2,
  X,
  CheckCircle2,
  AlertCircle,
  Eye,
  MessageCircle,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Agenda, AgendaStatus, Setting, User } from '../types';
import { api } from '../services/api';
import { cn, formatDate, getLocalDateYMD } from '../lib/utils';
import { openWhatsAppWeb } from '../utils/phoneHelper';
import { getTimeBasedGreeting } from '../utils/whatsappGreeting';
import { sanitizeExcelRows } from '../utils/exportHelper';

const AGENDA_CATEGORIES = [
  'Rapat Warga',
  'Kerja Bakti',
  'Posyandu / Kesehatan',
  'Keamanan / Siskamling',
  'Sosial & Keagamaan',
  'Olahraga & Pemuda',
  'Umum',
];

const AGENDA_STATUS_OPTIONS: AgendaStatus[] = [
  'Terjadwal',
  'Berlangsung',
  'Selesai',
  'Dibatalkan',
];

const STATUS_BADGE_MAP: Record<AgendaStatus, string> = {
  Terjadwal: 'bg-sky-50 text-sky-700 border-sky-200',
  Berlangsung: 'bg-amber-50 text-amber-700 border-amber-200',
  Selesai: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  Dibatalkan: 'bg-rose-50 text-rose-700 border-rose-200',
};

interface AgendaFormState {
  ID_AGENDA?: string;
  JUDUL: string;
  TANGGAL_MULAI: string;
  TANGGAL_SELESAI: string;
  WAKTU: string;
  KATEGORI: string;
  LOKASI: string;
  PENANGGUNG_JAWAB: string;
  DESKRIPSI: string;
  STATUS: AgendaStatus;
}

const createEmptyForm = (defaultPj = ''): AgendaFormState => ({
  JUDUL: '',
  TANGGAL_MULAI: getLocalDateYMD(),
  TANGGAL_SELESAI: '',
  WAKTU: '09:00 - 11:00 WIB',
  KATEGORI: 'Rapat Warga',
  LOKASI: 'Balai RT / Pos Kamling',
  PENANGGUNG_JAWAB: defaultPj,
  DESKRIPSI: '',
  STATUS: 'Terjadwal',
});

export default function AgendaPage({ user }: { user: User }) {
  const canManage = ['admin', 'ketua', 'sekretaris'].includes(user.ROLE);

  const [agendaList, setAgendaList] = useState<Agenda[]>([]);
  const [settings, setSettings] = useState<Partial<Setting> | null>(null);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterKategori, setFilterKategori] = useState('Semua');
  const [filterStatus, setFilterStatus] = useState<'Semua' | AgendaStatus>('Semua');

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [formData, setFormData] = useState<AgendaFormState>(() => createEmptyForm(user.NAMA));
  const [autoSaveStatus, setAutoSaveStatus] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'warning' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });
  const lastSavedEditRef = useRef<string>('');
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formDataRef = useRef<AgendaFormState>(formData);
  const isFormOpenRef = useRef<boolean>(false);
  const isEditingRef = useRef<boolean>(false);

  const [detailTarget, setDetailTarget] = useState<Agenda | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Agenda | null>(null);
  const [deleting, setDeleting] = useState(false);

  const AGENDA_DRAFT_KEY = 'rt_draft_agenda_new';

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  useEffect(() => {
    isFormOpenRef.current = isFormOpen;
  }, [isFormOpen]);

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  const flushEditIfDirty = useCallback(() => {
    if (editTimerRef.current) {
      clearTimeout(editTimerRef.current);
      editTimerRef.current = null;
    }
    if (!canManage || !isFormOpenRef.current || !isEditingRef.current) return;
    const current = formDataRef.current;
    if (!current.ID_AGENDA) return;
    const snap = JSON.stringify(current);
    if (snap === lastSavedEditRef.current) return;
    if (
      !current.JUDUL.trim() ||
      !current.TANGGAL_MULAI ||
      !current.WAKTU.trim() ||
      !current.LOKASI.trim() ||
      !current.PENANGGUNG_JAWAB.trim()
    ) {
      return;
    }
    if (current.TANGGAL_SELESAI && current.TANGGAL_SELESAI < current.TANGGAL_MULAI) {
      return;
    }
    lastSavedEditRef.current = snap;
    void api.fetch('updateAgenda', current).catch(() => {});
  }, [canManage]);

  const closeFormModal = () => {
    flushEditIfDirty();
    setIsFormOpen(false);
  };

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setErrorMsg(null);
    try {
      const [agendaRes, settingsRes] = await Promise.all([
        api.fetch('getAgenda', {}, silent ? { forceRefresh: true } : undefined),
        api.fetch('getSettings').catch(() => []),
      ]);
      setAgendaList(Array.isArray(agendaRes) ? agendaRes : []);
      if (Array.isArray(settingsRes) && settingsRes.length > 0) {
        setSettings(settingsRes[0]);
      }
    } catch (err: any) {
      if (!silent) setErrorMsg(err?.message || 'Gagal memuat daftar agenda kegiatan RT.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadData();
    return () => {
      flushEditIfDirty();
    };
  }, [loadData, flushEditIfDirty]);

  const stats = useMemo(() => {
    return {
      total: agendaList.length,
      terjadwal: agendaList.filter((a) => a.STATUS === 'Terjadwal').length,
      berlangsung: agendaList.filter((a) => a.STATUS === 'Berlangsung').length,
      selesai: agendaList.filter((a) => a.STATUS === 'Selesai').length,
    };
  }, [agendaList]);

  const categories = useMemo(() => {
    const dynamic = agendaList.map((a) => String(a.KATEGORI || '').trim()).filter(Boolean);
    return Array.from(new Set([...AGENDA_CATEGORIES, ...dynamic]));
  }, [agendaList]);

  const filteredAgenda = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return agendaList.filter((item) => {
      const matchSearch =
        !q ||
        String(item.JUDUL || '').toLowerCase().includes(q) ||
        String(item.LOKASI || '').toLowerCase().includes(q) ||
        String(item.PENANGGUNG_JAWAB || '').toLowerCase().includes(q) ||
        String(item.DESKRIPSI || '').toLowerCase().includes(q);
      const matchKategori = filterKategori === 'Semua' || item.KATEGORI === filterKategori;
      const matchStatus = filterStatus === 'Semua' || item.STATUS === filterStatus;
      return matchSearch && matchKategori && matchStatus;
    });
  }, [agendaList, searchTerm, filterKategori, filterStatus]);

  const openCreateModal = () => {
    setIsEditing(false);
    setAutoSaveStatus({ status: 'idle', text: '' });
    let initial = createEmptyForm(user.NAMA);
    try {
      const rawDraft = localStorage.getItem(AGENDA_DRAFT_KEY);
      if (rawDraft) {
        const parsed = JSON.parse(rawDraft);
        if (parsed && typeof parsed === 'object') {
          initial = { ...initial, ...parsed };
          setAutoSaveStatus({ status: 'saved', text: 'Draft sebelumnya dipulihkan otomatis' });
        }
      }
    } catch {}
    setFormData(initial);
    setFeedback(null);
    setIsFormOpen(true);
  };

  const openEditModal = (item: Agenda) => {
    setIsEditing(true);
    const nextState: AgendaFormState = {
      ID_AGENDA: item.ID_AGENDA,
      JUDUL: item.JUDUL || '',
      TANGGAL_MULAI: item.TANGGAL_MULAI || getLocalDateYMD(),
      TANGGAL_SELESAI: item.TANGGAL_SELESAI || '',
      WAKTU: item.WAKTU || '',
      KATEGORI: item.KATEGORI || 'Umum',
      LOKASI: item.LOKASI || '',
      PENANGGUNG_JAWAB: item.PENANGGUNG_JAWAB || '',
      DESKRIPSI: item.DESKRIPSI || '',
      STATUS: item.STATUS || 'Terjadwal',
    };
    lastSavedEditRef.current = JSON.stringify(nextState);
    setAutoSaveStatus({ status: 'idle', text: '' });
    setFormData(nextState);
    setFeedback(null);
    setIsFormOpen(true);
  };

  // Auto-save edit changes to server or new form drafts to localStorage
  useEffect(() => {
    if (!isFormOpen || !canManage) return;

    if (!isEditing) {
      try {
        localStorage.setItem(AGENDA_DRAFT_KEY, JSON.stringify(formData));
        if (formData.JUDUL.trim() || formData.DESKRIPSI.trim()) {
          setAutoSaveStatus({ status: 'saved', text: 'Draft tersimpan otomatis' });
        }
      } catch {}
      return;
    }

    if (!formData.ID_AGENDA) return;
    const snap = JSON.stringify(formData);
    if (snap === lastSavedEditRef.current) return;

    if (
      !formData.JUDUL.trim() ||
      !formData.TANGGAL_MULAI ||
      !formData.WAKTU.trim() ||
      !formData.LOKASI.trim() ||
      !formData.PENANGGUNG_JAWAB.trim()
    ) {
      setAutoSaveStatus({ status: 'warning', text: 'Lengkapi kolom wajib untuk simpan otomatis' });
      return;
    }
    if (formData.TANGGAL_SELESAI && formData.TANGGAL_SELESAI < formData.TANGGAL_MULAI) {
      setAutoSaveStatus({ status: 'warning', text: 'Tanggal selesai harus >= tanggal mulai' });
      return;
    }

    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = setTimeout(async () => {
      try {
        setAutoSaveStatus({ status: 'saving', text: 'Menyimpan otomatis...' });
        const res = await api.fetch('updateAgenda', formData);
        if (res?.success === false) {
          throw new Error(res?.message || 'Gagal menyimpan perubahan agenda.');
        }
        lastSavedEditRef.current = snap;
        setAutoSaveStatus({ status: 'saved', text: 'Tersimpan otomatis' });
        await loadData(true);
      } catch (err: any) {
        setAutoSaveStatus({ status: 'error', text: err?.message || 'Gagal menyimpan otomatis' });
      }
    }, 700);

    return () => {
      if (editTimerRef.current) clearTimeout(editTimerRef.current);
    };
  }, [formData, isFormOpen, isEditing, canManage, loadData]);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    if (!formData.JUDUL.trim() || !formData.TANGGAL_MULAI || !formData.WAKTU.trim() || !formData.LOKASI.trim() || !formData.PENANGGUNG_JAWAB.trim()) {
      setFeedback({
        type: 'error',
        text: 'Judul kegiatan, tanggal mulai, waktu/jam, lokasi, dan penanggungjawab wajib diisi.',
      });
      return;
    }

    if (formData.TANGGAL_SELESAI && formData.TANGGAL_SELESAI < formData.TANGGAL_MULAI) {
      setFeedback({
        type: 'error',
        text: 'Tanggal selesai tidak boleh lebih awal dari tanggal mulai.',
      });
      return;
    }

    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    setSaving(true);
    setFeedback(null);
    try {
      const action = isEditing ? 'updateAgenda' : 'tambahAgenda';
      const res = await api.fetch(action, formData);
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menyimpan agenda.');
      }
      if (!isEditing) {
        try {
          localStorage.removeItem(AGENDA_DRAFT_KEY);
        } catch {}
      }
      setIsFormOpen(false);
      setFeedback({
        type: 'success',
        text: isEditing ? 'Agenda kegiatan berhasil diperbarui.' : 'Agenda kegiatan baru berhasil ditambahkan.',
      });
      await loadData();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err?.message || 'Terjadi kesalahan saat menyimpan agenda.',
      });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      const res = await api.fetch('deleteAgenda', {
        id: deleteTarget.ID_AGENDA,
        ID_AGENDA: deleteTarget.ID_AGENDA,
      });
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menghapus agenda.');
      }
      setDeleteTarget(null);
      setFeedback({ type: 'success', text: `Agenda "${deleteTarget.JUDUL}" berhasil dihapus.` });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal menghapus agenda.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleShareWhatsApp = (item: Agenda) => {
    const greeting = getTimeBasedGreeting(settings);
    const rt = settings?.RT || '004';
    const rw = settings?.RW || '003';
    const dateRange =
      item.TANGGAL_SELESAI && item.TANGGAL_SELESAI !== item.TANGGAL_MULAI
        ? `${formatDate(item.TANGGAL_MULAI)} s.d. ${formatDate(item.TANGGAL_SELESAI)}`
        : formatDate(item.TANGGAL_MULAI);

    const text = [
      `${greeting} Bapak/Ibu Warga RT ${rt}/RW ${rw},`,
      '',
      `*INFORMASI AGENDA KEGIATAN RT ${rt}/RW ${rw}*`,
      `• Kegiatan : *${item.JUDUL}*`,
      `• Kategori : ${item.KATEGORI}`,
      `• Tanggal  : ${dateRange}`,
      `• Waktu    : ${item.WAKTU}`,
      `• Lokasi   : ${item.LOKASI}`,
      `• Penanggungjawab : ${item.PENANGGUNG_JAWAB}`,
      `• Status   : ${item.STATUS}`,
      item.DESKRIPSI ? `\nKeterangan:\n${item.DESKRIPSI}` : '',
      '',
      `Demikian informasi ini disampaikan. Terima kasih atas perhatian dan partisipasinya.`,
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    openWhatsAppWeb('', text);
  };

  const handleExportExcel = () => {
    if (filteredAgenda.length === 0) return;
    const rows = filteredAgenda.map((item, idx) => ({
      No: idx + 1,
      'Judul Kegiatan': item.JUDUL,
      'Tanggal Mulai': item.TANGGAL_MULAI,
      'Tanggal Selesai': item.TANGGAL_SELESAI || '-',
      'Waktu / Jam': item.WAKTU,
      Kategori: item.KATEGORI,
      'Lokasi Kegiatan': item.LOKASI,
      Penanggungjawab: item.PENANGGUNG_JAWAB,
      Status: item.STATUS,
      'Deskripsi Kegiatan': item.DESKRIPSI || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Agenda RT');
    XLSX.writeFile(wb, `Agenda_Kegiatan_RT_${getLocalDateYMD()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Agenda Kegiatan RT
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Jadwal kegiatan, rapat warga, kerja bakti, dan agenda resmi lingkungan RT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredAgenda.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export Excel</span>
          </button>
          {canManage && (
            <button
              type="button"
              onClick={openCreateModal}
              className="px-4 py-2 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-1.5 shadow-sm whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus size={15} />
              <span>Tambah Agenda</span>
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan Statistik */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Total Agenda', value: stats.total, tone: 'text-slate-900' },
          { label: 'Terjadwal', value: stats.terjadwal, tone: 'text-sky-700' },
          { label: 'Berlangsung', value: stats.berlangsung, tone: 'text-amber-700' },
          { label: 'Selesai', value: stats.selesai, tone: 'text-emerald-700' },
        ].map((stat) => (
          <div
            key={stat.label}
            className="bg-white border border-slate-200 rounded-xl p-4"
          >
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {stat.label}
            </p>
            <p className={cn('text-2xl font-bold mt-1 tabular-nums', stat.tone)}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {feedback && (
        <div
          className={cn(
            'p-3.5 rounded-xl border text-xs font-medium flex items-center justify-between gap-3',
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
              : 'bg-rose-50 border-rose-200 text-rose-800'
          )}
        >
          <div className="flex items-center gap-2">
            {feedback.type === 'success' ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
            <span>{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="p-1 rounded hover:bg-black/5 cursor-pointer"
          >
            <X size={14} />
          </button>
        </div>
      )}

      {/* Filter & Pencarian */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari judul kegiatan, lokasi, atau penanggungjawab..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          />
        </div>
        <select
          value={filterKategori}
          onChange={(e) => setFilterKategori(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none"
        >
          <option value="Semua">Semua Kategori</option>
          {categories.map((cat) => (
            <option key={cat} value={cat}>
              {cat}
            </option>
          ))}
        </select>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'Semua' | AgendaStatus)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none"
        >
          <option value="Semua">Semua Status</option>
          {AGENDA_STATUS_OPTIONS.map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {/* Daftar Agenda */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="animate-spin text-brand-primary" size={24} />
          <span className="text-xs font-medium">Memuat jadwal agenda RT...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
          <AlertCircle className="mx-auto text-rose-500" size={28} />
          <p className="text-xs text-rose-700 font-medium">{errorMsg}</p>
          <button
            type="button"
            onClick={() => loadData()}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      ) : filteredAgenda.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <CalendarDays className="mx-auto text-slate-300" size={36} />
          <h3 className="text-sm font-bold text-slate-700">Belum Ada Agenda Kegiatan</h3>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            {searchTerm || filterKategori !== 'Semua' || filterStatus !== 'Semua'
              ? 'Tidak ada agenda yang cocok dengan filter pencarian saat ini.'
              : 'Tambahkan agenda kegiatan RT agar warga dapat mengetahui jadwal rapat, kerja bakti, atau acara lingkungan.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {filteredAgenda.map((item) => {
            const hasEndDate = item.TANGGAL_SELESAI && item.TANGGAL_SELESAI !== item.TANGGAL_MULAI;
            return (
              <div
                key={item.ID_AGENDA}
                className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-slate-300 transition-colors"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                        {item.KATEGORI || 'Umum'}
                      </p>
                      <h3 className="text-base font-bold text-slate-900 mt-0.5 leading-snug">
                        {item.JUDUL}
                      </h3>
                    </div>
                    <span
                      className={cn(
                        'px-2.5 py-1 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0',
                        STATUS_BADGE_MAP[item.STATUS] || STATUS_BADGE_MAP.Terjadwal
                      )}
                    >
                      {item.STATUS}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs text-slate-600 pt-1">
                    <div className="flex items-center gap-2">
                      <CalendarDays size={14} className="text-slate-400 shrink-0" />
                      <span className="tabular-nums font-medium">
                        {formatDate(item.TANGGAL_MULAI)}
                        {hasEndDate ? ` – ${formatDate(item.TANGGAL_SELESAI!)}` : ''}
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <Clock size={14} className="text-slate-400 shrink-0" />
                      <span className="tabular-nums">{item.WAKTU || '-'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <MapPin size={14} className="text-slate-400 shrink-0" />
                      <span className="truncate">{item.LOKASI || '-'}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <UserCheck size={14} className="text-slate-400 shrink-0" />
                      <span className="truncate">PJ: {item.PENANGGUNG_JAWAB || '-'}</span>
                    </div>
                  </div>

                  {item.DESKRIPSI && (
                    <p className="text-xs text-slate-600 leading-relaxed line-clamp-3 border-t border-slate-100 pt-3">
                      {item.DESKRIPSI}
                    </p>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setDetailTarget(item)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-slate-700 hover:bg-slate-50 text-xs font-medium flex items-center gap-1 cursor-pointer"
                    >
                      <Eye size={13} />
                      <span>Detail</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleShareWhatsApp(item)}
                      className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50/70 text-emerald-700 hover:bg-emerald-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                      title="Bagikan undangan agenda lewat WhatsApp"
                    >
                      <MessageCircle size={13} />
                      <span>Bagikan WA</span>
                    </button>
                  </div>

                  {canManage && (
                    <div className="flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => openEditModal(item)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-100 cursor-pointer"
                        title="Ubah agenda"
                      >
                        <Edit2 size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setDeleteTarget(item)}
                        className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        title="Hapus agenda"
                      >
                        <Trash2 size={15} />
                      </button>
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal Tambah / Edit Agenda */}
      {isFormOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isEditing ? 'Ubah Agenda Kegiatan' : 'Tambah Agenda Kegiatan'}
                </h3>
                <p className="text-xs text-slate-500">
                  Lengkapi rincian jadwal dan penanggungjawab kegiatan RT.
                </p>
              </div>
              <button
                type="button"
                onClick={closeFormModal}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>

            <form onSubmit={handleSave} className="p-6 overflow-y-auto space-y-4">
              {feedback?.type === 'error' && (
                <div className="p-3 rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs font-medium">
                  {feedback.text}
                </div>
              )}

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Judul Kegiatan / Agenda *
                </label>
                <input
                  type="text"
                  required
                  value={formData.JUDUL}
                  onChange={(e) => setFormData({ ...formData, JUDUL: e.target.value })}
                  placeholder="Contoh: Kerja Bakti Bersih Selokan & Taman RT"
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Mulai *
                  </label>
                  <input
                    type="date"
                    required
                    value={formData.TANGGAL_MULAI}
                    onChange={(e) => setFormData({ ...formData, TANGGAL_MULAI: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tanggal Selesai (Opsional)
                  </label>
                  <input
                    type="date"
                    value={formData.TANGGAL_SELESAI}
                    min={formData.TANGGAL_MULAI || undefined}
                    onChange={(e) => setFormData({ ...formData, TANGGAL_SELESAI: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Waktu / Jam *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.WAKTU}
                    onChange={(e) => setFormData({ ...formData, WAKTU: e.target.value })}
                    placeholder="Contoh: 07:30 - 11:00 WIB"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Kategori *
                  </label>
                  <select
                    value={formData.KATEGORI}
                    onChange={(e) => setFormData({ ...formData, KATEGORI: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  >
                    {categories.map((cat) => (
                      <option key={cat} value={cat}>
                        {cat}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Lokasi Kegiatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.LOKASI}
                    onChange={(e) => setFormData({ ...formData, LOKASI: e.target.value })}
                    placeholder="Contoh: Balai Pertemuan RT 004"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Penanggungjawab *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.PENANGGUNG_JAWAB}
                    onChange={(e) =>
                      setFormData({ ...formData, PENANGGUNG_JAWAB: e.target.value })
                    }
                    placeholder="Nama koordinator kegiatan"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Status Agenda *
                </label>
                <select
                  value={formData.STATUS}
                  onChange={(e) =>
                    setFormData({ ...formData, STATUS: e.target.value as AgendaStatus })
                  }
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                >
                  {AGENDA_STATUS_OPTIONS.map((st) => (
                    <option key={st} value={st}>
                      {st}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Deskripsi Kegiatan
                </label>
                <textarea
                  rows={4}
                  value={formData.DESKRIPSI}
                  onChange={(e) => setFormData({ ...formData, DESKRIPSI: e.target.value })}
                  placeholder="Susunan acara, perlengkapan yang perlu dibawa warga, atau catatan tambahan..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                <div className="text-[11px] font-medium">
                  {autoSaveStatus.status === 'saving' && (
                    <span className="inline-flex items-center gap-1.5 text-slate-600">
                      <Loader2 size={12} className="animate-spin text-brand-primary" />
                      <span>{autoSaveStatus.text}</span>
                    </span>
                  )}
                  {autoSaveStatus.status === 'saved' && (
                    <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                      <CheckCircle2 size={12} />
                      <span>{autoSaveStatus.text}</span>
                    </span>
                  )}
                  {autoSaveStatus.status === 'warning' && (
                    <span className="inline-flex items-center gap-1.5 text-amber-700">
                      <AlertCircle size={12} />
                      <span>{autoSaveStatus.text}</span>
                    </span>
                  )}
                  {autoSaveStatus.status === 'error' && (
                    <span className="inline-flex items-center gap-1.5 text-rose-600">
                      <AlertCircle size={12} />
                      <span>{autoSaveStatus.text}</span>
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={closeFormModal}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    {isEditing ? 'Tutup' : 'Batal'}
                  </button>
                  <button
                    type="submit"
                    disabled={saving}
                    className="px-5 py-2 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    <span>{isEditing ? 'Simpan Perubahan' : 'Simpan Agenda'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Detail Agenda */}
      {detailTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-lg overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                  {detailTarget.KATEGORI}
                </p>
                <h3 className="text-base font-bold text-slate-900">{detailTarget.JUDUL}</h3>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="p-6 space-y-4 text-xs">
              <div className="grid grid-cols-2 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-4">
                <div>
                  <span className="text-slate-500 block">Tanggal Mulai</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {formatDate(detailTarget.TANGGAL_MULAI)}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Tanggal Selesai</span>
                  <span className="font-semibold text-slate-900 tabular-nums">
                    {detailTarget.TANGGAL_SELESAI
                      ? formatDate(detailTarget.TANGGAL_SELESAI)
                      : 'Selesai di hari yang sama'}
                  </span>
                </div>
                <div>
                  <span className="text-slate-500 block">Waktu / Jam</span>
                  <span className="font-semibold text-slate-900">{detailTarget.WAKTU}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Status</span>
                  <span className="font-semibold text-slate-900">{detailTarget.STATUS}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Lokasi</span>
                  <span className="font-semibold text-slate-900">{detailTarget.LOKASI}</span>
                </div>
                <div>
                  <span className="text-slate-500 block">Penanggungjawab</span>
                  <span className="font-semibold text-slate-900">
                    {detailTarget.PENANGGUNG_JAWAB}
                  </span>
                </div>
              </div>

              <div>
                <h4 className="font-semibold text-slate-700 mb-1">Deskripsi Kegiatan</h4>
                <p className="text-slate-600 leading-relaxed whitespace-pre-line">
                  {detailTarget.DESKRIPSI || 'Tidak ada keterangan tambahan.'}
                </p>
              </div>
            </div>
            <div className="px-6 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => handleShareWhatsApp(detailTarget)}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
              >
                <MessageCircle size={14} />
                <span>Bagikan ke WhatsApp</span>
              </button>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="px-4 py-2 rounded-lg border border-slate-200 bg-white text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Tutup
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Hapus Agenda Kegiatan?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Agenda <strong className="text-slate-900">{deleteTarget.JUDUL}</strong> akan dihapus
              permanen dari jadwal kegiatan RT.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDelete}
                disabled={deleting}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {deleting && <Loader2 size={14} className="animate-spin" />}
                <span>Ya, Hapus</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
