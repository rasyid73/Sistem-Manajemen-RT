import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Network,
  List,
  Plus,
  Search,
  Download,
  Edit2,
  Trash2,
  Phone,
  MessageCircle,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
  Upload,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { Setting, StrukturPengurus, User, Warga } from '../types';
import { api } from '../services/api';
import { cn, getLocalDateYMD } from '../lib/utils';
import { compressImageFile } from '../utils/imageHelper';
import {
  formatIndonesianPhone,
  formatPhoneDisplay,
  openWhatsAppWeb,
  validateIndonesianPhone,
} from '../utils/phoneHelper';
import { sanitizeExcelRows } from '../utils/exportHelper';

const LEVEL_INFO: Record<1 | 2 | 3 | 4, { title: string; subtitle: string }> = {
  1: { title: 'Pimpinan Utama', subtitle: 'Ketua RT' },
  2: { title: 'Pengurus Inti', subtitle: 'Wakil Ketua / Sekretaris / Bendahara' },
  3: { title: 'Koordinator Seksi / Bidang', subtitle: 'Keamanan, Kebersihan, Sosial, Pemuda' },
  4: { title: 'Anggota & Tim Kerja', subtitle: 'Pelaksana Lapangan & Koordinator Blok' },
};

interface StrukturFormState {
  ID_PENGURUS?: string;
  NAMA: string;
  JABATAN: string;
  BIDANG: string;
  LEVEL: 1 | 2 | 3 | 4;
  NO_HP: string;
  PERIODE: string;
  URUTAN: string;
  FOTO: string;
  STATUS: 'Aktif' | 'Nonaktif';
  TUGAS: string;
}

const createEmptyStrukturForm = (count = 0): StrukturFormState => {
  const yr = new Date().getFullYear();
  return {
    NAMA: '',
    JABATAN: '',
    BIDANG: '',
    LEVEL: 3,
    NO_HP: '',
    PERIODE: `${yr} - ${yr + 3}`,
    URUTAN: String(count + 1),
    FOTO: '',
    STATUS: 'Aktif',
    TUGAS: '',
  };
};

function AvatarPengurus({ foto, nama }: { foto?: string; nama: string }) {
  const initials = String(nama || 'RT')
    .split(/\s+/)
    .slice(0, 2)
    .map((s) => s.charAt(0).toUpperCase())
    .join('');

  if (foto) {
    return (
      <img
        src={foto}
        alt={nama}
        className="w-12 h-12 rounded-xl object-cover border border-slate-200 shrink-0"
      />
    );
  }
  return (
    <div className="w-12 h-12 rounded-xl bg-slate-100 border border-slate-200 text-slate-700 font-bold text-sm flex items-center justify-center shrink-0">
      {initials || 'RT'}
    </div>
  );
}

export default function StrukturOrganisasiPage({ user }: { user: User }) {
  const canManage = ['admin', 'ketua', 'sekretaris'].includes(user.ROLE);

  const [strukturList, setStrukturList] = useState<StrukturPengurus[]>([]);
  const [settings, setSettings] = useState<Partial<Setting> | null>(null);
  const [wargaList, setWargaList] = useState<Warga[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [viewMode, setViewMode] = useState<'bagan' | 'daftar'>('bagan');
  const [searchTerm, setSearchTerm] = useState('');
  const [filterStatus, setFilterStatus] = useState<'Semua' | 'Aktif' | 'Nonaktif'>('Semua');

  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isEditing, setIsEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [compressing, setCompressing] = useState(false);
  const [formData, setFormData] = useState<StrukturFormState>(() => createEmptyStrukturForm());
  const [autoSaveStatus, setAutoSaveStatus] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'warning' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });
  const lastSavedEditRef = useRef<string>('');
  const editTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const formDataRef = useRef<StrukturFormState>(formData);
  const isModalOpenRef = useRef<boolean>(false);
  const isEditingRef = useRef<boolean>(false);
  const STRUKTUR_DRAFT_KEY = 'rt_draft_struktur_new';

  const [deleteTarget, setDeleteTarget] = useState<StrukturPengurus | null>(null);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  useEffect(() => {
    isModalOpenRef.current = isModalOpen;
  }, [isModalOpen]);

  useEffect(() => {
    isEditingRef.current = isEditing;
  }, [isEditing]);

  const flushEditIfDirty = useCallback(() => {
    if (editTimerRef.current) {
      clearTimeout(editTimerRef.current);
      editTimerRef.current = null;
    }
    if (!canManage || !isModalOpenRef.current || !isEditingRef.current) return;
    const current = formDataRef.current;
    if (!current.ID_PENGURUS) return;
    if (!current.NAMA.trim() || !current.JABATAN.trim()) return;
    if (current.NO_HP.trim() && validateIndonesianPhone(current.NO_HP, false)) return;
    const snap = JSON.stringify(current);
    if (snap === lastSavedEditRef.current) return;

    lastSavedEditRef.current = snap;
    const payload = {
      ...current,
      NO_HP: current.NO_HP.trim() ? formatIndonesianPhone(current.NO_HP) : '',
      URUTAN: Number(current.URUTAN) || 1,
    };
    void api.fetch('updateStruktur', payload).catch(() => {});
  }, [canManage]);

  const closeStrukturModal = () => {
    flushEditIfDirty();
    setIsModalOpen(false);
  };

  const loadData = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    setErrorMsg(null);
    try {
      const [strRes, setRes, wrgRes] = await Promise.all([
        api.fetch('getStruktur', {}, silent ? { forceRefresh: true } : undefined),
        api.fetch('getSettings').catch(() => []),
        canManage ? api.fetch('getWarga').catch(() => []) : Promise.resolve([]),
      ]);
      setStrukturList(Array.isArray(strRes) ? strRes : []);
      if (Array.isArray(setRes) && setRes.length > 0) {
        setSettings(setRes[0]);
      }
      setWargaList(Array.isArray(wrgRes) ? wrgRes : []);
    } catch (err: any) {
      if (!silent) setErrorMsg(err?.message || 'Gagal memuat struktur organisasi RT.');
    } finally {
      if (!silent) setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    loadData();
    return () => {
      flushEditIfDirty();
    };
  }, [loadData, flushEditIfDirty]);

  const filteredList = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return strukturList.filter((item) => {
      const matchSearch =
        !q ||
        String(item.NAMA || '').toLowerCase().includes(q) ||
        String(item.JABATAN || '').toLowerCase().includes(q) ||
        String(item.BIDANG || '').toLowerCase().includes(q) ||
        String(item.TUGAS || '').toLowerCase().includes(q);
      const itemStatus = item.STATUS || 'Aktif';
      const matchStatus = filterStatus === 'Semua' || itemStatus === filterStatus;
      return matchSearch && matchStatus;
    });
  }, [strukturList, searchTerm, filterStatus]);

  const groupedByLevel = useMemo(() => {
    const tiers: Array<1 | 2 | 3 | 4> = [1, 2, 3, 4];
    return tiers
      .map((level) => ({
        level,
        ...LEVEL_INFO[level],
        items: filteredList.filter((item) => Number(item.LEVEL) === level),
      }))
      .filter((tier) => tier.items.length > 0);
  }, [filteredList]);

  const openCreateModal = () => {
    setIsEditing(false);
    setAutoSaveStatus({ status: 'idle', text: '' });
    let initial = createEmptyStrukturForm(strukturList.length);
    try {
      const rawDraft = localStorage.getItem(STRUKTUR_DRAFT_KEY);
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
    setIsModalOpen(true);
  };

  const openEditModal = (item: StrukturPengurus) => {
    setIsEditing(true);
    const nextState: StrukturFormState = {
      ID_PENGURUS: item.ID_PENGURUS,
      NAMA: item.NAMA || '',
      JABATAN: item.JABATAN || '',
      BIDANG: item.BIDANG || '',
      LEVEL: ([1, 2, 3, 4].includes(Number(item.LEVEL)) ? Number(item.LEVEL) : 3) as 1 | 2 | 3 | 4,
      NO_HP: item.NO_HP || '',
      PERIODE: item.PERIODE || '',
      URUTAN: String(item.URUTAN ?? 1),
      FOTO: item.FOTO || '',
      STATUS: item.STATUS === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
      TUGAS: item.TUGAS || '',
    };
    lastSavedEditRef.current = JSON.stringify(nextState);
    setAutoSaveStatus({ status: 'idle', text: '' });
    setFormData(nextState);
    setFeedback(null);
    setIsModalOpen(true);
  };

  const handleSelectWarga = (nama: string) => {
    const matched = wargaList.find(
      (w) => String(w.NAMA_LENGKAP || '').toLowerCase() === nama.trim().toLowerCase()
    );
    setFormData((prev) => ({
      ...prev,
      NAMA: nama,
      NO_HP: matched?.HP_WHATSAPP ? matched.HP_WHATSAPP : prev.NO_HP,
    }));
  };

  const persistStrukturEdit = useCallback(
    async (nextForm: StrukturFormState, savedLabel = 'Tersimpan otomatis') => {
      if (!canManage || !nextForm.ID_PENGURUS) return;
      if (!nextForm.NAMA.trim() || !nextForm.JABATAN.trim()) {
        setAutoSaveStatus({ status: 'warning', text: 'Nama & jabatan wajib diisi untuk simpan otomatis' });
        return;
      }
      if (nextForm.NO_HP.trim()) {
        const phoneErr = validateIndonesianPhone(nextForm.NO_HP, false);
        if (phoneErr) {
          setAutoSaveStatus({ status: 'warning', text: phoneErr });
          return;
        }
      }
      const snap = JSON.stringify(nextForm);
      if (snap === lastSavedEditRef.current) return;

      try {
        setAutoSaveStatus({ status: 'saving', text: 'Menyimpan otomatis...' });
        const payload = {
          ...nextForm,
          NO_HP: nextForm.NO_HP.trim() ? formatIndonesianPhone(nextForm.NO_HP) : '',
          URUTAN: Number(nextForm.URUTAN) || 1,
        };
        const res = await api.fetch('updateStruktur', payload);
        if (res?.success === false) {
          throw new Error(res?.message || 'Gagal menyimpan perubahan pengurus.');
        }
        lastSavedEditRef.current = snap;
        setAutoSaveStatus({ status: 'saved', text: savedLabel });
        await loadData(true);
      } catch (err: any) {
        setAutoSaveStatus({ status: 'error', text: err?.message || 'Gagal menyimpan otomatis' });
      }
    },
    [canManage, loadData]
  );

  // Auto-save edit changes to server or new form draft to localStorage
  useEffect(() => {
    if (!isModalOpen || !canManage) return;
    if (!isEditing) {
      try {
        localStorage.setItem(STRUKTUR_DRAFT_KEY, JSON.stringify(formData));
        if (formData.NAMA.trim() || formData.JABATAN.trim() || formData.FOTO) {
          setAutoSaveStatus({ status: 'saved', text: 'Draft tersimpan otomatis' });
        }
      } catch {}
      return;
    }

    if (!formData.ID_PENGURUS) return;
    const snap = JSON.stringify(formData);
    if (snap === lastSavedEditRef.current) return;

    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    editTimerRef.current = setTimeout(() => {
      void persistStrukturEdit(formData);
    }, 700);

    return () => {
      if (editTimerRef.current) clearTimeout(editTimerRef.current);
    };
  }, [formData, isModalOpen, isEditing, canManage, persistStrukturEdit]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', text: 'File foto harus berupa gambar (JPG, PNG, WebP).' });
      return;
    }
    setCompressing(true);
    try {
      const compressed = await compressImageFile(file, 640, 0.82);
      const nextForm = { ...formData, FOTO: compressed };
      setFormData(nextForm);
      if (isEditing && nextForm.ID_PENGURUS) {
        if (editTimerRef.current) clearTimeout(editTimerRef.current);
        await persistStrukturEdit(nextForm, 'Foto pengurus otomatis tersimpan');
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memproses foto pengurus.' });
    } finally {
      setCompressing(false);
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    if (!formData.NAMA.trim() || !formData.JABATAN.trim()) {
      setFeedback({ type: 'error', text: 'Nama pengurus dan jabatan wajib diisi.' });
      return;
    }

    if (formData.NO_HP.trim()) {
      const phoneErr = validateIndonesianPhone(formData.NO_HP, false);
      if (phoneErr) {
        setFeedback({ type: 'error', text: phoneErr });
        return;
      }
    }

    if (editTimerRef.current) clearTimeout(editTimerRef.current);
    setSaving(true);
    setFeedback(null);
    try {
      const action = isEditing ? 'updateStruktur' : 'tambahStruktur';
      const payload = {
        ...formData,
        NO_HP: formData.NO_HP.trim() ? formatIndonesianPhone(formData.NO_HP) : '',
        URUTAN: Number(formData.URUTAN) || 1,
      };
      const res = await api.fetch(action, payload);
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menyimpan anggota struktur.');
      }
      if (!isEditing) {
        try {
          localStorage.removeItem(STRUKTUR_DRAFT_KEY);
        } catch {}
      }
      setIsModalOpen(false);
      setFeedback({
        type: 'success',
        text: isEditing
          ? 'Data pengurus organisasi berhasil diperbarui.'
          : 'Anggota baru berhasil ditambahkan ke struktur organisasi.',
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan data struktur.' });
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget || !canManage) return;
    setDeleting(true);
    try {
      const res = await api.fetch('deleteStruktur', {
        id: deleteTarget.ID_PENGURUS,
        ID_PENGURUS: deleteTarget.ID_PENGURUS,
      });
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menghapus data pengurus.');
      }
      setDeleteTarget(null);
      setFeedback({
        type: 'success',
        text: `${deleteTarget.NAMA} (${deleteTarget.JABATAN}) telah dihapus dari struktur.`,
      });
      await loadData();
    } catch (err: any) {
      setDeleteTarget(null);
      setFeedback({ type: 'error', text: err?.message || 'Gagal menghapus data pengurus.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredList.length === 0) return;
    const rows = filteredList.map((item, idx) => ({
      No: idx + 1,
      Nama: item.NAMA,
      Jabatan: item.JABATAN,
      'Bidang / Seksi': item.BIDANG || '-',
      Tingkatan: LEVEL_INFO[item.LEVEL]?.title || `Level ${item.LEVEL}`,
      'No. HP / WA': item.NO_HP || '-',
      Periode: item.PERIODE || '-',
      Status: item.STATUS || 'Aktif',
      'Tugas Pokok': item.TUGAS || '-',
    }));
    const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Struktur RT');
    XLSX.writeFile(wb, `Struktur_Organisasi_RT_${getLocalDateYMD()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Struktur Organisasi RT {settings?.RT || '004'} / RW {settings?.RW || '003'}
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Susunan kepengurusan, koordinator bidang, kontak pengurus, dan uraian tugas lingkungan RT.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredList.length === 0}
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
              <span>Tambah Pengurus</span>
            </button>
          )}
        </div>
      </div>

      {/* Filter & Toggle Tampilan */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row items-stretch md:items-center gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama pengurus, jabatan, atau bidang..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          />
        </div>
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value as 'Semua' | 'Aktif' | 'Nonaktif')}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
        >
          <option value="Semua">Semua Status</option>
          <option value="Aktif">Aktif</option>
          <option value="Nonaktif">Nonaktif</option>
        </select>
        <div className="bg-slate-100 p-1 rounded-lg inline-flex items-center gap-1 self-start md:self-auto">
          <button
            type="button"
            onClick={() => setViewMode('bagan')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer',
              viewMode === 'bagan' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            )}
          >
            <Network size={14} />
            <span>Bagan Hirarki</span>
          </button>
          <button
            type="button"
            onClick={() => setViewMode('daftar')}
            className={cn(
              'px-3 py-1.5 rounded-md text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer',
              viewMode === 'daftar' ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
            )}
          >
            <List size={14} />
            <span>Daftar Pengurus</span>
          </button>
        </div>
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

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="animate-spin text-brand-primary" size={24} />
          <span className="text-xs font-medium">Memuat struktur organisasi RT...</span>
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
      ) : filteredList.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <Network className="mx-auto text-slate-300" size={36} />
          <h3 className="text-sm font-bold text-slate-700">Data Pengurus Belum Tersedia</h3>
          <p className="text-xs text-slate-500">
            Tambahkan pengurus RT untuk menampilkan susunan organisasi lingkungan.
          </p>
        </div>
      ) : viewMode === 'bagan' ? (
        <div className="space-y-6">
          {groupedByLevel.map((tier, tierIdx) => (
            <div key={tier.level} className="relative">
              {tierIdx > 0 && (
                <div className="flex justify-center -mt-4 mb-2" aria-hidden="true">
                  <div className="w-px h-5 bg-slate-300" />
                </div>
              )}
              <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-slate-100 pb-3">
                  <div>
                    <h3 className="text-xs font-bold uppercase tracking-wider text-slate-800">
                      Tingkat {tier.level} · {tier.title}
                    </h3>
                    <p className="text-[11px] text-slate-500">{tier.subtitle}</p>
                  </div>
                  <span className="text-xs font-semibold text-slate-500 tabular-nums">
                    {tier.items.length} pengurus
                  </span>
                </div>

                <div
                  className={cn(
                    'grid gap-4',
                    tier.level === 1 && tier.items.length === 1
                      ? 'grid-cols-1 max-w-md mx-auto'
                      : 'grid-cols-1 md:grid-cols-2 lg:grid-cols-3'
                  )}
                >
                  {tier.items.map((node) => (
                    <div
                      key={node.ID_PENGURUS}
                      className="border border-slate-200 rounded-xl p-4 bg-slate-50/40 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <AvatarPengurus foto={node.FOTO} nama={node.NAMA} />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-start justify-between gap-2">
                            <p className="text-[11px] font-bold uppercase tracking-wider text-brand-primary">
                              {node.JABATAN}
                            </p>
                            <span
                              className={cn(
                                'px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0',
                                (node.STATUS || 'Aktif') === 'Aktif'
                                  ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                  : 'bg-slate-100 text-slate-600 border-slate-200'
                              )}
                            >
                              {node.STATUS || 'Aktif'}
                            </span>
                          </div>
                          <h4 className="text-sm font-bold text-slate-900 mt-0.5 truncate">
                            {node.NAMA}
                          </h4>
                          <p className="text-[11px] text-slate-500">
                            {node.BIDANG ? `${node.BIDANG} · ` : ''}
                            Periode {node.PERIODE || '-'}
                          </p>
                        </div>
                      </div>

                      {node.TUGAS && (
                        <p className="text-xs text-slate-600 leading-relaxed border-t border-slate-200/70 pt-2.5">
                          {node.TUGAS}
                        </p>
                      )}

                      <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-200/70">
                        {node.NO_HP ? (
                          <button
                            type="button"
                            onClick={() =>
                              openWhatsAppWeb(
                                node.NO_HP,
                                `Halo Bapak/Ibu ${node.NAMA} (${node.JABATAN}), `
                              )
                            }
                            className="text-xs font-semibold text-emerald-700 hover:text-emerald-800 flex items-center gap-1.5 cursor-pointer"
                          >
                            <MessageCircle size={13} />
                            <span className="font-mono tabular-nums">
                              {formatPhoneDisplay(node.NO_HP)}
                            </span>
                          </button>
                        ) : (
                          <span className="text-[11px] text-slate-400">Kontak belum diisi</span>
                        )}

                        {canManage && (
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => openEditModal(node)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-200/60 cursor-pointer"
                              title="Ubah pengurus"
                            >
                              <Edit2 size={14} />
                            </button>
                            <button
                              type="button"
                              onClick={() => setDeleteTarget(node)}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                              title="Hapus pengurus"
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                  <th className="py-3 px-4">Pengurus</th>
                  <th className="py-3 px-4">Jabatan & Bidang</th>
                  <th className="py-3 px-4">Periode</th>
                  <th className="py-3 px-4">Kontak</th>
                  <th className="py-3 px-4">Status</th>
                  {canManage && <th className="py-3 px-4 text-right">Aksi</th>}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredList.map((node) => (
                  <tr key={node.ID_PENGURUS} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-3">
                        <AvatarPengurus foto={node.FOTO} nama={node.NAMA} />
                        <div>
                          <p className="font-bold text-slate-900">{node.NAMA}</p>
                          {node.TUGAS && (
                            <p className="text-[11px] text-slate-500 line-clamp-1 max-w-xs">
                              {node.TUGAS}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-slate-900">{node.JABATAN}</p>
                      <p className="text-[11px] text-slate-500">
                        Tingkat {node.LEVEL}
                        {node.BIDANG ? ` · ${node.BIDANG}` : ''}
                      </p>
                    </td>
                    <td className="py-3 px-4 tabular-nums text-slate-600">
                      {node.PERIODE || '-'}
                    </td>
                    <td className="py-3 px-4">
                      {node.NO_HP ? (
                        <button
                          type="button"
                          onClick={() => openWhatsAppWeb(node.NO_HP, '')}
                          className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline font-mono tabular-nums cursor-pointer"
                        >
                          <Phone size={12} />
                          <span>{formatPhoneDisplay(node.NO_HP)}</span>
                        </button>
                      ) : (
                        <span className="text-slate-400">-</span>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <span
                        className={cn(
                          'px-2 py-0.5 rounded border text-[11px] font-semibold',
                          (node.STATUS || 'Aktif') === 'Aktif'
                            ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                            : 'bg-slate-100 text-slate-600 border-slate-200'
                        )}
                      >
                        {node.STATUS || 'Aktif'}
                      </span>
                    </td>
                    {canManage && (
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => openEditModal(node)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-100 cursor-pointer"
                        >
                          <Edit2 size={14} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(node)}
                          className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    )}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Modal Tambah / Edit Pengurus */}
      {isModalOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-xl max-h-[90vh] flex flex-col overflow-hidden">
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-slate-900">
                  {isEditing ? 'Ubah Data Pengurus' : 'Tambah Anggota Struktur Organisasi'}
                </h3>
                <p className="text-xs text-slate-500">
                  Atur posisi hirarki, jabatan, kontak, serta uraian tugas pengurus RT.
                </p>
              </div>
              <button
                type="button"
                onClick={closeStrukturModal}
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

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Nama Lengkap *
                  </label>
                  <input
                    type="text"
                    required
                    list="struktur-warga-list"
                    value={formData.NAMA}
                    onChange={(e) => handleSelectWarga(e.target.value)}
                    placeholder="Ketik atau pilih nama warga"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                  <datalist id="struktur-warga-list">
                    {wargaList.map((w) => (
                      <option key={w.ID_WARGA} value={w.NAMA_LENGKAP} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Jabatan *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.JABATAN}
                    onChange={(e) => setFormData({ ...formData, JABATAN: e.target.value })}
                    placeholder="Contoh: Ketua RT / Seksi Keamanan"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Tingkatan Hirarki *
                  </label>
                  <select
                    value={formData.LEVEL}
                    onChange={(e) =>
                      setFormData({ ...formData, LEVEL: Number(e.target.value) as 1 | 2 | 3 | 4 })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  >
                    <option value={1}>1 - Pimpinan Utama</option>
                    <option value={2}>2 - Pengurus Inti</option>
                    <option value={3}>3 - Koordinator Seksi</option>
                    <option value={4}>4 - Anggota / Tim</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Bidang / Seksi
                  </label>
                  <input
                    type="text"
                    value={formData.BIDANG}
                    onChange={(e) => setFormData({ ...formData, BIDANG: e.target.value })}
                    placeholder="Contoh: Keamanan & Ketertiban"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Urutan Tampil
                  </label>
                  <input
                    type="number"
                    min={1}
                    value={formData.URUTAN}
                    onChange={(e) => setFormData({ ...formData, URUTAN: e.target.value })}
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    No. HP / WhatsApp
                  </label>
                  <input
                    type="tel"
                    value={formData.NO_HP}
                    onChange={(e) => setFormData({ ...formData, NO_HP: e.target.value })}
                    placeholder="081234567890"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Periode Jabatan
                  </label>
                  <input
                    type="text"
                    value={formData.PERIODE}
                    onChange={(e) => setFormData({ ...formData, PERIODE: e.target.value })}
                    placeholder="2025 - 2028"
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Status Kepengurusan
                  </label>
                  <select
                    value={formData.STATUS}
                    onChange={(e) =>
                      setFormData({
                        ...formData,
                        STATUS: e.target.value === 'Nonaktif' ? 'Nonaktif' : 'Aktif',
                      })
                    }
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  >
                    <option value="Aktif">Aktif</option>
                    <option value="Nonaktif">Nonaktif</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Tugas Pokok & Tanggung Jawab
                </label>
                <textarea
                  rows={3}
                  value={formData.TUGAS}
                  onChange={(e) => setFormData({ ...formData, TUGAS: e.target.value })}
                  placeholder="Ringkasan tugas atau wilayah koordinasi..."
                  className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Foto Pengurus (Opsional)
                </label>
                <div className="flex items-center gap-4">
                  <AvatarPengurus foto={formData.FOTO} nama={formData.NAMA} />
                  <div className="space-y-1.5">
                    <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                      {compressing ? (
                        <Loader2 size={14} className="animate-spin" />
                      ) : (
                        <Upload size={14} />
                      )}
                      <span>{formData.FOTO ? 'Ganti Foto' : 'Unggah Foto'}</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handlePhotoUpload}
                        className="hidden"
                      />
                    </label>
                    {formData.FOTO && (
                      <button
                        type="button"
                        onClick={async () => {
                          const nextForm = { ...formData, FOTO: '' };
                          setFormData(nextForm);
                          if (isEditing && nextForm.ID_PENGURUS) {
                            if (editTimerRef.current) clearTimeout(editTimerRef.current);
                            await persistStrukturEdit(nextForm, 'Foto pengurus dihapus otomatis');
                          }
                        }}
                        className="block text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Hapus Foto
                      </button>
                    )}
                  </div>
                </div>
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
                    onClick={closeStrukturModal}
                    className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                  >
                    {isEditing ? 'Tutup' : 'Batal'}
                  </button>
                  <button
                    type="submit"
                    disabled={saving || compressing}
                    className="px-5 py-2 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    <span>{isEditing ? 'Simpan Perubahan' : 'Tambahkan'}</span>
                  </button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus */}
      {deleteTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Hapus Anggota Struktur?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              <strong>{deleteTarget.NAMA}</strong> ({deleteTarget.JABATAN}) akan dihapus dari bagan
              struktur organisasi RT.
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
