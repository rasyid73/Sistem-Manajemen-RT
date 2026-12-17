import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Package,
  ClipboardCheck,
  PlusSquare,
  Search,
  Download,
  Edit2,
  Trash2,
  CheckCircle2,
  AlertCircle,
  Loader2,
  X,
  Upload,
  MapPin,
  Phone,
  Calendar,
  MessageCircle,
  RotateCcw,
  ArrowRightLeft,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import {
  InventarisBarang,
  InventarisPeminjaman,
  KondisiBarang,
  User,
  Warga,
} from '../types';
import { api } from '../services/api';
import { cn, formatDate, getLocalDateYMD } from '../lib/utils';
import { compressImageFile } from '../utils/imageHelper';
import {
  formatIndonesianPhone,
  formatPhoneDisplay,
  openWhatsAppWeb,
  validateIndonesianPhone,
} from '../utils/phoneHelper';
import { sanitizeExcelRows } from '../utils/exportHelper';

type ActiveTab = 'daftar' | 'peminjaman' | 'tambah_barang';

const KATEGORI_BARANG = [
  'Tenda & Kursi',
  'Elektronik & Audio',
  'Perlengkapan Acara',
  'Kebersihan & Lingkungan',
  'Keamanan & Siskamling',
  'Olahraga & Kesehatan',
  'Peralatan Kantor RT',
  'Lainnya',
];

const KONDISI_OPTIONS: KondisiBarang[] = [
  'Baik',
  'Rusak Ringan',
  'Rusak Berat',
  'Perlu Perbaikan',
];

const KONDISI_STYLE: Record<KondisiBarang, string> = {
  Baik: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  'Rusak Ringan': 'bg-amber-50 text-amber-700 border-amber-200',
  'Rusak Berat': 'bg-rose-50 text-rose-700 border-rose-200',
  'Perlu Perbaikan': 'bg-orange-50 text-orange-700 border-orange-200',
};

function ItemPhotoFallback({ name }: { name: string }) {
  return (
    <div className="w-full h-full bg-slate-100 flex flex-col items-center justify-center text-slate-400 select-none">
      <svg
        width="36"
        height="36"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
        aria-hidden="true"
      >
        <path d="M21 8a2 2 0 0 0-1-1.73l-7-4a2 2 0 0 0-2 0l-7 4A2 2 0 0 0 3 8v8a2 2 0 0 0 1 1.73l7 4a2 2 0 0 0 2 0l7-4A2 2 0 0 0 21 16Z" />
        <path d="m3.3 7 8.7 5 8.7-5" />
        <path d="M12 22V12" />
      </svg>
      <span className="text-[10px] font-medium text-slate-400 mt-1 px-2 truncate max-w-full">
        {name || 'Tanpa Foto'}
      </span>
    </div>
  );
}

export default function InventarisPage({ user }: { user: User }) {
  const canManage = ['admin', 'ketua', 'sekretaris', 'bendahara'].includes(user.ROLE);

  const [activeTab, setActiveTab] = useState<ActiveTab>('daftar');
  const [barangList, setBarangList] = useState<InventarisBarang[]>([]);
  const [peminjamanList, setPeminjamanList] = useState<InventarisPeminjaman[]>([]);
  const [wargaList, setWargaList] = useState<Warga[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  // Filters Daftar Barang
  const [searchBarang, setSearchBarang] = useState('');
  const [filterKategori, setFilterKategori] = useState('Semua');
  const [filterKondisi, setFilterKondisi] = useState<'Semua' | KondisiBarang>('Semua');
  const [previewPhoto, setPreviewPhoto] = useState<{ src: string; title: string } | null>(null);

  // Form Tambah / Edit Barang
  const [editingBarangId, setEditingBarangId] = useState<string | null>(null);
  const [barangForm, setBarangForm] = useState({
    NAMA_BARANG: '',
    KATEGORI: 'Tenda & Kursi',
    JUMLAH_UNIT: '1',
    KONDISI: 'Baik' as KondisiBarang,
    LOKASI_PENYIMPANAN: 'Gudang RT',
    KETERANGAN: '',
    FOTO_BARANG: '',
  });
  const [savingBarang, setSavingBarang] = useState(false);
  const [compressingPhoto, setCompressingPhoto] = useState(false);

  // Filters & Form Peminjaman
  const [searchPinjam, setSearchPinjam] = useState('');
  const [filterPinjamStatus, setFilterPinjamStatus] = useState<'Semua' | 'Dipinjam' | 'Dikembalikan'>('Semua');
  const [editingPinjamId, setEditingPinjamId] = useState<string | null>(null);
  const [pinjamForm, setPinjamForm] = useState({
    ID_BARANG: '',
    NAMA_BARANG: '',
    JUMLAH_UNIT: '1',
    TANGGAL_PINJAM: getLocalDateYMD(),
    NAMA_PEMINJAM: '',
    NO_HP: '',
    TANGGAL_KEMBALI: '',
    KETERANGAN: '',
  });
  const [savingPinjam, setSavingPinjam] = useState(false);

  const [barangAutoSave, setBarangAutoSave] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'warning' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });
  const [pinjamAutoSave, setPinjamAutoSave] = useState<{
    status: 'idle' | 'saving' | 'saved' | 'warning' | 'error';
    text: string;
  }>({ status: 'idle', text: '' });

  const lastSavedBarangRef = useRef<string>('');
  const lastSavedPinjamRef = useRef<string>('');
  const barangTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pinjamTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const isMountedRef = useRef(true);
  const canManageRef = useRef(canManage);
  const editingBarangIdRef = useRef<string | null>(editingBarangId);
  const barangFormRef = useRef(barangForm);
  const editingPinjamIdRef = useRef<string | null>(editingPinjamId);
  const pinjamFormRef = useRef(pinjamForm);
  const INVENTARIS_BARANG_DRAFT_KEY = 'rt_draft_inventaris_barang_new';
  const INVENTARIS_PINJAM_DRAFT_KEY = 'rt_draft_inventaris_pinjam_new';

  useEffect(() => {
    canManageRef.current = canManage;
  }, [canManage]);

  useEffect(() => {
    editingBarangIdRef.current = editingBarangId;
  }, [editingBarangId]);

  useEffect(() => {
    barangFormRef.current = barangForm;
  }, [barangForm]);

  useEffect(() => {
    editingPinjamIdRef.current = editingPinjamId;
  }, [editingPinjamId]);

  useEffect(() => {
    pinjamFormRef.current = pinjamForm;
  }, [pinjamForm]);

  // Delete confirmation modals
  const [deleteBarangTarget, setDeleteBarangTarget] = useState<InventarisBarang | null>(null);
  const [deletePinjamTarget, setDeletePinjamTarget] = useState<InventarisPeminjaman | null>(null);
  const [deleting, setDeleting] = useState(false);

  const loadData = useCallback(async (silent = false) => {
    if (!silent && isMountedRef.current) setLoading(true);
    if (isMountedRef.current) setErrorMsg(null);
    try {
      const [invRes, pjmRes, wargaRes] = await Promise.all([
        api.fetch('getInventaris', {}, silent ? { forceRefresh: true } : undefined),
        api.fetch('getPeminjaman', {}, silent ? { forceRefresh: true } : undefined),
        canManage ? api.fetch('getWarga').catch(() => []) : Promise.resolve([]),
      ]);
      if (!isMountedRef.current) return;
      setBarangList(Array.isArray(invRes) ? invRes : []);
      setPeminjamanList(Array.isArray(pjmRes) ? pjmRes : []);
      setWargaList(Array.isArray(wargaRes) ? wargaRes : []);
    } catch (err: any) {
      if (!silent && isMountedRef.current) setErrorMsg(err?.message || 'Gagal memuat data inventaris RT.');
    } finally {
      if (!silent && isMountedRef.current) setLoading(false);
    }
  }, [canManage]);

  useEffect(() => {
    isMountedRef.current = true;
    loadData();
    // Restore new drafts if present
    try {
      const bDraft = localStorage.getItem(INVENTARIS_BARANG_DRAFT_KEY);
      if (bDraft) {
        const parsed = JSON.parse(bDraft);
        if (parsed && typeof parsed === 'object') {
          setBarangForm((prev) => ({ ...prev, ...parsed }));
        }
      }
      const pDraft = localStorage.getItem(INVENTARIS_PINJAM_DRAFT_KEY);
      if (pDraft) {
        const parsed = JSON.parse(pDraft);
        if (parsed && typeof parsed === 'object') {
          setPinjamForm((prev) => ({ ...prev, ...parsed }));
        }
      }
    } catch {}

    return () => {
      isMountedRef.current = false;
      if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
      if (pinjamTimerRef.current) clearTimeout(pinjamTimerRef.current);

      if (canManageRef.current && editingBarangIdRef.current) {
        const form = barangFormRef.current;
        const id = editingBarangIdRef.current;
        const qty = Number(form.JUMLAH_UNIT);
        const snap = JSON.stringify({ id, ...form });
        if (
          form.NAMA_BARANG.trim() &&
          form.LOKASI_PENYIMPANAN.trim() &&
          Number.isInteger(qty) &&
          qty >= 0 &&
          snap !== lastSavedBarangRef.current
        ) {
          lastSavedBarangRef.current = snap;
          void api.fetch('updateInventaris', { ...form, ID_BARANG: id, JUMLAH_UNIT: qty }).catch(() => {});
        }
      }

      if (canManageRef.current && editingPinjamIdRef.current) {
        const form = pinjamFormRef.current;
        const id = editingPinjamIdRef.current;
        const qty = Number(form.JUMLAH_UNIT);
        const snap = JSON.stringify({ id, ...form });
        if (
          form.NAMA_BARANG.trim() &&
          form.NAMA_PEMINJAM.trim() &&
          Number.isInteger(qty) &&
          qty > 0 &&
          !validateIndonesianPhone(form.NO_HP, true) &&
          !(form.TANGGAL_KEMBALI && form.TANGGAL_KEMBALI < form.TANGGAL_PINJAM) &&
          snap !== lastSavedPinjamRef.current
        ) {
          lastSavedPinjamRef.current = snap;
          void api
            .fetch('updatePeminjaman', {
              ...form,
              ID_PEMINJAMAN: id,
              JUMLAH_UNIT: qty,
              NO_HP: formatIndonesianPhone(form.NO_HP),
            })
            .catch(() => {});
        }
      }
    };
  }, [loadData]);

  // Hitung unit sedang dipinjam per barang
  const borrowedByItemId = useMemo(() => {
    const map: Record<string, number> = {};
    for (const p of peminjamanList) {
      if (p.STATUS_PINJAM === 'Dipinjam' && p.ID_BARANG) {
        map[p.ID_BARANG] = (map[p.ID_BARANG] || 0) + Number(p.JUMLAH_UNIT || 0);
      }
    }
    return map;
  }, [peminjamanList]);

  const stats = useMemo(() => {
    const totalJenis = barangList.length;
    const totalUnit = barangList.reduce((acc, b) => acc + Number(b.JUMLAH_UNIT || 0), 0);
    const totalDipinjam = peminjamanList
      .filter((p) => p.STATUS_PINJAM === 'Dipinjam')
      .reduce((acc, p) => acc + Number(p.JUMLAH_UNIT || 0), 0);
    const tersedia = Math.max(0, totalUnit - totalDipinjam);
    return { totalJenis, totalUnit, totalDipinjam, tersedia };
  }, [barangList, peminjamanList]);

  const categories = useMemo(() => {
    const dynamic = barangList.map((b) => String(b.KATEGORI || '').trim()).filter(Boolean);
    return Array.from(new Set([...KATEGORI_BARANG, ...dynamic]));
  }, [barangList]);

  const filteredBarang = useMemo(() => {
    const q = searchBarang.trim().toLowerCase();
    return barangList.filter((item) => {
      const matchSearch =
        !q ||
        String(item.NAMA_BARANG || '').toLowerCase().includes(q) ||
        String(item.LOKASI_PENYIMPANAN || '').toLowerCase().includes(q) ||
        String(item.KETERANGAN || '').toLowerCase().includes(q);
      const matchKat = filterKategori === 'Semua' || item.KATEGORI === filterKategori;
      const matchKon = filterKondisi === 'Semua' || item.KONDISI === filterKondisi;
      return matchSearch && matchKat && matchKon;
    });
  }, [barangList, searchBarang, filterKategori, filterKondisi]);

  const filteredPeminjaman = useMemo(() => {
    const q = searchPinjam.trim().toLowerCase();
    return peminjamanList.filter((p) => {
      const matchSearch =
        !q ||
        String(p.NAMA_BARANG || '').toLowerCase().includes(q) ||
        String(p.NAMA_PEMINJAM || '').toLowerCase().includes(q) ||
        String(p.NO_HP || '').toLowerCase().includes(q) ||
        String(p.KETERANGAN || '').toLowerCase().includes(q);
      const matchStatus = filterPinjamStatus === 'Semua' || p.STATUS_PINJAM === filterPinjamStatus;
      return matchSearch && matchStatus;
    });
  }, [peminjamanList, searchPinjam, filterPinjamStatus]);

  const resetBarangForm = () => {
    setEditingBarangId(null);
    lastSavedBarangRef.current = '';
    setBarangAutoSave({ status: 'idle', text: '' });
    try {
      localStorage.removeItem(INVENTARIS_BARANG_DRAFT_KEY);
    } catch {}
    setBarangForm({
      NAMA_BARANG: '',
      KATEGORI: 'Tenda & Kursi',
      JUMLAH_UNIT: '1',
      KONDISI: 'Baik',
      LOKASI_PENYIMPANAN: 'Gudang RT',
      KETERANGAN: '',
      FOTO_BARANG: '',
    });
  };

  const resetPinjamForm = () => {
    setEditingPinjamId(null);
    lastSavedPinjamRef.current = '';
    setPinjamAutoSave({ status: 'idle', text: '' });
    try {
      localStorage.removeItem(INVENTARIS_PINJAM_DRAFT_KEY);
    } catch {}
    setPinjamForm({
      ID_BARANG: '',
      NAMA_BARANG: '',
      JUMLAH_UNIT: '1',
      TANGGAL_PINJAM: getLocalDateYMD(),
      NAMA_PEMINJAM: '',
      NO_HP: '',
      TANGGAL_KEMBALI: '',
      KETERANGAN: '',
    });
  };

  const persistBarangEdit = useCallback(
    async (nextForm: typeof barangForm, barangId: string, savedLabel = 'Tersimpan otomatis') => {
      if (!canManage || !barangId) return;
      const qty = Number(nextForm.JUMLAH_UNIT);
      if (!nextForm.NAMA_BARANG.trim() || !nextForm.LOKASI_PENYIMPANAN.trim()) {
        if (isMountedRef.current) {
          setBarangAutoSave({ status: 'warning', text: 'Nama barang & lokasi wajib diisi untuk simpan otomatis' });
        }
        return;
      }
      if (!Number.isInteger(qty) || qty < 0) {
        if (isMountedRef.current) {
          setBarangAutoSave({ status: 'warning', text: 'Jumlah unit harus angka bulat >= 0' });
        }
        return;
      }
      const snap = JSON.stringify({ id: barangId, ...nextForm });
      if (snap === lastSavedBarangRef.current) return;

      try {
        if (isMountedRef.current) setBarangAutoSave({ status: 'saving', text: 'Menyimpan otomatis...' });
        const res = await api.fetch('updateInventaris', {
          ...nextForm,
          ID_BARANG: barangId,
          JUMLAH_UNIT: qty,
        });
        if (res?.success === false) {
          throw new Error(res?.message || 'Gagal menyimpan barang.');
        }
        lastSavedBarangRef.current = snap;
        if (isMountedRef.current) {
          setBarangAutoSave({ status: 'saved', text: savedLabel });
          await loadData(true);
        }
      } catch (err: any) {
        if (isMountedRef.current) {
          setBarangAutoSave({ status: 'error', text: err?.message || 'Gagal menyimpan otomatis' });
        }
      }
    },
    [canManage, loadData]
  );

  const persistPinjamEdit = useCallback(
    async (nextForm: typeof pinjamForm, pinjamId: string, savedLabel = 'Tersimpan otomatis') => {
      if (!canManage || !pinjamId) return;
      const qty = Number(nextForm.JUMLAH_UNIT);
      if (!nextForm.NAMA_BARANG.trim() || !nextForm.NAMA_PEMINJAM.trim() || !Number.isInteger(qty) || qty <= 0) {
        if (isMountedRef.current) {
          setPinjamAutoSave({ status: 'warning', text: 'Lengkapi barang, peminjam, & unit valid' });
        }
        return;
      }
      if (validateIndonesianPhone(nextForm.NO_HP, true)) {
        if (isMountedRef.current) {
          setPinjamAutoSave({ status: 'warning', text: 'Menunggu nomor HP valid untuk simpan otomatis' });
        }
        return;
      }
      if (nextForm.TANGGAL_KEMBALI && nextForm.TANGGAL_KEMBALI < nextForm.TANGGAL_PINJAM) {
        if (isMountedRef.current) {
          setPinjamAutoSave({ status: 'warning', text: 'Tanggal kembali harus >= tanggal pinjam' });
        }
        return;
      }
      const snap = JSON.stringify({ id: pinjamId, ...nextForm });
      if (snap === lastSavedPinjamRef.current) return;

      try {
        if (isMountedRef.current) setPinjamAutoSave({ status: 'saving', text: 'Menyimpan otomatis...' });
        const res = await api.fetch('updatePeminjaman', {
          ...nextForm,
          ID_PEMINJAMAN: pinjamId,
          JUMLAH_UNIT: qty,
          NO_HP: formatIndonesianPhone(nextForm.NO_HP),
        });
        if (res?.success === false) {
          throw new Error(res?.message || 'Gagal memperbarui peminjaman.');
        }
        lastSavedPinjamRef.current = snap;
        if (isMountedRef.current) {
          setPinjamAutoSave({ status: 'saved', text: savedLabel });
          await loadData(true);
        }
      } catch (err: any) {
        if (isMountedRef.current) {
          setPinjamAutoSave({ status: 'error', text: err?.message || 'Gagal menyimpan otomatis' });
        }
      }
    },
    [canManage, loadData]
  );

  const flushPendingEdits = useCallback(() => {
    if (barangTimerRef.current) {
      clearTimeout(barangTimerRef.current);
      barangTimerRef.current = null;
    }
    if (pinjamTimerRef.current) {
      clearTimeout(pinjamTimerRef.current);
      pinjamTimerRef.current = null;
    }
    if (canManageRef.current && editingBarangIdRef.current) {
      void persistBarangEdit(barangFormRef.current, editingBarangIdRef.current);
    }
    if (canManageRef.current && editingPinjamIdRef.current) {
      void persistPinjamEdit(pinjamFormRef.current, editingPinjamIdRef.current);
    }
  }, [persistBarangEdit, persistPinjamEdit]);

  // Auto-save edits for existing barang OR save local draft for new barang
  useEffect(() => {
    if (!canManage || loading) return;
    if (!editingBarangId) {
      try {
        localStorage.setItem(INVENTARIS_BARANG_DRAFT_KEY, JSON.stringify(barangForm));
        if (barangForm.NAMA_BARANG.trim() || barangForm.FOTO_BARANG || barangForm.KETERANGAN.trim()) {
          setBarangAutoSave({ status: 'saved', text: 'Draft tersimpan otomatis' });
        }
      } catch {}
      return;
    }

    const snap = JSON.stringify({ id: editingBarangId, ...barangForm });
    if (snap === lastSavedBarangRef.current) return;

    if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
    barangTimerRef.current = setTimeout(() => {
      void persistBarangEdit(barangForm, editingBarangId);
    }, 700);

    return () => {
      if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
    };
  }, [barangForm, editingBarangId, canManage, loading, persistBarangEdit]);

  // Auto-save edits for existing peminjaman OR save local draft for new peminjaman
  useEffect(() => {
    if (!canManage || loading) return;
    if (!editingPinjamId) {
      try {
        localStorage.setItem(INVENTARIS_PINJAM_DRAFT_KEY, JSON.stringify(pinjamForm));
        if (pinjamForm.NAMA_BARANG.trim() || pinjamForm.NAMA_PEMINJAM.trim()) {
          setPinjamAutoSave({ status: 'saved', text: 'Draft tersimpan otomatis' });
        }
      } catch {}
      return;
    }

    const snap = JSON.stringify({ id: editingPinjamId, ...pinjamForm });
    if (snap === lastSavedPinjamRef.current) return;

    const qty = Number(pinjamForm.JUMLAH_UNIT);
    if (!pinjamForm.NAMA_BARANG.trim() || !pinjamForm.NAMA_PEMINJAM.trim() || !Number.isInteger(qty) || qty <= 0) {
      setPinjamAutoSave({ status: 'warning', text: 'Lengkapi barang, peminjam, & unit valid' });
      return;
    }
    if (validateIndonesianPhone(pinjamForm.NO_HP, true)) {
      setPinjamAutoSave({ status: 'warning', text: 'Menunggu nomor HP valid untuk simpan otomatis' });
      return;
    }
    if (pinjamForm.TANGGAL_KEMBALI && pinjamForm.TANGGAL_KEMBALI < pinjamForm.TANGGAL_PINJAM) {
      setPinjamAutoSave({ status: 'warning', text: 'Tanggal kembali harus >= tanggal pinjam' });
      return;
    }

    if (pinjamTimerRef.current) clearTimeout(pinjamTimerRef.current);
    pinjamTimerRef.current = setTimeout(() => {
      void persistPinjamEdit(pinjamForm, editingPinjamId);
    }, 700);

    return () => {
      if (pinjamTimerRef.current) clearTimeout(pinjamTimerRef.current);
    };
  }, [pinjamForm, editingPinjamId, canManage, loading, persistPinjamEdit]);

  const handlePhotoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setFeedback({ type: 'error', text: 'File foto barang harus berupa gambar (JPG, PNG, WebP).' });
      return;
    }
    setCompressingPhoto(true);
    try {
      const compressed = await compressImageFile(file, 800, 0.82);
      const nextForm = { ...barangForm, FOTO_BARANG: compressed };
      setBarangForm(nextForm);
      if (editingBarangId) {
        if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
        await persistBarangEdit(nextForm, editingBarangId, 'Foto barang otomatis tersimpan');
      }
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memproses foto barang.' });
    } finally {
      setCompressingPhoto(false);
    }
  };

  const handleSaveBarang = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const qty = Number(barangForm.JUMLAH_UNIT);
    if (!barangForm.NAMA_BARANG.trim() || !barangForm.LOKASI_PENYIMPANAN.trim()) {
      setFeedback({ type: 'error', text: 'Nama barang dan lokasi penyimpanan wajib diisi.' });
      return;
    }
    if (!Number.isInteger(qty) || qty < 0) {
      setFeedback({ type: 'error', text: 'Jumlah unit harus berupa angka bulat minimal 0.' });
      return;
    }

    if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
    setSavingBarang(true);
    setFeedback(null);
    try {
      const action = editingBarangId ? 'updateInventaris' : 'tambahInventaris';
      const payload = editingBarangId
        ? { ...barangForm, ID_BARANG: editingBarangId, JUMLAH_UNIT: qty }
        : { ...barangForm, JUMLAH_UNIT: qty };
      const res = await api.fetch(action, payload);
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menyimpan data barang.');
      }
      setFeedback({
        type: 'success',
        text: editingBarangId
          ? 'Data barang inventaris berhasil diperbarui.'
          : 'Barang inventaris baru berhasil ditambahkan.',
      });
      resetBarangForm();
      setActiveTab('daftar');
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan barang inventaris.' });
    } finally {
      setSavingBarang(false);
    }
  };

  const startEditBarang = (item: InventarisBarang) => {
    flushPendingEdits();
    const nextState = {
      NAMA_BARANG: item.NAMA_BARANG || '',
      KATEGORI: item.KATEGORI || 'Lainnya',
      JUMLAH_UNIT: String(item.JUMLAH_UNIT ?? 1),
      KONDISI: item.KONDISI || 'Baik',
      LOKASI_PENYIMPANAN: item.LOKASI_PENYIMPANAN || '',
      KETERANGAN: item.KETERANGAN || '',
      FOTO_BARANG: item.FOTO_BARANG || '',
    };
    setEditingBarangId(item.ID_BARANG);
    lastSavedBarangRef.current = JSON.stringify({ id: item.ID_BARANG, ...nextState });
    setBarangAutoSave({ status: 'idle', text: '' });
    setBarangForm(nextState);
    setActiveTab('tambah_barang');
  };

  const startQuickBorrow = (item: InventarisBarang) => {
    resetPinjamForm();
    setPinjamForm((prev) => ({
      ...prev,
      ID_BARANG: item.ID_BARANG,
      NAMA_BARANG: item.NAMA_BARANG,
    }));
    setActiveTab('peminjaman');
  };

  const handleSelectBarangForBorrow = (idBarang: string) => {
    const matched = barangList.find((b) => b.ID_BARANG === idBarang);
    setPinjamForm((prev) => ({
      ...prev,
      ID_BARANG: idBarang,
      NAMA_BARANG: matched ? matched.NAMA_BARANG : prev.NAMA_BARANG,
    }));
  };

  const handleSelectWargaName = (nama: string) => {
    const matched = wargaList.find(
      (w) => String(w.NAMA_LENGKAP || '').toLowerCase() === nama.trim().toLowerCase()
    );
    setPinjamForm((prev) => ({
      ...prev,
      NAMA_PEMINJAM: nama,
      NO_HP: matched?.HP_WHATSAPP ? matched.HP_WHATSAPP : prev.NO_HP,
    }));
  };

  const handleSavePeminjaman = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage) return;

    const qty = Number(pinjamForm.JUMLAH_UNIT);
    if (!pinjamForm.NAMA_BARANG.trim() || !pinjamForm.NAMA_PEMINJAM.trim()) {
      setFeedback({ type: 'error', text: 'Nama barang dan nama peminjam wajib diisi.' });
      return;
    }
    if (!Number.isInteger(qty) || qty <= 0) {
      setFeedback({ type: 'error', text: 'Jumlah unit dipinjam harus minimal 1.' });
      return;
    }
    const phoneErr = validateIndonesianPhone(pinjamForm.NO_HP, true);
    if (phoneErr) {
      setFeedback({ type: 'error', text: phoneErr });
      return;
    }
    if (pinjamForm.TANGGAL_KEMBALI && pinjamForm.TANGGAL_KEMBALI < pinjamForm.TANGGAL_PINJAM) {
      setFeedback({
        type: 'error',
        text: 'Tanggal kembali tidak boleh lebih awal dari tanggal pinjam.',
      });
      return;
    }

    setSavingPinjam(true);
    setFeedback(null);
    try {
      const action = editingPinjamId ? 'updatePeminjaman' : 'tambahPeminjaman';
      const payload = {
        ...pinjamForm,
        ...(editingPinjamId ? { ID_PEMINJAMAN: editingPinjamId } : {}),
        JUMLAH_UNIT: qty,
        NO_HP: formatIndonesianPhone(pinjamForm.NO_HP),
      };
      const res = await api.fetch(action, payload);
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal mencatat peminjaman.');
      }
      setFeedback({
        type: 'success',
        text: editingPinjamId
          ? 'Catatan peminjaman berhasil diperbarui.'
          : 'Peminjaman barang inventaris berhasil dicatat.',
      });
      resetPinjamForm();
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal menyimpan catatan peminjaman.' });
    } finally {
      setSavingPinjam(false);
    }
  };

  const handleMarkReturned = async (loan: InventarisPeminjaman) => {
    if (!canManage) return;
    try {
      const res = await api.fetch('updatePeminjaman', {
        ID_PEMINJAMAN: loan.ID_PEMINJAMAN,
        STATUS_PINJAM: 'Dikembalikan',
        TANGGAL_KEMBALI: loan.TANGGAL_KEMBALI || getLocalDateYMD(),
      });
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal memperbarui status pengembalian.');
      }
      setFeedback({
        type: 'success',
        text: `${loan.NAMA_BARANG} (${loan.JUMLAH_UNIT} unit) dari ${loan.NAMA_PEMINJAM} ditandai dikembalikan.`,
      });
      await loadData();
    } catch (err: any) {
      setFeedback({ type: 'error', text: err?.message || 'Gagal memproses pengembalian.' });
    }
  };

  const handleDeleteBarang = async () => {
    if (!deleteBarangTarget || !canManage) return;
    setDeleting(true);
    try {
      const res = await api.fetch('deleteInventaris', {
        id: deleteBarangTarget.ID_BARANG,
        ID_BARANG: deleteBarangTarget.ID_BARANG,
      });
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menghapus barang inventaris.');
      }
      setDeleteBarangTarget(null);
      setFeedback({
        type: 'success',
        text: `Barang "${deleteBarangTarget.NAMA_BARANG}" berhasil dihapus.`,
      });
      await loadData();
    } catch (err: any) {
      setDeleteBarangTarget(null);
      setFeedback({ type: 'error', text: err?.message || 'Gagal menghapus barang.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleDeletePinjam = async () => {
    if (!deletePinjamTarget || !canManage) return;
    setDeleting(true);
    try {
      const res = await api.fetch('deletePeminjaman', {
        id: deletePinjamTarget.ID_PEMINJAMAN,
        ID_PEMINJAMAN: deletePinjamTarget.ID_PEMINJAMAN,
      });
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal menghapus catatan peminjaman.');
      }
      setDeletePinjamTarget(null);
      setFeedback({
        type: 'success',
        text: `Catatan peminjaman "${deletePinjamTarget.NAMA_PEMINJAM}" berhasil dihapus.`,
      });
      await loadData();
    } catch (err: any) {
      setDeletePinjamTarget(null);
      setFeedback({ type: 'error', text: err?.message || 'Gagal menghapus catatan peminjaman.' });
    } finally {
      setDeleting(false);
    }
  };

  const handleExportExcel = () => {
    if (activeTab === 'peminjaman') {
      if (filteredPeminjaman.length === 0) return;
      const rows = filteredPeminjaman.map((p, idx) => ({
        No: idx + 1,
        'Nama Barang': p.NAMA_BARANG,
        'Jumlah Unit': p.JUMLAH_UNIT,
        'Tanggal Pinjam': p.TANGGAL_PINJAM,
        'Nama Peminjam': p.NAMA_PEMINJAM,
        ...(canManage ? { 'No. HP': p.NO_HP || '-' } : {}),
        'Tanggal Kembali': p.TANGGAL_KEMBALI || '-',
        Status: p.STATUS_PINJAM,
        ...(canManage ? { Keterangan: p.KETERANGAN || '-' } : {}),
      }));
      const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(rows));
      const wb = XLSX.utils.book_new();
      XLSX.utils.book_append_sheet(wb, ws, 'Peminjaman Inventaris');
      XLSX.writeFile(wb, `Peminjaman_Inventaris_RT_${getLocalDateYMD()}.xlsx`);
      return;
    }

    if (filteredBarang.length === 0) return;
    const rows = filteredBarang.map((b, idx) => {
      const borrowed = borrowedByItemId[b.ID_BARANG] || 0;
      return {
        No: idx + 1,
        'Nama Barang': b.NAMA_BARANG,
        Kategori: b.KATEGORI,
        'Total Unit': b.JUMLAH_UNIT,
        'Sedang Dipinjam': borrowed,
        'Tersedia': Math.max(0, Number(b.JUMLAH_UNIT || 0) - borrowed),
        Kondisi: b.KONDISI,
        'Lokasi Penyimpanan': b.LOKASI_PENYIMPANAN,
        Keterangan: b.KETERANGAN || '-',
      };
    });
    const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Daftar Inventaris');
    XLSX.writeFile(wb, `Inventaris_RT_${getLocalDateYMD()}.xlsx`);
  };

  const selectedLoanItemStock = useMemo(() => {
    if (!pinjamForm.ID_BARANG) return null;
    const item = barangList.find((b) => b.ID_BARANG === pinjamForm.ID_BARANG);
    if (!item) return null;
    const activeBorrowed = peminjamanList
      .filter(
        (p) =>
          p.ID_BARANG === item.ID_BARANG &&
          p.STATUS_PINJAM === 'Dipinjam' &&
          p.ID_PEMINJAMAN !== editingPinjamId
      )
      .reduce((sum, p) => sum + Number(p.JUMLAH_UNIT || 0), 0);
    return Math.max(0, Number(item.JUMLAH_UNIT || 0) - activeBorrowed);
  }, [pinjamForm.ID_BARANG, barangList, peminjamanList, editingPinjamId]);

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Inventaris Barang RT
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Daftar aset, peralatan milik RT, pencatatan peminjaman warga, dan penginputan barang baru.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExportExcel}
          disabled={
            activeTab === 'peminjaman'
              ? filteredPeminjaman.length === 0
              : filteredBarang.length === 0
          }
          className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer self-start sm:self-auto"
        >
          <Download size={14} />
          <span>Export Excel</span>
        </button>
      </div>

      {/* Ringkasan Inventaris */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {[
          { label: 'Jenis Barang', value: stats.totalJenis, tone: 'text-slate-900' },
          { label: 'Total Unit Aset', value: stats.totalUnit, tone: 'text-slate-900' },
          { label: 'Sedang Dipinjam', value: stats.totalDipinjam, tone: 'text-amber-700' },
          { label: 'Unit Tersedia', value: stats.tersedia, tone: 'text-emerald-700' },
        ].map((stat) => (
          <div key={stat.label} className="bg-white border border-slate-200 rounded-xl p-4">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
              {stat.label}
            </p>
            <p className={cn('text-2xl font-bold mt-1 tabular-nums', stat.tone)}>
              {stat.value}
            </p>
          </div>
        ))}
      </div>

      {/* Sub-Menu Tabs */}
      <div className="bg-white border border-slate-200 rounded-xl p-1.5 inline-flex flex-wrap gap-1">
        <button
          type="button"
          onClick={() => {
            if (activeTab !== 'daftar') flushPendingEdits();
            setActiveTab('daftar');
          }}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'daftar'
              ? 'bg-brand-primary text-white'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <Package size={15} />
          <span>Daftar Barang</span>
        </button>
        <button
          type="button"
          onClick={() => {
            if (activeTab !== 'peminjaman') flushPendingEdits();
            setActiveTab('peminjaman');
          }}
          className={cn(
            'px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer',
            activeTab === 'peminjaman'
              ? 'bg-brand-primary text-white'
              : 'text-slate-600 hover:bg-slate-100'
          )}
        >
          <ClipboardCheck size={15} />
          <span>Peminjaman</span>
        </button>
        {canManage && (
          <button
            type="button"
            onClick={() => {
              if (activeTab !== 'tambah_barang') {
                flushPendingEdits();
                resetBarangForm();
              }
              setActiveTab('tambah_barang');
            }}
            className={cn(
              'px-4 py-2 rounded-lg text-xs font-bold flex items-center gap-2 whitespace-nowrap shrink-0 transition-colors cursor-pointer',
              activeTab === 'tambah_barang'
                ? 'bg-brand-primary text-white'
                : 'text-slate-600 hover:bg-slate-100'
            )}
          >
            <PlusSquare size={15} />
            <span>{editingBarangId ? 'Ubah Barang' : 'Tambah Barang'}</span>
          </button>
        )}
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
          <span className="text-xs font-medium">Memuat data inventaris RT...</span>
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
      ) : (
        <>
          {/* SUB MENU 1: DAFTAR BARANG INVENTARIS */}
          {activeTab === 'daftar' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
                <div className="relative flex-1">
                  <Search
                    className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    size={16}
                  />
                  <input
                    type="text"
                    value={searchBarang}
                    onChange={(e) => setSearchBarang(e.target.value)}
                    placeholder="Cari nama barang, lokasi penyimpanan, atau keterangan..."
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
                  value={filterKondisi}
                  onChange={(e) => setFilterKondisi(e.target.value as 'Semua' | KondisiBarang)}
                  className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 focus:outline-none"
                >
                  <option value="Semua">Semua Kondisi</option>
                  {KONDISI_OPTIONS.map((k) => (
                    <option key={k} value={k}>
                      {k}
                    </option>
                  ))}
                </select>
              </div>

              {filteredBarang.length === 0 ? (
                <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
                  <Package className="mx-auto text-slate-300" size={36} />
                  <h3 className="text-sm font-bold text-slate-700">
                    Belum Ada Barang Inventaris
                  </h3>
                  <p className="text-xs text-slate-500 max-w-md mx-auto">
                    {searchBarang || filterKategori !== 'Semua' || filterKondisi !== 'Semua'
                      ? 'Tidak ada barang yang cocok dengan filter saat ini.'
                      : 'Gunakan sub-menu Tambah Barang untuk mencatat aset atau perlengkapan milik RT.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {filteredBarang.map((item) => {
                    const borrowed = borrowedByItemId[item.ID_BARANG] || 0;
                    const available = Math.max(0, Number(item.JUMLAH_UNIT || 0) - borrowed);

                    return (
                      <div
                        key={item.ID_BARANG}
                        className="bg-white border border-slate-200 rounded-xl overflow-hidden flex flex-col justify-between hover:border-slate-300 transition-colors"
                      >
                        <div>
                          <div
                            className={cn(
                              'h-44 w-full border-b border-slate-100 overflow-hidden relative',
                              item.FOTO_BARANG && 'cursor-zoom-in'
                            )}
                            onClick={() => {
                              if (item.FOTO_BARANG) {
                                setPreviewPhoto({ src: item.FOTO_BARANG, title: item.NAMA_BARANG });
                              }
                            }}
                          >
                            {item.FOTO_BARANG ? (
                              <img
                                src={item.FOTO_BARANG}
                                alt={item.NAMA_BARANG}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              <ItemPhotoFallback name={item.NAMA_BARANG} />
                            )}
                          </div>

                          <div className="p-4 space-y-2.5">
                            <div className="flex items-start justify-between gap-2">
                              <div className="min-w-0">
                                <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
                                  {item.KATEGORI}
                                </p>
                                <h3 className="text-sm font-bold text-slate-900 mt-0.5 leading-snug">
                                  {item.NAMA_BARANG}
                                </h3>
                              </div>
                              <span
                                className={cn(
                                  'px-2 py-0.5 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0',
                                  KONDISI_STYLE[item.KONDISI] || KONDISI_STYLE.Baik
                                )}
                              >
                                {item.KONDISI}
                              </span>
                            </div>

                            <div className="grid grid-cols-2 gap-2 text-xs bg-slate-50 border border-slate-100 rounded-lg p-2.5">
                              <div>
                                <span className="text-slate-500 block text-[11px]">Jumlah Unit</span>
                                <span className="font-bold text-slate-900 tabular-nums">
                                  {item.JUMLAH_UNIT} unit
                                </span>
                              </div>
                              <div>
                                <span className="text-slate-500 block text-[11px]">Tersedia</span>
                                <span
                                  className={cn(
                                    'font-bold tabular-nums',
                                    available > 0 ? 'text-emerald-700' : 'text-rose-700'
                                  )}
                                >
                                  {available} / {item.JUMLAH_UNIT} unit
                                </span>
                              </div>
                            </div>

                            <div className="flex items-center gap-1.5 text-xs text-slate-600">
                              <MapPin size={13} className="text-slate-400 shrink-0" />
                              <span className="truncate">{item.LOKASI_PENYIMPANAN}</span>
                            </div>

                            {item.KETERANGAN && (
                              <p className="text-xs text-slate-500 line-clamp-2 leading-relaxed">
                                {item.KETERANGAN}
                              </p>
                            )}
                          </div>
                        </div>

                        {canManage && (
                          <div className="px-4 py-3 border-t border-slate-100 flex items-center justify-between gap-2 bg-slate-50/50">
                            <button
                              type="button"
                              disabled={available <= 0}
                              onClick={() => startQuickBorrow(item)}
                              className="px-3 py-1.5 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 cursor-pointer"
                            >
                              <ArrowRightLeft size={13} />
                              <span>Pinjamkan</span>
                            </button>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => startEditBarang(item)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-100 cursor-pointer"
                                title="Ubah barang"
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeleteBarangTarget(item)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus barang"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          )}

          {/* SUB MENU 2: PEMINJAMAN INVENTARIS */}
          {activeTab === 'peminjaman' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              {canManage && (
                <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h3 className="text-sm font-bold text-slate-900">
                        {editingPinjamId ? 'Ubah Catatan Peminjaman' : 'Catat Peminjaman Barang'}
                      </h3>
                      <p className="text-[11px] text-slate-500">
                        Stok tersedia diverifikasi otomatis saat peminjaman disimpan.
                      </p>
                    </div>
                    {editingPinjamId && (
                      <button
                        type="button"
                        onClick={resetPinjamForm}
                        className="text-xs font-semibold text-slate-500 hover:text-slate-800 cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <form onSubmit={handleSavePeminjaman} className="space-y-3.5">
                    {barangList.length > 0 && (
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Pilih dari Daftar Barang RT
                        </label>
                        <select
                          value={pinjamForm.ID_BARANG}
                          onChange={(e) => handleSelectBarangForBorrow(e.target.value)}
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-slate-50 focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        >
                          <option value="">-- Pilih barang atau ketik manual di bawah --</option>
                          {barangList.map((b) => {
                            const borrowed = borrowedByItemId[b.ID_BARANG] || 0;
                            const avail = Math.max(0, Number(b.JUMLAH_UNIT || 0) - borrowed);
                            return (
                              <option key={b.ID_BARANG} value={b.ID_BARANG}>
                                {b.NAMA_BARANG} (Tersedia {avail} / {b.JUMLAH_UNIT} unit)
                              </option>
                            );
                          })}
                        </select>
                      </div>
                    )}

                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="sm:col-span-2">
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Nama Barang *
                        </label>
                        <input
                          type="text"
                          required
                          value={pinjamForm.NAMA_BARANG}
                          onChange={(e) =>
                            setPinjamForm({ ...pinjamForm, NAMA_BARANG: e.target.value })
                          }
                          placeholder="Contoh: Tenda Lipat 3x3m"
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                        {selectedLoanItemStock !== null && (
                          <p className="text-[11px] text-slate-500 mt-1 tabular-nums">
                            Stok tersedia saat ini: <strong>{selectedLoanItemStock} unit</strong>
                          </p>
                        )}
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Jumlah Unit *
                        </label>
                        <input
                          type="number"
                          min={1}
                          required
                          value={pinjamForm.JUMLAH_UNIT}
                          onChange={(e) =>
                            setPinjamForm({ ...pinjamForm, JUMLAH_UNIT: e.target.value })
                          }
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Nama Peminjam *
                      </label>
                      <input
                        type="text"
                        required
                        list="inventaris-warga-list"
                        value={pinjamForm.NAMA_PEMINJAM}
                        onChange={(e) => handleSelectWargaName(e.target.value)}
                        placeholder="Ketik atau pilih nama warga peminjam"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                      />
                      <datalist id="inventaris-warga-list">
                        {wargaList.map((w) => (
                          <option key={w.ID_WARGA} value={w.NAMA_LENGKAP} />
                        ))}
                      </datalist>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        No. HP Peminjam *
                      </label>
                      <input
                        type="tel"
                        required
                        value={pinjamForm.NO_HP}
                        onChange={(e) => setPinjamForm({ ...pinjamForm, NO_HP: e.target.value })}
                        placeholder="081234567890"
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs font-mono focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                      />
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tanggal Pinjam *
                        </label>
                        <input
                          type="date"
                          required
                          value={pinjamForm.TANGGAL_PINJAM}
                          onChange={(e) =>
                            setPinjamForm({ ...pinjamForm, TANGGAL_PINJAM: e.target.value })
                          }
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Tanggal Kembali
                        </label>
                        <input
                          type="date"
                          value={pinjamForm.TANGGAL_KEMBALI}
                          min={pinjamForm.TANGGAL_PINJAM || undefined}
                          onChange={(e) =>
                            setPinjamForm({ ...pinjamForm, TANGGAL_KEMBALI: e.target.value })
                          }
                          className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="block text-xs font-semibold text-slate-700 mb-1">
                        Keterangan
                      </label>
                      <textarea
                        rows={2}
                        value={pinjamForm.KETERANGAN}
                        onChange={(e) =>
                          setPinjamForm({ ...pinjamForm, KETERANGAN: e.target.value })
                        }
                        placeholder="Keperluan acara, kondisi barang saat diserahkan, dsb."
                        className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                      />
                    </div>

                    {pinjamAutoSave.status !== 'idle' && (
                      <div className="text-[11px] font-medium">
                        {pinjamAutoSave.status === 'saving' && (
                          <span className="inline-flex items-center gap-1.5 text-slate-600">
                            <Loader2 size={12} className="animate-spin text-brand-primary" />
                            <span>{pinjamAutoSave.text}</span>
                          </span>
                        )}
                        {pinjamAutoSave.status === 'saved' && (
                          <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                            <CheckCircle2 size={12} />
                            <span>{pinjamAutoSave.text}</span>
                          </span>
                        )}
                        {pinjamAutoSave.status === 'warning' && (
                          <span className="inline-flex items-center gap-1.5 text-amber-700">
                            <AlertCircle size={12} />
                            <span>{pinjamAutoSave.text}</span>
                          </span>
                        )}
                        {pinjamAutoSave.status === 'error' && (
                          <span className="inline-flex items-center gap-1.5 text-rose-600">
                            <AlertCircle size={12} />
                            <span>{pinjamAutoSave.text}</span>
                          </span>
                        )}
                      </div>
                    )}

                    <button
                      type="submit"
                      disabled={savingPinjam}
                      className="w-full py-2.5 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-bold flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      {savingPinjam && <Loader2 size={14} className="animate-spin" />}
                      <span>
                        {editingPinjamId ? 'Perbarui Peminjaman' : 'Simpan Catatan Peminjaman'}
                      </span>
                    </button>
                  </form>
                </div>
              )}

              <div className={cn('space-y-4', canManage ? 'lg:col-span-7' : 'lg:col-span-12')}>
                <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col sm:flex-row gap-3">
                  <div className="relative flex-1">
                    <Search
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                      size={16}
                    />
                    <input
                      type="text"
                      value={searchPinjam}
                      onChange={(e) => setSearchPinjam(e.target.value)}
                      placeholder={
                        canManage
                          ? 'Cari peminjam, nama barang, atau nomor HP...'
                          : 'Cari nama barang atau tanggal peminjaman...'
                      }
                      className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    />
                  </div>
                  <select
                    value={filterPinjamStatus}
                    onChange={(e) =>
                      setFilterPinjamStatus(
                        e.target.value as 'Semua' | 'Dipinjam' | 'Dikembalikan'
                      )
                    }
                    className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
                  >
                    <option value="Semua">Semua Status</option>
                    <option value="Dipinjam">Sedang Dipinjam</option>
                    <option value="Dikembalikan">Sudah Dikembalikan</option>
                  </select>
                </div>

                {filteredPeminjaman.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-2">
                    <ClipboardCheck className="mx-auto text-slate-300" size={34} />
                    <p className="text-sm font-bold text-slate-700">
                      Belum Ada Catatan Peminjaman
                    </p>
                    <p className="text-xs text-slate-500">
                      Riwayat peminjaman dan pengembalian inventaris warga akan tampil di sini.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-3">
                    {filteredPeminjaman.map((loan) => (
                      <div
                        key={loan.ID_PEMINJAMAN}
                        className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <h4 className="text-sm font-bold text-slate-900">
                              {loan.NAMA_BARANG}{' '}
                              <span className="text-xs font-semibold text-slate-500 tabular-nums">
                                ({loan.JUMLAH_UNIT} unit)
                              </span>
                            </h4>
                            {canManage ? (
                              <p className="text-xs text-slate-600 mt-0.5">
                                Peminjam: <strong className="text-slate-900">{loan.NAMA_PEMINJAM}</strong>
                              </p>
                            ) : (
                              <p className="text-xs text-slate-600 mt-0.5">
                                Peminjam:{' '}
                                <strong className="text-slate-900">
                                  {loan.STATUS_PINJAM === 'Dipinjam' ? 'Sedang Dipinjam Warga' : 'Sudah Dikembalikan'}
                                </strong>
                              </p>
                            )}
                          </div>
                          <span
                            className={cn(
                              'px-2.5 py-1 rounded border text-[11px] font-semibold whitespace-nowrap shrink-0',
                              loan.STATUS_PINJAM === 'Dikembalikan'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            )}
                          >
                            {loan.STATUS_PINJAM}
                          </span>
                        </div>

                        <div
                          className={cn(
                            'grid grid-cols-1 gap-2 text-xs text-slate-600',
                            canManage || loan.NO_HP ? 'sm:grid-cols-3' : 'sm:grid-cols-2'
                          )}
                        >
                          {(canManage || loan.NO_HP) && (
                            <div className="flex items-center gap-1.5">
                              <Phone size={13} className="text-slate-400 shrink-0" />
                              <span className="font-mono tabular-nums">
                                {loan.NO_HP ? formatPhoneDisplay(loan.NO_HP) : '-'}
                              </span>
                            </div>
                          )}
                          <div className="flex items-center gap-1.5">
                            <Calendar size={13} className="text-slate-400 shrink-0" />
                            <span className="tabular-nums">
                              Pinjam: {formatDate(loan.TANGGAL_PINJAM)}
                            </span>
                          </div>
                          <div className="flex items-center gap-1.5">
                            <Calendar size={13} className="text-slate-400 shrink-0" />
                            <span className="tabular-nums">
                              Kembali:{' '}
                              {loan.TANGGAL_KEMBALI ? formatDate(loan.TANGGAL_KEMBALI) : '-'}
                            </span>
                          </div>
                        </div>

                        {loan.KETERANGAN && (
                          <p className="text-xs text-slate-500 border-t border-slate-100 pt-2">
                            {loan.KETERANGAN}
                          </p>
                        )}

                        {canManage && (
                          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                            <div className="flex flex-wrap items-center gap-1.5">
                              {loan.STATUS_PINJAM === 'Dipinjam' && (
                                <button
                                  type="button"
                                  onClick={() => handleMarkReturned(loan)}
                                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
                                >
                                  <RotateCcw size={13} />
                                  <span>Tandai Dikembalikan</span>
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => {
                                  const msg = `Halo Bapak/Ibu *${loan.NAMA_PEMINJAM}*, kami mengingatkan peminjaman inventaris RT berupa *${loan.NAMA_BARANG}* (${loan.JUMLAH_UNIT} unit) tanggal ${formatDate(loan.TANGGAL_PINJAM)}. Terima kasih.`;
                                  openWhatsAppWeb(loan.NO_HP, msg);
                                }}
                                className="px-2.5 py-1.5 rounded-lg border border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-medium flex items-center gap-1 cursor-pointer"
                              >
                                <MessageCircle size={13} />
                                <span>Hubungi WA</span>
                              </button>
                            </div>

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => {
                                  flushPendingEdits();
                                  const nextLoan = {
                                    ID_BARANG: loan.ID_BARANG || '',
                                    NAMA_BARANG: loan.NAMA_BARANG || '',
                                    JUMLAH_UNIT: String(loan.JUMLAH_UNIT || 1),
                                    TANGGAL_PINJAM: loan.TANGGAL_PINJAM || getLocalDateYMD(),
                                    NAMA_PEMINJAM: loan.NAMA_PEMINJAM || '',
                                    NO_HP: loan.NO_HP || '',
                                    TANGGAL_KEMBALI: loan.TANGGAL_KEMBALI || '',
                                    KETERANGAN: loan.KETERANGAN || '',
                                  };
                                  setEditingPinjamId(loan.ID_PEMINJAMAN);
                                  lastSavedPinjamRef.current = JSON.stringify({ id: loan.ID_PEMINJAMAN, ...nextLoan });
                                  setPinjamAutoSave({ status: 'idle', text: '' });
                                  setPinjamForm(nextLoan);
                                }}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-brand-primary hover:bg-slate-100 cursor-pointer"
                                title="Ubah catatan"
                              >
                                <Edit2 size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => setDeletePinjamTarget(loan)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-rose-600 hover:bg-rose-50 cursor-pointer"
                                title="Hapus catatan"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* SUB MENU 3: TAMBAH / EDIT BARANG INVENTARIS */}
          {activeTab === 'tambah_barang' && canManage && (
            <div className="bg-white border border-slate-200 rounded-xl p-6 max-w-3xl">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4 mb-5">
                <div>
                  <h3 className="text-base font-bold text-slate-900">
                    {editingBarangId ? 'Ubah Data Barang Inventaris' : 'Tambah Barang Inventaris Baru'}
                  </h3>
                  <p className="text-xs text-slate-500">
                    Catat aset inventaris RT lengkap dengan kondisi, lokasi penyimpanan, dan foto barang.
                  </p>
                </div>
                {editingBarangId && (
                  <button
                    type="button"
                    onClick={() => {
                      resetBarangForm();
                      setActiveTab('daftar');
                    }}
                    className="px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-semibold text-slate-600 hover:bg-slate-50 cursor-pointer"
                  >
                    Batal Ubah
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveBarang} className="space-y-4">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Nama Barang *
                    </label>
                    <input
                      type="text"
                      required
                      value={barangForm.NAMA_BARANG}
                      onChange={(e) =>
                        setBarangForm({ ...barangForm, NAMA_BARANG: e.target.value })
                      }
                      placeholder="Contoh: Kursi Plastik Napolly / Sound System"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kategori *
                    </label>
                    <select
                      value={barangForm.KATEGORI}
                      onChange={(e) => setBarangForm({ ...barangForm, KATEGORI: e.target.value })}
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

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Jumlah Unit *
                    </label>
                    <input
                      type="number"
                      min={0}
                      required
                      value={barangForm.JUMLAH_UNIT}
                      onChange={(e) =>
                        setBarangForm({ ...barangForm, JUMLAH_UNIT: e.target.value })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs tabular-nums focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Kondisi Barang *
                    </label>
                    <select
                      value={barangForm.KONDISI}
                      onChange={(e) =>
                        setBarangForm({
                          ...barangForm,
                          KONDISI: e.target.value as KondisiBarang,
                        })
                      }
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs bg-white focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    >
                      {KONDISI_OPTIONS.map((k) => (
                        <option key={k} value={k}>
                          {k}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Lokasi Penyimpanan *
                    </label>
                    <input
                      type="text"
                      required
                      value={barangForm.LOKASI_PENYIMPANAN}
                      onChange={(e) =>
                        setBarangForm({ ...barangForm, LOKASI_PENYIMPANAN: e.target.value })
                      }
                      placeholder="Contoh: Gudang Balai RT"
                      className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Keterangan
                  </label>
                  <textarea
                    rows={3}
                    value={barangForm.KETERANGAN}
                    onChange={(e) =>
                      setBarangForm({ ...barangForm, KETERANGAN: e.target.value })
                    }
                    placeholder="Merk, tahun pengadaan, nomor seri, atau catatan kondisi barang..."
                    className="w-full px-3 py-2 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                    Foto Barang (Opsional)
                  </label>
                  <div className="flex flex-col sm:flex-row items-start gap-4">
                    <div className="w-40 h-28 rounded-xl border border-slate-200 overflow-hidden shrink-0">
                      {barangForm.FOTO_BARANG ? (
                        <img
                          src={barangForm.FOTO_BARANG}
                          alt="Preview barang"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <ItemPhotoFallback name={barangForm.NAMA_BARANG || 'Foto Barang'} />
                      )}
                    </div>
                    <div className="space-y-2">
                      <label className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-xs font-semibold text-slate-700 cursor-pointer">
                        {compressingPhoto ? (
                          <Loader2 size={14} className="animate-spin" />
                        ) : (
                          <Upload size={14} />
                        )}
                        <span>{barangForm.FOTO_BARANG ? 'Ganti Foto Barang' : 'Unggah Foto Barang'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp"
                          onChange={handlePhotoUpload}
                          className="hidden"
                        />
                      </label>
                      {barangForm.FOTO_BARANG && (
                        <button
                          type="button"
                          onClick={async () => {
                            const nextForm = { ...barangForm, FOTO_BARANG: '' };
                            setBarangForm(nextForm);
                            if (editingBarangId) {
                              if (barangTimerRef.current) clearTimeout(barangTimerRef.current);
                              await persistBarangEdit(nextForm, editingBarangId, 'Foto barang dihapus otomatis');
                            }
                          }}
                          className="block text-xs font-semibold text-rose-600 hover:underline cursor-pointer"
                        >
                          Hapus Foto
                        </button>
                      )}
                      <p className="text-[11px] text-slate-500">
                        Gambar otomatis dikompresi agar ringan disimpan (JPG, PNG, WebP).
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-100">
                  <div className="text-[11px] font-medium">
                    {barangAutoSave.status === 'saving' && (
                      <span className="inline-flex items-center gap-1.5 text-slate-600">
                        <Loader2 size={12} className="animate-spin text-brand-primary" />
                        <span>{barangAutoSave.text}</span>
                      </span>
                    )}
                    {barangAutoSave.status === 'saved' && (
                      <span className="inline-flex items-center gap-1.5 text-emerald-700 font-semibold">
                        <CheckCircle2 size={12} />
                        <span>{barangAutoSave.text}</span>
                      </span>
                    )}
                    {barangAutoSave.status === 'warning' && (
                      <span className="inline-flex items-center gap-1.5 text-amber-700">
                        <AlertCircle size={12} />
                        <span>{barangAutoSave.text}</span>
                      </span>
                    )}
                    {barangAutoSave.status === 'error' && (
                      <span className="inline-flex items-center gap-1.5 text-rose-600">
                        <AlertCircle size={12} />
                        <span>{barangAutoSave.text}</span>
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        flushPendingEdits();
                        resetBarangForm();
                        setActiveTab('daftar');
                      }}
                      className="px-4 py-2 rounded-lg border border-slate-200 text-slate-600 text-xs font-semibold hover:bg-slate-50 cursor-pointer"
                    >
                      {editingBarangId ? 'Selesai / Kembali' : 'Kembali'}
                    </button>
                    <button
                      type="submit"
                      disabled={savingBarang || compressingPhoto}
                      className="px-5 py-2 rounded-lg bg-brand-primary hover:bg-brand-hover text-white text-xs font-bold flex items-center gap-2 disabled:opacity-60 cursor-pointer"
                    >
                      {savingBarang && <Loader2 size={14} className="animate-spin" />}
                      <span>{editingBarangId ? 'Simpan Perubahan' : 'Simpan Barang'}</span>
                    </button>
                  </div>
                </div>
              </form>
            </div>
          )}
        </>
      )}

      {/* Modal Preview Foto */}
      {previewPhoto && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/80 flex items-center justify-center p-4"
          onClick={() => setPreviewPhoto(null)}
        >
          <div
            className="bg-white rounded-2xl overflow-hidden max-w-2xl w-full shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3 border-b border-slate-200 flex items-center justify-between">
              <span className="text-sm font-bold text-slate-900">{previewPhoto.title}</span>
              <button
                type="button"
                onClick={() => setPreviewPhoto(null)}
                className="p-1 rounded-lg hover:bg-slate-100 text-slate-500 cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="bg-slate-100 flex items-center justify-center max-h-[75vh] overflow-auto">
              <img src={previewPhoto.src} alt={previewPhoto.title} className="max-h-[75vh] w-auto object-contain" />
            </div>
          </div>
        </div>
      )}

      {/* Modal Konfirmasi Hapus Barang */}
      {deleteBarangTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Hapus Barang Inventaris?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Barang <strong className="text-slate-900">{deleteBarangTarget.NAMA_BARANG}</strong>{' '}
              akan dihapus dari daftar inventaris RT. Barang yang sedang dipinjam tidak dapat dihapus.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeleteBarangTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeleteBarang}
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

      {/* Modal Konfirmasi Hapus Peminjaman */}
      {deletePinjamTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Hapus Catatan Peminjaman?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Catatan peminjaman <strong>{deletePinjamTarget.NAMA_BARANG}</strong> oleh{' '}
              <strong>{deletePinjamTarget.NAMA_PEMINJAM}</strong> akan dihapus permanen.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setDeletePinjamTarget(null)}
                disabled={deleting}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleDeletePinjam}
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
