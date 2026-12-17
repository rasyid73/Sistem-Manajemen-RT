import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  Search, 
  Plus, 
  Filter, 
  FileDown, 
  MoreVertical, 
  Edit, 
  Trash2, 
  ChevronLeft, 
  ChevronRight,
  UserPlus,
  X,
  User as UserIcon,
  Home,
  Briefcase,
  Users as UsersIcon,
  Heart,
  BookOpen,
  MapPin,
  Calendar,
  Smartphone,
  Info,
  ShieldCheck,
  FileUp,
  Loader2,
  Copy,
  Check,
  LayoutGrid,
  List,
  AlertTriangle,
  FileSpreadsheet,
  FileText,
  CheckCircle2,
  AlertCircle,
  GraduationCap,
  ChevronDown,
  Sparkles
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { api } from '../services/api';
import { Warga, User, Setting } from '../types';
import { cn } from '../lib/utils';
import * as XLSX from 'xlsx';
import { normalizeDate, parseWargaRows, getLastCsvImportStats } from '../utils/csvHelper';
import { formatIndonesianPhone, isValidIndonesianPhone, validateIndonesianPhone } from '../utils/phoneHelper';
import { exportWargaToExcel, exportWargaToPdf } from '../utils/exportHelper';
import KKExtractModal from '../components/KKExtractModal';
import { 
  AGAMA_OPTIONS, 
  PENDIDIKAN_OPTIONS, 
  PEKERJAAN_OPTIONS, 
  STATUS_PERKAWINAN_OPTIONS, 
  STATUS_HUBUNGAN_OPTIONS, 
  STATUS_RUMAH_OPTIONS, 
  STATUS_WARGA_OPTIONS,
  KETERANGAN_OPTIONS,
  KETERANGAN_TINGGAL_OPTIONS,
  GOLONGAN_DARAH_OPTIONS
} from '../constants/warga';

const INITIAL_WARGA: Partial<Warga> = {
  // Data KK
  NOMOR_KK: '',
  NIK: '',
  NAMA_LENGKAP: '',
  TEMPAT_LAHIR: '',
  TANGGAL_LAHIR: '',
  JENIS_KELAMIN: 'Laki-laki',
  AGAMA: 'Islam',
  PENDIDIKAN: 'Tamat SD/Sederajat',
  PEKERJAAN: 'Karyawan Swasta',
  GOLONGAN_DARAH: 'TIDAK TAHU',
  STATUS_PERKAWINAN: 'Belum Kawin',
  HUBUNGAN_KELUARGA: 'Kepala Keluarga',
  KEWARGANEGARAAN: 'WNI',
  NOMOR_PASPOR: '',
  NOMOR_KITAS_KITAP: '',
  NAMA_AYAH: '',
  NAMA_IBU: '',
  ALAMAT: '',
  RT: '',
  RW: '',
  DESA_KELURAHAN: '',
  KECAMATAN: '',
  KABUPATEN_KOTA: '',
  PROVINSI: '',
  // Data Tambahan
  HP_WHATSAPP: '',
  STATUS_RUMAH: 'Milik Sendiri',
  KETERANGAN_TINGGAL: 'Mukim',
  BPJS: '',
  BANTUAN_SOSIAL: '',
  KENDARAAN: '',
  STATUS_WARGA: 'Asli',
  KETERANGAN: 'Umum',
};

const isTestWargaClient = (w: any): boolean => {
  if (!w) return false;
  const name = String(w.NAMA_LENGKAP || '').toLowerCase().trim();
  const id = String(w.ID_WARGA || '').toLowerCase().trim();
  const nik = String(w.NIK || '').trim();

  // Known test IDs or NIKs
  if (['test-imp-01', 'warga-3201010101010001', 'warga-3201010101010010', 'imp-3gpwgd3k'].includes(id)) return true;
  if (['3173010101900001', '3201010101010001', '3201010101010010', '3201010101010099'].includes(nik)) return true;

  // Filter requested test records
  if (name.includes('tanpa-kk')) return true;
  if (name.includes('tes warga baru') || name.includes('test warga baru')) return true;
  if (name.includes('budi test') || name.includes('test budi')) return true;
  if (name.includes('tes import auto') || name.includes('test import auto')) return true;

  return false;
};

export default function WargaPage({ user }: { user: User }) {
  const canEdit = ['admin', 'ketua', 'sekretaris'].includes((user?.ROLE || '').toLowerCase());
  const [data, setData] = useState<Warga[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [selectedKK, setSelectedKK] = useState('');
  const [selectedAgama, setSelectedAgama] = useState('');
  const [selectedPendidikan, setSelectedPendidikan] = useState('');
  const [selectedPekerjaan, setSelectedPekerjaan] = useState('');
  const [openFilterDropdown, setOpenFilterDropdown] = useState<'agama' | 'pendidikan' | 'pekerjaan' | null>(null);
  const [pekerjaanSearchTerm, setPekerjaanSearchTerm] = useState('');

  const agamaDropdownRef = useRef<HTMLDivElement>(null);
  const pendidikanDropdownRef = useRef<HTMLDivElement>(null);
  const pekerjaanDropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (
        openFilterDropdown === 'agama' && 
        agamaDropdownRef.current && 
        !agamaDropdownRef.current.contains(target)
      ) {
        setOpenFilterDropdown(null);
      }
      if (
        openFilterDropdown === 'pendidikan' && 
        pendidikanDropdownRef.current && 
        !pendidikanDropdownRef.current.contains(target)
      ) {
        setOpenFilterDropdown(null);
      }
      if (
        openFilterDropdown === 'pekerjaan' && 
        pekerjaanDropdownRef.current && 
        !pekerjaanDropdownRef.current.contains(target)
      ) {
        setOpenFilterDropdown(null);
      }
    };
    if (openFilterDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [openFilterDropdown]);

  const [viewMode, setViewMode] = useState<'tabel' | 'keluarga'>('tabel');
  const [statusMeninggalFilter, setStatusMeninggalFilter] = useState<'semua' | 'meninggal' | 'pindah'>('semua');
  const [copiedKK, setCopiedKK] = useState<string | null>(null);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [isKKExtractModalOpen, setIsKKExtractModalOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const existingNiks = useMemo(
    () => new Set(data.map((w) => String(w.NIK || '').trim()).filter(Boolean)),
    [data]
  );
  const [wargaToDelete, setWargaToDelete] = useState<Warga | null>(null);
  const [isDeleteModalOpen, setIsDeleteModalOpen] = useState(false);
  const [deletingWarga, setDeletingWarga] = useState(false);
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };
  const [selectedWarga, setSelectedWarga] = useState<Warga | null>(null);
  const [formData, setFormData] = useState<Partial<Warga>>(INITIAL_WARGA);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<Setting | null>(null);
  const [autoSaveStatus, setAutoSaveStatus] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [autoSaveHint, setAutoSaveHint] = useState('');
  const lastSavedWargaRef = useRef<string>('');
  const formDataRef = useRef<Partial<Warga>>(INITIAL_WARGA);
  const selectedWargaRef = useRef<Warga | null>(null);
  const isModalOpenRef = useRef<boolean>(false);
  const autoSaveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Import Modal & Status states
  const [loadError, setLoadError] = useState<string | null>(null);
  const [importSkippedCount, setImportSkippedCount] = useState(0);
  const [importSkipReasons, setImportSkipReasons] = useState<string[]>([]);
  const [isImportModalOpen, setIsImportModalOpen] = useState(false);
  const [importPreview, setImportPreview] = useState<{
    fileName: string;
    items: any[];
    totalKK: number;
  } | null>(null);
  const [isImporting, setIsImporting] = useState(false);
  const [importProgress, setImportProgress] = useState<string>('');
  const [importSuccessResult, setImportSuccessResult] = useState<{
    count: number;
    message: string;
  } | null>(null);
  const [importErrorMessage, setImportErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    loadWarga();
    api.fetch('getSettings').then(res => {
      if (res && res.length > 0) setSettings(res[0]);
    }).catch(() => {});
  }, []);

  async function loadWarga(silent = false) {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const result = await api.fetch('getWarga');
      const seenNiks = new Set<string>();
      const seenIds = new Set<string>();
      const cleanList: Warga[] = [];

      for (let i = 0; i < (Array.isArray(result) ? result : []).length; i++) {
        const w = result[i];
        if (!w) continue;
        if (isTestWargaClient(w)) continue;
        const nik = String(w.NIK ?? '').trim();
        let id = String(w.ID_WARGA ?? '').trim();

        if (nik && seenNiks.has(nik)) continue;
        if (!id) {
          id = nik ? `WARGA-${nik}` : `W-${i}`;
        }
        if (seenIds.has(id)) {
          id = nik ? `WARGA-${nik}` : `${id}-${i}`;
        }

        if (nik) seenNiks.add(nik);
        seenIds.add(id);

        let statusWarga = w.STATUS_WARGA || 'Asli';
        if (statusWarga === 'Aktif') statusWarga = 'Asli';

        let ket = w.KETERANGAN || 'Umum';
        let ketTinggal = w.KETERANGAN_TINGGAL || 'Mukim';
        if ((ket === 'Mukim' || ket === 'Tidak Mukim') && !w.KETERANGAN_TINGGAL) {
          ketTinggal = ket;
          ket = 'Umum';
        }

        cleanList.push({
          ...w,
          ID_WARGA: id,
          NOMOR_KK: String(w.NOMOR_KK ?? '').trim(),
          NIK: nik,
          NAMA_LENGKAP: String(w.NAMA_LENGKAP ?? '').trim(),
          ALAMAT: String(w.ALAMAT ?? '').trim(),
          RT: String(w.RT ?? '').trim(),
          RW: String(w.RW ?? '').trim(),
          HP_WHATSAPP: formatIndonesianPhone(w.HP_WHATSAPP),
          TANGGAL_LAHIR: normalizeDate(w.TANGGAL_LAHIR),
          STATUS_WARGA: statusWarga,
          KETERANGAN_TINGGAL: ketTinggal,
          KETERANGAN: ket,
        });
      }

      setData(cleanList);
    } catch (err: any) {
      console.error(err);
      const errMsg = err?.message || 'Periksa koneksi server';
      setLoadError(errMsg);
      showToast('error', 'Gagal memuat data warga: ' + errMsg);
    } finally {
      if (!silent) setLoading(false);
    }
  }

  const buildCleanWargaPayload = (fd: Partial<Warga>) => ({
    ...fd,
    HP_WHATSAPP: formatIndonesianPhone(fd.HP_WHATSAPP),
    STATUS_WARGA: fd.STATUS_WARGA || 'Asli',
    KETERANGAN: fd.KETERANGAN || 'Umum',
    KETERANGAN_TINGGAL: fd.KETERANGAN_TINGGAL || 'Mukim',
  });

  const isWargaAutoSaveValid = (payloadData: Partial<Warga>) => {
    const namaValid = Boolean(payloadData.NAMA_LENGKAP && String(payloadData.NAMA_LENGKAP).trim().length >= 3);
    const nikValid = Boolean(payloadData.NIK && /^\d{16}$/.test(String(payloadData.NIK).trim()));
    const kkValid = Boolean(payloadData.NOMOR_KK && /^\d{16}$/.test(String(payloadData.NOMOR_KK).trim()));
    const hpValid = !payloadData.HP_WHATSAPP || !validateIndonesianPhone(payloadData.HP_WHATSAPP, false);
    return namaValid && nikValid && kkValid && hpValid;
  };

  const flushPendingWargaSave = () => {
    if (autoSaveTimerRef.current) {
      clearTimeout(autoSaveTimerRef.current);
      autoSaveTimerRef.current = null;
    }
    const currentTarget = selectedWargaRef.current;
    if (!canEdit || !isModalOpenRef.current || !currentTarget?.ID_WARGA) return;
    const payloadData = buildCleanWargaPayload(formDataRef.current);
    const serialized = JSON.stringify(payloadData);
    if (!lastSavedWargaRef.current || serialized === lastSavedWargaRef.current) return;
    if (!isWargaAutoSaveValid(payloadData)) return;

    lastSavedWargaRef.current = serialized;
    void api.fetch('updateWarga', {
      id: currentTarget.ID_WARGA,
      data: payloadData
    }).catch(() => {});
  };

  const closeWargaModal = () => {
    flushPendingWargaSave();
    setIsModalOpen(false);
  };

  useEffect(() => {
    formDataRef.current = formData;
  }, [formData]);

  useEffect(() => {
    selectedWargaRef.current = selectedWarga;
  }, [selectedWarga]);

  useEffect(() => {
    isModalOpenRef.current = isModalOpen;
  }, [isModalOpen]);

  useEffect(() => {
    return () => {
      flushPendingWargaSave();
    };
  }, []);

  useEffect(() => {
    if (!isModalOpen) {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
      setAutoSaveStatus('idle');
      setAutoSaveHint('');
      lastSavedWargaRef.current = '';
      return;
    }
    if (selectedWarga?.ID_WARGA) {
      lastSavedWargaRef.current = JSON.stringify(buildCleanWargaPayload(formData));
      setAutoSaveStatus('idle');
      setAutoSaveHint('Perubahan valid tersimpan otomatis');
    } else {
      setAutoSaveStatus('idle');
      setAutoSaveHint('');
    }
  }, [isModalOpen, selectedWarga?.ID_WARGA]);

  useEffect(() => {
    if (!canEdit || !isModalOpen || !selectedWarga?.ID_WARGA) return;
    const payloadData = buildCleanWargaPayload(formData);
    const serialized = JSON.stringify(payloadData);
    if (!lastSavedWargaRef.current || serialized === lastSavedWargaRef.current) return;

    if (!isWargaAutoSaveValid(payloadData)) {
      setAutoSaveStatus('idle');
      setAutoSaveHint('Lengkapi Nama, NIK 16 digit & KK 16 digit agar tersimpan otomatis');
      return;
    }

    setAutoSaveStatus('saving');
    setAutoSaveHint('Menyimpan perubahan otomatis...');

    if (autoSaveTimerRef.current) clearTimeout(autoSaveTimerRef.current);
    autoSaveTimerRef.current = setTimeout(async () => {
      autoSaveTimerRef.current = null;
      try {
        const res: any = await api.fetch('updateWarga', {
          id: selectedWarga.ID_WARGA,
          data: payloadData
        });
        if (res && res.success === false) {
          throw new Error(res.message || 'Gagal menyimpan otomatis');
        }
        lastSavedWargaRef.current = serialized;
        setAutoSaveStatus('saved');
        setAutoSaveHint('Perubahan data warga otomatis tersimpan');
        loadWarga(true);
      } catch (err: any) {
        setAutoSaveStatus('error');
        setAutoSaveHint(err?.message || 'Gagal menyimpan otomatis');
      }
    }, 750);

    return () => {
      if (autoSaveTimerRef.current) {
        clearTimeout(autoSaveTimerRef.current);
        autoSaveTimerRef.current = null;
      }
    };
  }, [canEdit, isModalOpen, selectedWarga?.ID_WARGA, formData]);

  useEffect(() => {
    if (!isModalOpen || selectedWarga?.ID_WARGA) return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('rt_draft_warga_new', JSON.stringify(formData));
      } catch {}
    }, 350);
    return () => clearTimeout(timer);
  }, [isModalOpen, selectedWarga?.ID_WARGA, formData]);

  const getAge = (birthDateString?: string) => {
    if (!birthDateString) return null;
    const birth = new Date(birthDateString);
    if (isNaN(birth.getTime())) return null;
    const today = new Date();
    let age = today.getFullYear() - birth.getFullYear();
    const m = today.getMonth() - birth.getMonth();
    if (m < 0 || (m === 0 && today.getDate() < birth.getDate())) {
      age--;
    }
    return age >= 0 ? `${age} thn` : null;
  };

  const getRelationshipRank = (rel?: string) => {
    const r = (rel || '').toLowerCase();
    if (r.includes('kepala')) return 1;
    if (r.includes('istri') || r.includes('suami')) return 2;
    if (r.includes('anak')) return 3;
    if (r.includes('orang tua') || r.includes('mertua')) return 4;
    return 5;
  };

  const handleCopyKK = (kk: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    navigator.clipboard.writeText(kk);
    setCopiedKK(kk);
    setTimeout(() => setCopiedKK(null), 2000);
  };

  const isDeceased = (w: Warga) => {
    const ket = (w.KETERANGAN || '').toLowerCase();
    const st = (w.STATUS_WARGA || '').toLowerCase();
    return ket.includes('meninggal') || st.includes('meninggal');
  };

  const isPindah = (w: Warga) => {
    const ket = (w.KETERANGAN || '').toLowerCase();
    const st = (w.STATUS_WARGA || '').toLowerCase();
    const kt = (w.KETERANGAN_TINGGAL || '').toLowerCase();
    return ket.includes('pindah') || st.includes('pindah') || kt.includes('pindah');
  };

  const countMeninggal = useMemo(() => {
    return (Array.isArray(data) ? data : []).filter(w => isDeceased(w)).length;
  }, [data]);

  const countPindah = useMemo(() => {
    return (Array.isArray(data) ? data : []).filter(w => isPindah(w)).length;
  }, [data]);

  // Group warga by Nomor KK for family-centric processing
  const kkGroups = useMemo(() => {
    const map = new Map<string, {
      nomorKK: string;
      kepalaKeluarga?: Warga;
      anggota: Warga[];
      alamat: string;
      rt: string;
      rw: string;
      desaKelurahan: string;
      kecamatan: string;
      kabupatenKota: string;
      totalLaki: number;
      totalPerempuan: number;
    }>();

    const allWarga = (Array.isArray(data) ? data : []).filter(w => {
      if (statusMeninggalFilter === 'meninggal') return isDeceased(w);
      if (statusMeninggalFilter === 'pindah') return isPindah(w);
      return true;
    });

    for (const w of allWarga) {
      const kk = String(w.NOMOR_KK ?? '').trim() || 'Tanpa-KK';
      if (!map.has(kk)) {
        map.set(kk, {
          nomorKK: kk,
          kepalaKeluarga: undefined,
          anggota: [],
          alamat: w.ALAMAT || '',
          rt: w.RT || '',
          rw: w.RW || '',
          desaKelurahan: w.DESA_KELURAHAN || '',
          kecamatan: w.KECAMATAN || '',
          kabupatenKota: w.KABUPATEN_KOTA || '',
          totalLaki: 0,
          totalPerempuan: 0,
        });
      }
      const group = map.get(kk)!;
      group.anggota.push(w);
      if ((w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('kepala')) {
        group.kepalaKeluarga = w;
        if (w.ALAMAT) group.alamat = w.ALAMAT;
        if (w.RT) group.rt = w.RT;
        if (w.RW) group.rw = w.RW;
      }
      if (w.JENIS_KELAMIN === 'Laki-laki') group.totalLaki++;
      else if (w.JENIS_KELAMIN === 'Perempuan') group.totalPerempuan++;
    }

    const result = Array.from(map.values());
    for (const g of result) {
      if (!g.kepalaKeluarga && g.anggota.length > 0) {
        g.kepalaKeluarga = g.anggota[0];
      }
      g.anggota.sort((a, b) => getRelationshipRank(a.HUBUNGAN_KELUARGA) - getRelationshipRank(b.HUBUNGAN_KELUARGA));
    }

    return result.sort((a, b) => String(a.nomorKK).localeCompare(String(b.nomorKK)));
  }, [data, statusMeninggalFilter]);

  const activeKKGroup = useMemo(() => {
    if (!selectedKK) return null;
    return kkGroups.find(g => g.nomorKK === selectedKK) || null;
  }, [kkGroups, selectedKK]);

  const agamaCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (data || []).forEach(w => {
      if (isTestWargaClient(w)) return;
      const val = (w.AGAMA || '').trim().toLowerCase();
      if (val) counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }, [data]);

  const pendidikanCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (data || []).forEach(w => {
      if (isTestWargaClient(w)) return;
      const val = (w.PENDIDIKAN || '').trim().toLowerCase();
      if (val) counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }, [data]);

  const pekerjaanCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    (data || []).forEach(w => {
      if (isTestWargaClient(w)) return;
      const val = (w.PEKERJAAN || '').trim().toLowerCase();
      if (val) counts[val] = (counts[val] || 0) + 1;
    });
    return counts;
  }, [data]);

  const sortedPekerjaanList = useMemo(() => {
    const map = new Map<string, number>();
    (PEKERJAAN_OPTIONS || []).forEach(p => map.set(p, 0));
    (data || []).forEach(w => {
      if (isTestWargaClient(w)) return;
      const raw = (w.PEKERJAAN || '').trim();
      if (!raw) return;
      const matchKey = Array.from(map.keys()).find(k => k.toLowerCase() === raw.toLowerCase());
      if (matchKey) {
        map.set(matchKey, (map.get(matchKey) || 0) + 1);
      } else {
        map.set(raw, 1);
      }
    });

    const entries = Array.from(map.entries());
    entries.sort((a, b) => {
      if (b[1] !== a[1]) return b[1] - a[1];
      return a[0].localeCompare(b[0]);
    });
    return entries;
  }, [data]);

  const filteredData = useMemo(() => {
    const rawQ = searchTerm.trim().toLowerCase();
    const digitsOnly = rawQ.replace(/\D/g, '');

    const list = (Array.isArray(data) ? data : []).filter(w => {
      if (isTestWargaClient(w)) return false;
      if (statusMeninggalFilter === 'meninggal' && !isDeceased(w)) return false;
      if (statusMeninggalFilter === 'pindah' && !isPindah(w)) return false;

      const matchesSearch = !rawQ || 
        (w.NAMA_LENGKAP || '').toLowerCase().includes(rawQ) ||
        String(w.NIK || '').toLowerCase().includes(rawQ) ||
        (digitsOnly && String(w.NIK || '').includes(digitsOnly)) ||
        String(w.NOMOR_KK || '').toLowerCase().includes(rawQ) ||
        (digitsOnly && String(w.NOMOR_KK || '').includes(digitsOnly)) ||
        (w.ALAMAT || '').toLowerCase().includes(rawQ) ||
        (w.HP_WHATSAPP || '').includes(rawQ) ||
        (digitsOnly && String(w.HP_WHATSAPP || '').replace(/\D/g, '').includes(digitsOnly)) ||
        (w.PEKERJAAN || '').toLowerCase().includes(rawQ) ||
        (w.HUBUNGAN_KELUARGA || '').toLowerCase().includes(rawQ) ||
        (w.AGAMA || '').toLowerCase().includes(rawQ) ||
        (w.TEMPAT_LAHIR || '').toLowerCase().includes(rawQ);

      const matchesKK = selectedKK === '' || String(w.NOMOR_KK || '') === selectedKK;
      const matchesAgama = !selectedAgama || (w.AGAMA || '').toLowerCase().trim() === selectedAgama.toLowerCase().trim();
      const matchesPendidikan = !selectedPendidikan || (w.PENDIDIKAN || '').toLowerCase().trim() === selectedPendidikan.toLowerCase().trim();
      const matchesPekerjaan = !selectedPekerjaan || (w.PEKERJAAN || '').toLowerCase().trim() === selectedPekerjaan.toLowerCase().trim();

      return matchesSearch && matchesKK && matchesAgama && matchesPendidikan && matchesPekerjaan;
    });

    if (selectedKK) {
      return list.sort((a, b) => getRelationshipRank(a.HUBUNGAN_KELUARGA) - getRelationshipRank(b.HUBUNGAN_KELUARGA));
    }
    return list;
  }, [data, searchTerm, selectedKK, statusMeninggalFilter, selectedAgama, selectedPendidikan, selectedPekerjaan]);

  const filteredKKGroups = useMemo(() => {
    const rawQ = searchTerm.trim().toLowerCase();
    const digitsOnly = rawQ.replace(/\D/g, '');

    return kkGroups.filter(g => {
      const matchesSearch = !rawQ ||
        String(g.nomorKK || '').includes(rawQ) ||
        (digitsOnly && String(g.nomorKK || '').includes(digitsOnly)) ||
        (g.kepalaKeluarga?.NAMA_LENGKAP || '').toLowerCase().includes(rawQ) ||
        g.alamat.toLowerCase().includes(rawQ) ||
        g.anggota.some(m => 
          (m.NAMA_LENGKAP || '').toLowerCase().includes(rawQ) || 
          String(m.NIK || '').toLowerCase().includes(rawQ) ||
          (digitsOnly && String(m.NIK || '').includes(digitsOnly)) ||
          (m.HP_WHATSAPP || '').includes(rawQ) ||
          (digitsOnly && String(m.HP_WHATSAPP || '').replace(/\D/g, '').includes(digitsOnly)) ||
          (m.PEKERJAAN || '').toLowerCase().includes(rawQ)
        );
      const matchesKK = selectedKK === '' || String(g.nomorKK || '') === selectedKK;
      const matchesAgama = !selectedAgama || g.anggota.some(m => (m.AGAMA || '').toLowerCase().trim() === selectedAgama.toLowerCase().trim());
      const matchesPendidikan = !selectedPendidikan || g.anggota.some(m => (m.PENDIDIKAN || '').toLowerCase().trim() === selectedPendidikan.toLowerCase().trim());
      const matchesPekerjaan = !selectedPekerjaan || g.anggota.some(m => (m.PEKERJAAN || '').toLowerCase().trim() === selectedPekerjaan.toLowerCase().trim());

      return matchesSearch && matchesKK && matchesAgama && matchesPendidikan && matchesPekerjaan;
    });
  }, [kkGroups, searchTerm, selectedKK, selectedAgama, selectedPendidikan, selectedPekerjaan]);

  const handleAddMemberToKK = (kkNumber: string, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const group = kkGroups.find(g => g.nomorKK === kkNumber);
    setSelectedWarga(null);
    setFormData({
      ...INITIAL_WARGA,
      NOMOR_KK: kkNumber,
      ALAMAT: group?.alamat || '',
      RT: group?.rt || '',
      RW: group?.rw || '',
      DESA_KELURAHAN: group?.desaKelurahan || '',
      KECAMATAN: group?.kecamatan || '',
      KABUPATEN_KOTA: group?.kabupatenKota || '',
      STATUS_RUMAH: group?.kepalaKeluarga?.STATUS_RUMAH || 'Milik Sendiri',
      STATUS_WARGA: group?.kepalaKeluarga?.STATUS_WARGA || 'Asli',
      KETERANGAN_TINGGAL: group?.kepalaKeluarga?.KETERANGAN_TINGGAL || 'Mukim',
      HUBUNGAN_KELUARGA: 'Anak',
      KETERANGAN: 'Umum',
    });
    setErrors({});
    setIsModalOpen(true);
  };

  const uniqueKK = useMemo(() => {
    return Array.from(new Set((Array.isArray(data) ? data : []).map(w => w.NOMOR_KK).filter(Boolean))).sort();
  }, [data]);

  const validateField = (name: string, value: any) => {
    let error = '';
    if (name === 'NIK') {
      if (!value) error = 'NIK wajib diisi';
      else if (!/^\d{16}$/.test(value)) error = 'NIK harus 16 digit angka';
    } else if (name === 'NOMOR_KK') {
      if (!value) error = 'Nomor KK wajib diisi';
      else if (!/^\d{16}$/.test(value)) error = 'Nomor KK harus 16 digit angka';
    } else if (name === 'NAMA_LENGKAP') {
      if (!value) error = 'Nama Lengkap wajib diisi';
      else if (value.length < 3) error = 'Nama terlalu pendek';
    } else if (name === 'HP_WHATSAPP') {
      if (value) {
        const err = validateIndonesianPhone(value, false);
        if (err) error = err;
      }
    }
    
    setErrors(prev => ({ ...prev, [name]: error }));
    return error;
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => {
    const { name, value } = e.target;
    setFormData(prev => ({ ...prev, [name]: value }));
    validateField(name, value);
  };

  const handleSave = async () => {
    if (!canEdit) {
      showToast('error', 'Hanya akun Admin, Ketua RT, dan Sekretaris yang berhak menambah atau mengubah data warga.');
      return;
    }
    const e1 = validateField('NAMA_LENGKAP', formData.NAMA_LENGKAP);
    const e2 = validateField('NIK', formData.NIK);
    const e3 = validateField('NOMOR_KK', formData.NOMOR_KK);
    const e4 = formData.HP_WHATSAPP ? validateIndonesianPhone(formData.HP_WHATSAPP, false) : '';

    if (e1 || e2 || e3) {
      showToast('error', 'Mohon perbaiki data wajib pada formulir (Nama Lengkap, NIK 16 digit, atau Nomor KK 16 digit).');
      return;
    }

    if (e4) {
      setErrors(prev => ({ ...prev, HP_WHATSAPP: e4 }));
      showToast('error', e4);
      return;
    }

    const cleanHP = formatIndonesianPhone(formData.HP_WHATSAPP);
    const payloadData = {
      ...formData,
      HP_WHATSAPP: cleanHP,
      STATUS_WARGA: formData.STATUS_WARGA || 'Asli',
      KETERANGAN: formData.KETERANGAN || 'Umum',
      KETERANGAN_TINGGAL: formData.KETERANGAN_TINGGAL || 'Mukim',
    };

    setSaving(true);
    try {
      const res: any = selectedWarga
        ? await api.fetch('updateWarga', { id: selectedWarga.ID_WARGA, data: payloadData })
        : await api.fetch('tambahWarga', {
            data: {
              ...payloadData,
              ID_WARGA: Date.now().toString(),
              CREATED_AT: new Date().toISOString(),
            }
          });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan data warga');
      }
      if (!selectedWarga) {
        try {
          localStorage.removeItem('rt_draft_warga_new');
        } catch {}
      }
      setIsModalOpen(false);
      showToast('success', selectedWarga ? 'Data warga berhasil diperbarui.' : 'Data warga baru berhasil ditambahkan.');
      loadWarga();
    } catch (err: any) {
      showToast('error', 'Gagal menyimpan data: ' + (err.message || 'Periksa koneksi server'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleSaveAndAdd = async () => {
    if (!canEdit) {
      showToast('error', 'Hanya akun Admin, Ketua RT, dan Sekretaris yang berhak menambah data anggota.');
      return;
    }
    const e1 = validateField('NAMA_LENGKAP', formData.NAMA_LENGKAP);
    const e2 = validateField('NIK', formData.NIK);
    const e3 = validateField('NOMOR_KK', formData.NOMOR_KK);
    const e4 = formData.HP_WHATSAPP ? validateIndonesianPhone(formData.HP_WHATSAPP, false) : '';

    if (e1 || e2 || e3) {
      showToast('error', 'Mohon lengkapi Nama Lengkap, NIK 16 digit, dan Nomor KK 16 digit dengan benar!');
      return;
    }
    if (e4) {
      setErrors(prev => ({ ...prev, HP_WHATSAPP: e4 }));
      showToast('error', e4);
      return;
    }

    setSaving(true);
    try {
      const cleanHP = formatIndonesianPhone(formData.HP_WHATSAPP);
      const res: any = await api.fetch('tambahWarga', { 
        data: { 
          ...formData,
          HP_WHATSAPP: cleanHP,
          ID_WARGA: Date.now().toString(),
          CREATED_AT: new Date().toISOString(),
          STATUS_WARGA: formData.STATUS_WARGA || 'Asli',
          KETERANGAN: formData.KETERANGAN || 'Umum',
          KETERANGAN_TINGGAL: formData.KETERANGAN_TINGGAL || 'Mukim',
        } 
      });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan data anggota');
      }
      try {
        localStorage.removeItem('rt_draft_warga_new');
      } catch {}
      setFormData(prev => ({
        ...prev,
        NAMA_LENGKAP: '',
        NIK: '',
        HUBUNGAN_KELUARGA: 'Anak',
        JENIS_KELAMIN: 'Laki-laki',
        TANGGAL_LAHIR: '',
        TEMPAT_LAHIR: '',
        KETERANGAN: 'Umum',
      }));
      showToast('success', 'Anggota keluarga berhasil ditambahkan. Silakan input anggota berikutnya.');
      loadWarga();
    } catch (err: any) {
      showToast('error', 'Gagal menyimpan data anggota: ' + (err.message || 'Periksa koneksi'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  const handleOpenDeleteModal = (w: Warga) => {
    if (!canEdit) {
      showToast('error', 'Hanya akun Admin, Ketua RT, dan Sekretaris yang berhak menghapus data warga.');
      return;
    }
    setWargaToDelete(w);
    setIsDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    if (!canEdit) {
      showToast('error', 'Hanya akun Admin, Ketua RT, dan Sekretaris yang berhak menghapus data warga.');
      return;
    }
    if (!wargaToDelete) return;
    setDeletingWarga(true);
    const targetId = String(wargaToDelete.ID_WARGA || '').trim();
    const targetNik = String(wargaToDelete.NIK || '').trim();
    try {
      const res: any = await api.fetch('deleteWarga', { id: targetId, nik: targetNik });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menghapus data warga');
      }
      setData(prev => prev.filter(w => {
        if (targetId && String(w.ID_WARGA || '').trim() === targetId) return false;
        if (targetNik && String(w.NIK || '').trim() === targetNik) return false;
        return true;
      }));
      showToast('success', `Data warga "${wargaToDelete.NAMA_LENGKAP}" berhasil dihapus.`);
      setIsDeleteModalOpen(false);
      setWargaToDelete(null);
    } catch (e: any) {
      showToast('error', 'Gagal menghapus data warga: ' + (e.message || 'Terjadi kesalahan server'));
    } finally {
      setDeletingWarga(false);
    }
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setImportErrorMessage(null);
    setImportSuccessResult(null);

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'array', cellDates: true });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' }) as any[][];
        
        const parsedWarga = parseWargaRows(rows);
        const { skippedCount, skipReasons } = getLastCsvImportStats();
        if (parsedWarga.length === 0) {
          const reasonHint = skipReasons.length > 0 ? ` Alasan contoh: ${skipReasons.slice(0, 3).join('; ')}` : '';
          setImportErrorMessage(`Tidak ada baris data warga yang valid ditemukan dalam file. Pastikan memiliki kolom NIK 16 digit serta NAMA LENGKAP.${reasonHint}`);
          setImportSkippedCount(skippedCount);
          setImportSkipReasons(skipReasons || []);
          setIsImportModalOpen(true);
          return;
        }

        const kkSet = new Set(parsedWarga.map(w => w.NOMOR_KK).filter(Boolean));
        setImportSkippedCount(skippedCount);
        setImportSkipReasons(skipReasons || []);
        setImportPreview({
          fileName: file.name,
          items: parsedWarga,
          totalKK: kkSet.size
        });
        setIsImportModalOpen(true);
      } catch (err: any) {
        console.error('Import error:', err);
        setImportErrorMessage(err.message || 'Gagal membaca file Excel. Pastikan format file sesuai dengan Template yang disediakan.');
        setIsImportModalOpen(true);
      } finally {
        if (e.target) e.target.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const executeImport = async () => {
    if (!importPreview || importPreview.items.length === 0) return;

    setIsImporting(true);
    setImportErrorMessage(null);
    setImportProgress('Mempersiapkan data warga...');

    try {
      const itemsToImport = importPreview.items.map(item => ({
        ...item,
        ID_WARGA: item.ID_WARGA || ('IMP-' + Math.random().toString(36).substring(2, 10)),
        STATUS_WARGA: item.STATUS_WARGA || 'Asli',
        KETERANGAN: item.KETERANGAN || 'Umum',
        KETERANGAN_TINGGAL: item.KETERANGAN_TINGGAL || 'Mukim'
      }));

      const CHUNK_SIZE = 50;
      const totalBatches = Math.ceil(itemsToImport.length / CHUNK_SIZE);
      let lastMessage = '';

      for (let i = 0; i < itemsToImport.length; i += CHUNK_SIZE) {
        const batchNum = Math.floor(i / CHUNK_SIZE) + 1;
        const chunk = itemsToImport.slice(i, i + CHUNK_SIZE);
        setImportProgress(`Mengimpor paket ${batchNum} dari ${totalBatches} (${Math.min(i + CHUNK_SIZE, itemsToImport.length)} / ${itemsToImport.length} warga)...`);

        const res: any = await api.fetch('importWarga', { items: chunk });
        if (res && res.success === false) {
          throw new Error(res.message || `Gagal mengimpor paket ${batchNum}`);
        }
        if (res?.message) lastMessage = res.message;
      }

      setImportSuccessResult({
        count: itemsToImport.length,
        message: lastMessage || `Berhasil mengimpor ${itemsToImport.length} data warga ke sistem!`
      });

      loadWarga();
    } catch (err: any) {
      console.error('Import execution error:', err);
      setImportErrorMessage('Gagal memproses import data warga ke server. ' + (err.message || 'Silakan coba lagi.'));
    } finally {
      setIsImporting(false);
      setImportProgress('');
    }
  };

  const handleOpenResetModal = () => {
    if (user.ROLE !== 'admin') {
      showToast('error', 'Hanya akun Admin yang berhak mereset database warga.');
      return;
    }
    setIsResetModalOpen(true);
  };

  const executeResetData = async () => {
    setLoading(true);
    try {
      const res: any = await api.fetch('resetWarga');
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal mereset database warga');
      }
      setData([]);
      setSelectedKK('');
      setSelectedWarga(null);
      setIsResetModalOpen(false);
      showToast('success', 'Database Warga berhasil direset dan dikosongkan.');
    } catch (err: any) {
      console.error('Reset error:', err);
      setIsResetModalOpen(false);
      showToast('error', 'Gagal mereset database warga: ' + (err.message || 'Periksa izin akses atau koneksi server.'));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Toast Notification */}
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
            <button
              onClick={() => setToastMsg(null)}
              className="opacity-70 hover:opacity-100 p-1 cursor-pointer"
            >
              <X size={14} />
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {loadError && !loading && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>Gagal memuat data warga: {loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadWarga()}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}

      {/* Header Actions */}
      <div className="flex flex-col gap-3.5 mb-6">
        {/* Kolom Pencarian Diperlebar (Diletakkan di atas Filter Semua Nomor KK) */}
        <div className="relative w-full">
          <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
          <input 
            id="search-warga-input"
            type="text"
            placeholder="Cari Nama, NIK, Nomor KK, No. WA, atau Alamat Warga..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-11 pr-10 py-3 bg-white border border-slate-200 rounded-xl shadow-xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary transition-all outline-none text-sm font-medium text-slate-800 placeholder:text-slate-400"
          />
          {searchTerm && (
            <button 
              id="btn-clear-search-warga"
              onClick={() => setSearchTerm('')}
              className="absolute right-3.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 p-1 rounded-md hover:bg-slate-100 cursor-pointer transition-colors"
              title="Hapus pencarian"
            >
              <X size={16} />
            </button>
          )}
        </div>

        {/* Filter Row: Filter Semua Nomor KK, Status Warga, Agama, Pendidikan, Pekerjaan & Actions */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div className="flex flex-wrap flex-1 gap-2.5 items-stretch sm:items-center">
            {/* KK Filter Dropdown */}
            <div className="relative flex-1 sm:max-w-xs flex items-center gap-1.5 min-w-[200px]">
              <div className="relative flex-1">
                <Filter className="absolute left-3 top-1/2 -translate-y-1/2 text-brand-primary" size={16} />
                <select
                  value={selectedKK}
                  onChange={(e) => setSelectedKK(e.target.value)}
                  className="w-full pl-9 pr-8 py-2.5 bg-white border border-slate-200 rounded-lg shadow-2xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary outline-none text-xs font-bold text-slate-700 appearance-none truncate cursor-pointer"
                >
                  <option value="">Semua Nomor KK ({uniqueKK.length} KK)</option>
                  {kkGroups.map((group, groupIdx) => (
                    <option key={group.nomorKK ? `opt-kk-${group.nomorKK}` : `opt-idx-${groupIdx}`} value={group.nomorKK}>
                      KK: {group.nomorKK} - {group.kepalaKeluarga?.NAMA_LENGKAP || 'Keluarga'} ({group.anggota.length} Jiwa)
                    </option>
                  ))}
                </select>
              </div>
              {selectedKK && (
                <button
                  onClick={() => setSelectedKK('')}
                  className="p-2.5 bg-white border border-slate-200 rounded-lg text-slate-400 hover:text-red-500 hover:bg-red-50 transition-colors shadow-2xs cursor-pointer"
                  title="Reset Filter KK"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            {/* Filter Status Warga / Meninggal Dunia / Pindah */}
            <div className="relative w-full sm:w-56 flex items-center">
              <select
                value={statusMeninggalFilter}
                onChange={(e) => setStatusMeninggalFilter(e.target.value as any)}
                className="w-full px-3 py-2.5 bg-white border border-slate-200 rounded-lg shadow-2xs focus:ring-2 focus:ring-brand-primary/30 focus:border-brand-primary outline-none text-xs font-bold text-slate-700 cursor-pointer"
                title="Filter status kependudukan / arsip"
              >
                <option value="semua">Semua Data Warga ({data.length})</option>
                <option value="meninggal">Arsip Meninggal Dunia ({countMeninggal})</option>
                <option value="pindah">Arsip Pindah Keluar ({countPindah})</option>
              </select>
            </div>

            {/* Tombol Filter Agama (Tinggal Klik) */}
            <div className="relative" ref={agamaDropdownRef}>
              <button
                type="button"
                id="btn-filter-agama"
                onClick={() => setOpenFilterDropdown(openFilterDropdown === 'agama' ? null : 'agama')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all border shadow-2xs cursor-pointer select-none",
                  selectedAgama
                    ? "bg-emerald-50 text-emerald-800 border-emerald-300 ring-2 ring-emerald-500/20"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                )}
                title="Filter berdasarkan Agama (tinggal klik)"
              >
                <BookOpen size={14} className={selectedAgama ? "text-emerald-600" : "text-brand-primary"} />
                <span className="truncate max-w-[130px]">{selectedAgama ? `Agama: ${selectedAgama}` : 'Agama'}</span>
                {selectedAgama ? (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedAgama('');
                    }}
                    className="p-0.5 rounded-full hover:bg-emerald-200 text-emerald-800 ml-0.5"
                    title="Hapus filter agama"
                  >
                    <X size={12} />
                  </span>
                ) : (
                  <ChevronDown size={14} className="text-slate-400 ml-0.5" />
                )}
              </button>

              {openFilterDropdown === 'agama' && (
                <div className="absolute left-0 mt-1.5 w-60 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Agama (Tinggal Klik)</span>
                    {selectedAgama && (
                      <button 
                        type="button"
                        onClick={() => setSelectedAgama('')}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="max-h-56 overflow-y-auto space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedAgama('');
                        setOpenFilterDropdown(null);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                        !selectedAgama ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <span>Semua Agama</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono", !selectedAgama ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                        {data.length}
                      </span>
                    </button>
                    {AGAMA_OPTIONS.map((agama) => {
                      const count = agamaCounts[agama.toLowerCase()] || 0;
                      const isSelected = selectedAgama.toLowerCase() === agama.toLowerCase();
                      return (
                        <button
                          key={agama}
                          type="button"
                          onClick={() => {
                            setSelectedAgama(agama);
                            setOpenFilterDropdown(null);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                            isSelected ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <span>{agama}</span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono", isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Tombol Filter Pendidikan (Tinggal Klik) */}
            <div className="relative" ref={pendidikanDropdownRef}>
              <button
                type="button"
                id="btn-filter-pendidikan"
                onClick={() => setOpenFilterDropdown(openFilterDropdown === 'pendidikan' ? null : 'pendidikan')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all border shadow-2xs cursor-pointer select-none",
                  selectedPendidikan
                    ? "bg-blue-50 text-blue-800 border-blue-300 ring-2 ring-blue-500/20"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                )}
                title="Filter berdasarkan Pendidikan (tinggal klik)"
              >
                <GraduationCap size={14} className={selectedPendidikan ? "text-blue-600" : "text-brand-primary"} />
                <span className="truncate max-w-[130px]">{selectedPendidikan ? `Pendidikan: ${selectedPendidikan}` : 'Pendidikan'}</span>
                {selectedPendidikan ? (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPendidikan('');
                    }}
                    className="p-0.5 rounded-full hover:bg-blue-200 text-blue-800 ml-0.5"
                    title="Hapus filter pendidikan"
                  >
                    <X size={12} />
                  </span>
                ) : (
                  <ChevronDown size={14} className="text-slate-400 ml-0.5" />
                )}
              </button>

              {openFilterDropdown === 'pendidikan' && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 mb-1">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Pendidikan (Tinggal Klik)</span>
                    {selectedPendidikan && (
                      <button 
                        type="button"
                        onClick={() => setSelectedPendidikan('')}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPendidikan('');
                        setOpenFilterDropdown(null);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                        !selectedPendidikan ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <span>Semua Pendidikan</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono", !selectedPendidikan ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                        {data.length}
                      </span>
                    </button>
                    {PENDIDIKAN_OPTIONS.map((pendidikan) => {
                      const count = pendidikanCounts[pendidikan.toLowerCase()] || 0;
                      const isSelected = selectedPendidikan.toLowerCase() === pendidikan.toLowerCase();
                      return (
                        <button
                          key={pendidikan}
                          type="button"
                          onClick={() => {
                            setSelectedPendidikan(pendidikan);
                            setOpenFilterDropdown(null);
                          }}
                          className={cn(
                            "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                            isSelected ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                          )}
                        >
                          <span className="truncate pr-2">{pendidikan}</span>
                          <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono shrink-0", isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                            {count}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>

            {/* Tombol Filter Pekerjaan (Tinggal Klik) */}
            <div className="relative" ref={pekerjaanDropdownRef}>
              <button
                type="button"
                id="btn-filter-pekerjaan"
                onClick={() => setOpenFilterDropdown(openFilterDropdown === 'pekerjaan' ? null : 'pekerjaan')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-2.5 rounded-lg text-xs font-bold transition-all border shadow-2xs cursor-pointer select-none",
                  selectedPekerjaan
                    ? "bg-purple-50 text-purple-800 border-purple-300 ring-2 ring-purple-500/20"
                    : "bg-white text-slate-700 border-slate-200 hover:bg-slate-50 hover:border-slate-300"
                )}
                title="Filter berdasarkan Pekerjaan (tinggal klik)"
              >
                <Briefcase size={14} className={selectedPekerjaan ? "text-purple-600" : "text-brand-primary"} />
                <span className="truncate max-w-[130px]">{selectedPekerjaan ? `Pekerjaan: ${selectedPekerjaan}` : 'Pekerjaan'}</span>
                {selectedPekerjaan ? (
                  <span
                    onClick={(e) => {
                      e.stopPropagation();
                      setSelectedPekerjaan('');
                    }}
                    className="p-0.5 rounded-full hover:bg-purple-200 text-purple-800 ml-0.5"
                    title="Hapus filter pekerjaan"
                  >
                    <X size={12} />
                  </span>
                ) : (
                  <ChevronDown size={14} className="text-slate-400 ml-0.5" />
                )}
              </button>

              {openFilterDropdown === 'pekerjaan' && (
                <div className="absolute left-0 mt-1.5 w-64 bg-white rounded-xl shadow-xl border border-slate-200 p-2 z-50 animate-in fade-in slide-in-from-top-2 duration-150">
                  <div className="flex items-center justify-between px-2 py-1.5 border-b border-slate-100 mb-1.5">
                    <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Pilih Pekerjaan (Tinggal Klik)</span>
                    {selectedPekerjaan && (
                      <button 
                        type="button"
                        onClick={() => setSelectedPekerjaan('')}
                        className="text-[10px] font-bold text-rose-600 hover:underline cursor-pointer"
                      >
                        Reset
                      </button>
                    )}
                  </div>

                  <div className="px-1 mb-2">
                    <div className="relative">
                      <Search size={12} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input
                        type="text"
                        placeholder="Cari pekerjaan..."
                        value={pekerjaanSearchTerm}
                        onChange={(e) => setPekerjaanSearchTerm(e.target.value)}
                        className="w-full pl-7 pr-2 py-1 text-xs bg-slate-50 border border-slate-200 rounded-md focus:outline-none focus:border-brand-primary"
                      />
                    </div>
                  </div>

                  <div className="max-h-60 overflow-y-auto space-y-1">
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedPekerjaan('');
                        setOpenFilterDropdown(null);
                      }}
                      className={cn(
                        "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                        !selectedPekerjaan ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                      )}
                    >
                      <span>Semua Pekerjaan</span>
                      <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono", !selectedPekerjaan ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                        {data.length}
                      </span>
                    </button>
                    {sortedPekerjaanList
                      .filter(([job]) => !pekerjaanSearchTerm || job.toLowerCase().includes(pekerjaanSearchTerm.toLowerCase()))
                      .map(([pekerjaan, count]) => {
                        const isSelected = selectedPekerjaan.toLowerCase() === pekerjaan.toLowerCase();
                        return (
                          <button
                            key={pekerjaan}
                            type="button"
                            onClick={() => {
                              setSelectedPekerjaan(pekerjaan);
                              setOpenFilterDropdown(null);
                            }}
                            className={cn(
                              "w-full flex items-center justify-between px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-colors text-left cursor-pointer",
                              isSelected ? "bg-brand-primary text-white" : "text-slate-700 hover:bg-slate-100"
                            )}
                          >
                            <span className="truncate pr-2">{pekerjaan}</span>
                            <span className={cn("text-[10px] px-1.5 py-0.5 rounded-full font-mono shrink-0", isSelected ? "bg-white/20 text-white" : "bg-slate-100 text-slate-600")}>
                              {count}
                            </span>
                          </button>
                        );
                      })}
                  </div>
                </div>
              )}
            </div>
          </div>
          
          {/* Action buttons & View Mode Switcher */}
          <div className="flex flex-wrap items-center gap-2">
            {/* View Mode Switcher */}
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200/80">
              <button
                onClick={() => setViewMode('tabel')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all",
                  viewMode === 'tabel' 
                    ? "bg-white text-brand-sidebar shadow-xs" 
                    : "text-slate-500 hover:text-slate-800"
                )}
                title="Tampilan Tabel Warga"
              >
                <List size={15} />
                <span>Tabel</span>
              </button>
              <button
                onClick={() => setViewMode('keluarga')}
                className={cn(
                  "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-bold transition-all",
                  viewMode === 'keluarga' 
                    ? "bg-white text-brand-sidebar shadow-xs" 
                    : "text-slate-500 hover:text-slate-800"
                )}
                title="Tampilan Kartu per Kartu Keluarga (KK)"
              >
                <LayoutGrid size={15} />
                <span>Per KK ({kkGroups.length})</span>
              </button>
            </div>

            <input 
              type="file" 
              ref={fileInputRef} 
              onChange={handleImportExcel} 
              accept=".csv, .xlsx, .xls, text/csv" 
              className="hidden" 
            />
            {canEdit && (
              <button 
                disabled={loading}
                onClick={() => fileInputRef.current?.click()}
                className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-xs font-bold text-slate-600 uppercase tracking-wider disabled:opacity-50"
                title="Import data warga dari file Excel (.xlsx, .xls) atau CSV"
              >
                <FileUp size={15} />
                <span>Import Excel</span>
              </button>
            )}
            {canEdit && (
              <button 
                disabled={loading}
                onClick={() => setIsKKExtractModalOpen(true)}
                className="flex items-center gap-1.5 px-3 py-2 bg-indigo-50 border border-indigo-200 rounded-lg hover:bg-indigo-100 transition-colors text-xs font-bold text-indigo-700 uppercase tracking-wider disabled:opacity-50 cursor-pointer"
                title="Tambah data warga otomatis dari foto atau PDF Kartu Keluarga (KK)"
              >
                <Sparkles size={15} />
                <span>Ekstrak KK</span>
              </button>
            )}
            {['admin', 'ketua'].includes(user.ROLE) && (
              <button 
                disabled={loading}
                onClick={handleOpenResetModal}
                className="flex items-center gap-1.5 px-3 py-2 bg-rose-50 border border-rose-200 rounded-lg hover:bg-rose-100 transition-colors text-xs font-bold text-rose-600 uppercase tracking-wider disabled:opacity-50"
                title="Hapus / Kosongkan semua data warga (Pengurus RT)"
              >
                <Trash2 size={15} />
                <span>Reset Data</span>
              </button>
            )}

            <button 
              disabled={loading}
              onClick={() => {
                const headers = [
                  // Data KK
                  'NOMOR_KK', 'NIK', 'NAMA_LENGKAP', 'TEMPAT_LAHIR', 'TANGGAL_LAHIR', 'JENIS_KELAMIN', 
                  'AGAMA', 'PENDIDIKAN', 'PEKERJAAN', 'GOLONGAN_DARAH', 'STATUS_PERKAWINAN', 
                  'HUBUNGAN_KELUARGA', 'KEWARGANEGARAAN', 'NOMOR_PASPOR', 'NOMOR_KITAS_KITAP', 
                  'NAMA_AYAH', 'NAMA_IBU', 'ALAMAT', 'RT', 'RW', 'DESA_KELURAHAN', 'KECAMATAN', 
                  'KABUPATEN_KOTA', 'PROVINSI', 
                  // Data Tambahan
                  'HP_WHATSAPP', 'STATUS_RUMAH', 'KETERANGAN_TINGGAL', 'BPJS', 'BANTUAN_SOSIAL', 
                  'KENDARAAN', 'STATUS_WARGA', 'KETERANGAN'
                ];
                
                const dummyData = [
                  {
                    NOMOR_KK: '3201010101010001',
                    NIK: '3201010101010010',
                    NAMA_LENGKAP: 'AHMAD FAUZI',
                    TEMPAT_LAHIR: 'JAKARTA',
                    TANGGAL_LAHIR: '1985-05-20',
                    JENIS_KELAMIN: 'Laki-laki',
                    AGAMA: 'Islam',
                    PENDIDIKAN: 'S1/Sederajat',
                    PEKERJAAN: 'Karyawan Swasta',
                    GOLONGAN_DARAH: 'O',
                    STATUS_PERKAWINAN: 'Kawin',
                    HUBUNGAN_KELUARGA: 'Kepala Keluarga',
                    KEWARGANEGARAAN: 'WNI',
                    NOMOR_PASPOR: '',
                    NOMOR_KITAS_KITAP: '',
                    NAMA_AYAH: 'SUKARNO',
                    NAMA_IBU: 'SUMIATI',
                    ALAMAT: 'JL. MERDEKA NO. 12',
                    RT: '001',
                    RW: '002',
                    DESA_KELURAHAN: 'SRENGSENG',
                    KECAMATAN: 'KEMBANGAN',
                    KABUPATEN_KOTA: 'JAKARTA BARAT',
                    PROVINSI: 'DKI JAKARTA',
                    HP_WHATSAPP: '081234567890',
                    STATUS_RUMAH: 'Milik Sendiri',
                    KETERANGAN_TINGGAL: 'Mukim',
                    BPJS: '0001234567890',
                    BANTUAN_SOSIAL: '-',
                    KENDARAAN: 'B 1234 ABC',
                    STATUS_WARGA: 'Asli',
                    KETERANGAN: 'Umum'
                  },
                  {
                    NOMOR_KK: '3201010101010001',
                    NIK: '3201010101010011',
                    NAMA_LENGKAP: 'SITI AMINAH',
                    TEMPAT_LAHIR: 'BANDUNG',
                    TANGGAL_LAHIR: '1988-10-12',
                    JENIS_KELAMIN: 'Perempuan',
                    AGAMA: 'Islam',
                    PENDIDIKAN: 'S1/Sederajat',
                    PEKERJAAN: 'Ibu Rumah Tangga',
                    GOLONGAN_DARAH: 'A',
                    STATUS_PERKAWINAN: 'Kawin',
                    HUBUNGAN_KELUARGA: 'Istri',
                    KEWARGANEGARAAN: 'WNI',
                    NOMOR_PASPOR: '',
                    NOMOR_KITAS_KITAP: '',
                    NAMA_AYAH: 'AHMAD',
                    NAMA_IBU: 'FATIMAH',
                    ALAMAT: 'JL. MERDEKA NO. 12',
                    RT: '001',
                    RW: '002',
                    DESA_KELURAHAN: 'SRENGSENG',
                    KECAMATAN: 'KEMBANGAN',
                    KABUPATEN_KOTA: 'JAKARTA BARAT',
                    PROVINSI: 'DKI JAKARTA',
                    HP_WHATSAPP: '081298765432',
                    STATUS_RUMAH: 'Milik Sendiri',
                    KETERANGAN_TINGGAL: 'Mukim',
                    BPJS: '0001234567891',
                    BANTUAN_SOSIAL: '-',
                    KENDARAAN: '-',
                    STATUS_WARGA: 'Asli',
                    KETERANGAN: 'Umum'
                  },
                  {
                    NOMOR_KK: '3201010101010002',
                    NIK: '3201010101010020',
                    NAMA_LENGKAP: 'HENDRA WIJAYA',
                    TEMPAT_LAHIR: 'SURABAYA',
                    TANGGAL_LAHIR: '1970-03-15',
                    JENIS_KELAMIN: 'Laki-laki',
                    AGAMA: 'Islam',
                    PENDIDIKAN: 'SMA/Sederajat',
                    PEKERJAAN: 'Wiraswasta',
                    GOLONGAN_DARAH: 'B',
                    STATUS_PERKAWINAN: 'Kawin',
                    HUBUNGAN_KELUARGA: 'Kepala Keluarga',
                    KEWARGANEGARAAN: 'WNI',
                    NOMOR_PASPOR: '',
                    NOMOR_KITAS_KITAP: '',
                    NAMA_AYAH: 'SUTRISNO',
                    NAMA_IBU: 'SRI WAHYUNI',
                    ALAMAT: 'JL. MAWAR NO. 5',
                    RT: '001',
                    RW: '002',
                    DESA_KELURAHAN: 'SRENGSENG',
                    KECAMATAN: 'KEMBANGAN',
                    KABUPATEN_KOTA: 'JAKARTA BARAT',
                    PROVINSI: 'DKI JAKARTA',
                    HP_WHATSAPP: '081387654321',
                    STATUS_RUMAH: 'Kontrak',
                    KETERANGAN_TINGGAL: 'Kontrak/Sewa',
                    BPJS: '0001234567892',
                    BANTUAN_SOSIAL: 'BLT',
                    KENDARAAN: 'B 5678 DEF',
                    STATUS_WARGA: 'Pendatang',
                    KETERANGAN: 'Lansia'
                  }
                ];

                const ws = XLSX.utils.json_to_sheet(dummyData, { header: headers });
                const wb = XLSX.utils.book_new();
                XLSX.utils.book_append_sheet(wb, ws, "Data Warga");
                XLSX.writeFile(wb, "Template_Import_Warga.xlsx");
              }}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-800 text-white border border-slate-700 rounded-lg hover:bg-slate-900 transition-colors text-xs font-bold uppercase tracking-wider disabled:opacity-50"
            >
              <FileDown size={15} />
              <span>Template</span>
            </button>

            {/* Export Buttons */}
            <button 
              disabled={loading || filteredData.length === 0}
              onClick={() => exportWargaToExcel(filteredData, { searchTerm, selectedKK }, settings)}
              className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-bold uppercase tracking-wider disabled:opacity-50 shadow-sm"
              title={`Export ${filteredData.length} data warga ke format Excel (.xlsx)`}
            >
              <FileSpreadsheet size={15} />
              <span>Excel</span>
            </button>

            <button 
              disabled={loading || filteredData.length === 0}
              onClick={() => exportWargaToPdf(filteredData, { searchTerm, selectedKK }, settings)}
              className="flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors text-xs font-bold uppercase tracking-wider disabled:opacity-50 shadow-sm"
              title={`Export ${filteredData.length} data warga ke format PDF`}
            >
              <FileText size={15} />
              <span>PDF</span>
            </button>
            {canEdit ? (
              <button 
                onClick={() => {
                  setSelectedWarga(null);
                  let restored = INITIAL_WARGA;
                  try {
                    const saved = localStorage.getItem('rt_draft_warga_new');
                    if (saved) {
                      const parsed = JSON.parse(saved);
                      if (parsed && typeof parsed === 'object') {
                        restored = { ...INITIAL_WARGA, ...parsed };
                      }
                    }
                  } catch {}
                  setFormData(restored);
                  setErrors({});
                  setIsModalOpen(true);
                }}
                className="flex items-center gap-2 px-5 py-2.5 bg-brand-primary text-white rounded-lg hover:bg-brand-hover transition-all shadow-md shadow-brand-primary/20 text-xs font-bold uppercase tracking-wider cursor-pointer"
              >
                <UserPlus size={16} />
                <span>Tambah Warga</span>
              </button>
            ) : (
              <button 
                disabled
                className="flex items-center gap-2 px-5 py-2.5 bg-slate-100 text-slate-400 rounded-lg cursor-not-allowed text-xs font-bold uppercase tracking-wider"
                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menambah data warga"
              >
                <UserPlus size={16} />
                <span>Tambah Warga</span>
              </button>
            )}
          </div>
        </div>

        {/* Active Filter Badges */}
        {(selectedAgama || selectedPendidikan || selectedPekerjaan || selectedKK || statusMeninggalFilter !== 'semua') && (
          <div className="flex flex-wrap items-center gap-2 pt-1 pb-1">
            <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Filter Aktif:</span>
            {selectedAgama && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-bold border border-emerald-200">
                <BookOpen size={12} className="text-emerald-600" />
                Agama: {selectedAgama}
                <button 
                  type="button"
                  onClick={() => setSelectedAgama('')} 
                  className="hover:text-emerald-950 p-0.5 rounded-full hover:bg-emerald-200/50 cursor-pointer"
                  title="Hapus filter agama"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {selectedPendidikan && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-800 text-xs font-bold border border-blue-200">
                <GraduationCap size={12} className="text-blue-600" />
                Pendidikan: {selectedPendidikan}
                <button 
                  type="button"
                  onClick={() => setSelectedPendidikan('')} 
                  className="hover:text-blue-950 p-0.5 rounded-full hover:bg-blue-200/50 cursor-pointer"
                  title="Hapus filter pendidikan"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {selectedPekerjaan && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-purple-50 text-purple-800 text-xs font-bold border border-purple-200">
                <Briefcase size={12} className="text-purple-600" />
                Pekerjaan: {selectedPekerjaan}
                <button 
                  type="button"
                  onClick={() => setSelectedPekerjaan('')} 
                  className="hover:text-purple-950 p-0.5 rounded-full hover:bg-purple-200/50 cursor-pointer"
                  title="Hapus filter pekerjaan"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {selectedKK && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800 text-xs font-bold border border-slate-200">
                <Filter size={12} className="text-brand-primary" />
                KK: {selectedKK}
                <button 
                  type="button"
                  onClick={() => setSelectedKK('')} 
                  className="hover:text-slate-950 p-0.5 rounded-full hover:bg-slate-200 cursor-pointer"
                  title="Hapus filter nomor KK"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            {statusMeninggalFilter !== 'semua' && (
              <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-rose-50 text-rose-800 text-xs font-bold border border-rose-200">
                <AlertTriangle size={12} className="text-rose-600" />
                {statusMeninggalFilter === 'meninggal' ? 'Arsip Meninggal' : 'Arsip Pindah'}
                <button 
                  type="button"
                  onClick={() => setStatusMeninggalFilter('semua')} 
                  className="hover:text-rose-950 p-0.5 rounded-full hover:bg-rose-200/50 cursor-pointer"
                  title="Reset filter arsip"
                >
                  <X size={12} />
                </button>
              </span>
            )}
            <button
              type="button"
              onClick={() => {
                setSelectedAgama('');
                setSelectedPendidikan('');
                setSelectedPekerjaan('');
                setSelectedKK('');
                setStatusMeninggalFilter('semua');
              }}
              className="text-xs font-bold text-rose-600 hover:text-rose-800 hover:underline cursor-pointer ml-1"
            >
              Reset Semua Filter
            </button>
          </div>
        )}

        {/* Active KK Banner - Displays when a specific KK is selected */}
        {selectedKK && activeKKGroup && (
          <div className="bg-brand-primary/5 border border-brand-primary/25 rounded-xl p-4 sm:p-5 flex flex-col md:flex-row md:items-center justify-between gap-4 shadow-xs">
            <div className="flex items-start sm:items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-brand-primary/15 text-brand-primary flex items-center justify-center shrink-0">
                <Home size={22} />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-[10px] font-black uppercase tracking-widest text-brand-primary bg-brand-primary/10 px-2 py-0.5 rounded">
                    Filter Kartu Keluarga
                  </span>
                  <span className="text-sm font-black text-slate-800 tracking-wide font-mono">
                    No. KK: {selectedKK}
                  </span>
                  <button
                    onClick={(e) => handleCopyKK(selectedKK, e)}
                    className="inline-flex items-center gap-1 text-[11px] text-slate-500 hover:text-brand-primary font-medium transition-colors"
                    title="Salin Nomor KK"
                  >
                    {copiedKK === selectedKK ? (
                      <>
                        <Check size={13} className="text-emerald-600" />
                        <span className="text-emerald-600 text-[10px] font-bold">Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy size={13} />
                        <span className="text-[10px]">Salin</span>
                      </>
                    )}
                  </button>
                </div>
                <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600">
                  <span>
                    <strong className="text-slate-700">Kepala Keluarga:</strong> {activeKKGroup.kepalaKeluarga?.NAMA_LENGKAP || 'Belum Ditentukan'}
                  </span>
                  <span>•</span>
                  <span>
                    <strong className="text-slate-700">Alamat:</strong> {activeKKGroup.alamat || '-'} RT {activeKKGroup.rt || '-'}/RW {activeKKGroup.rw || '-'}
                  </span>
                  <span>•</span>
                  <span className="font-bold text-brand-sidebar">
                    {activeKKGroup.anggota.length} Jiwa ({activeKKGroup.totalLaki} L, {activeKKGroup.totalPerempuan} P)
                  </span>
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0 self-end md:self-auto">
              {canEdit ? (
                <button
                  onClick={() => handleAddMemberToKK(selectedKK)}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-brand-primary text-white text-xs font-bold rounded-lg hover:bg-brand-hover transition-colors shadow-xs cursor-pointer"
                  title="Tambah Anggota ke KK Ini"
                >
                  <Plus size={15} />
                  <span>Tambah Anggota ke KK Ini</span>
                </button>
              ) : (
                <button
                  disabled
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-slate-100 text-slate-400 text-xs font-bold rounded-lg cursor-not-allowed"
                  title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menambah data anggota"
                >
                  <Plus size={15} />
                  <span>Tambah Anggota ke KK Ini</span>
                </button>
              )}
              <button
                onClick={() => setSelectedKK('')}
                className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 text-slate-600 text-xs font-bold rounded-lg hover:bg-slate-50 transition-colors"
              >
                <X size={14} />
                <span>Tampilkan Semua KK</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* VIEW 1: Family Group Cards View */}
      {viewMode === 'keluarga' && (
        <div className="space-y-4">
          <div className="flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-wider px-1">
            <span>Menampilkan {filteredKKGroups.length} Keluarga (KK)</span>
            {selectedKK && (
              <button 
                onClick={() => setSelectedKK('')} 
                className="text-brand-primary hover:underline"
              >
                Tampilkan Semua KK
              </button>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {Array(4).fill(0).map((_, i) => (
                <div key={i} className="bg-white rounded-xl border border-slate-200 p-6 animate-pulse space-y-4">
                  <div className="h-6 bg-slate-100 rounded w-1/2"></div>
                  <div className="h-4 bg-slate-100 rounded w-3/4"></div>
                  <div className="h-24 bg-slate-50 rounded"></div>
                </div>
              ))}
            </div>
          ) : filteredKKGroups.length === 0 ? (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center text-slate-400">
              <UsersIcon size={40} className="mx-auto mb-3 text-slate-300" />
              <p className="font-bold text-slate-600">Tidak ada data keluarga yang sesuai pencarian.</p>
              <p className="text-xs text-slate-400 mt-1">Coba gunakan kata kunci nomor KK, nama kepala keluarga, atau anggota keluarga lainnya.</p>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {filteredKKGroups.map((group, groupIdx) => (
                <div 
                  key={group.nomorKK ? `kk-card-${group.nomorKK}` : `kk-card-idx-${groupIdx}`} 
                  className={cn(
                    "bg-white rounded-xl border transition-all duration-200 shadow-xs flex flex-col overflow-hidden",
                    selectedKK === group.nomorKK 
                      ? "border-brand-primary ring-2 ring-brand-primary/20" 
                      : "border-slate-200 hover:border-slate-300"
                  )}
                >
                  {/* Card Header */}
                  <div className="p-4 bg-slate-50/80 border-b border-slate-100 flex items-start justify-between gap-3">
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">Nomor KK:</span>
                        <span className="font-mono font-bold text-sm text-slate-800">{group.nomorKK}</span>
                        <button
                          onClick={(e) => handleCopyKK(group.nomorKK, e)}
                          className="text-slate-400 hover:text-brand-primary transition-colors p-1"
                          title="Salin No KK"
                        >
                          {copiedKK === group.nomorKK ? (
                            <Check size={14} className="text-emerald-600" />
                          ) : (
                            <Copy size={14} />
                          )}
                        </button>
                      </div>
                      <div className="mt-1 text-xs text-slate-600">
                        <span className="font-bold text-slate-800">
                          {group.kepalaKeluarga?.NAMA_LENGKAP || 'Tanpa Kepala Keluarga'}
                        </span>
                        <span className="mx-1.5 text-slate-300">•</span>
                        <span className="text-slate-500">
                          {group.alamat || '-'} RT {group.rt}/RW {group.rw}
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="px-2.5 py-1 bg-brand-primary/10 text-brand-primary rounded-full text-xs font-bold whitespace-nowrap">
                        {group.anggota.length} Anggota
                      </span>
                    </div>
                  </div>

                  {/* Family Members List */}
                  <div className="p-4 flex-1 divide-y divide-slate-100">
                    {group.anggota.map((member, memberIdx) => {
                      const isKepala = (member.HUBUNGAN_KELUARGA || '').toLowerCase().includes('kepala');
                      const isIstri = (member.HUBUNGAN_KELUARGA || '').toLowerCase().includes('istri') || (member.HUBUNGAN_KELUARGA || '').toLowerCase().includes('suami');
                      const isAnak = (member.HUBUNGAN_KELUARGA || '').toLowerCase().includes('anak');
                      const age = getAge(member.TANGGAL_LAHIR);

                      return (
                        <div key={member.ID_WARGA ? `card-mem-${member.ID_WARGA}` : `card-mem-${member.NIK || memberIdx}`} className="py-2.5 first:pt-0 last:pb-0 flex items-center justify-between gap-3 text-xs">
                          <div className="min-w-0 flex-1">
                            <div className="flex items-center gap-2 flex-wrap">
                              <span className="font-bold text-slate-900 truncate">
                                {member.NAMA_LENGKAP}
                              </span>
                              <span className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider",
                                isKepala && "bg-brand-primary/15 text-brand-sidebar",
                                isIstri && "bg-purple-100 text-purple-700",
                                isAnak && "bg-sky-100 text-sky-700",
                                !isKepala && !isIstri && !isAnak && "bg-slate-100 text-slate-600"
                              )}>
                                {member.HUBUNGAN_KELUARGA || 'Anggota'}
                              </span>
                              <span className={cn(
                                "text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider",
                                member.STATUS_WARGA === 'Pendatang' 
                                  ? "bg-amber-50 text-amber-700 border border-amber-200" 
                                  : "bg-emerald-50 text-emerald-700 border border-emerald-200"
                              )}>
                                {member.STATUS_WARGA || 'Asli'}
                              </span>
                              {member.KETERANGAN && member.KETERANGAN !== 'Umum' && (
                                <span className={cn(
                                  "text-[10px] font-bold px-2 py-0.5 rounded uppercase tracking-wider",
                                  member.KETERANGAN === 'Meninggal Dunia' && "bg-rose-100 text-rose-700 border border-rose-200",
                                  member.KETERANGAN === 'Pindah' && "bg-amber-100 text-amber-800 border border-amber-200",
                                  member.KETERANGAN === 'Balita' && "bg-sky-100 text-sky-700 border border-sky-200",
                                  member.KETERANGAN === 'Lansia' && "bg-purple-100 text-purple-700 border border-purple-200",
                                  !['Meninggal Dunia', 'Pindah', 'Balita', 'Lansia'].includes(member.KETERANGAN) && "bg-slate-100 text-slate-700"
                                )}>
                                  {member.KETERANGAN}
                                </span>
                              )}
                            </div>
                            <div className="flex items-center gap-3 text-[11px] text-slate-400 mt-0.5">
                              <span className="font-mono">{member.NIK}</span>
                              <span>•</span>
                              <span className={member.JENIS_KELAMIN === 'Laki-laki' ? 'text-blue-600 font-medium' : 'text-pink-600 font-medium'}>
                                {member.JENIS_KELAMIN === 'Laki-laki' ? 'L' : 'P'}{age ? ` (${age})` : ''}
                              </span>
                              <span>•</span>
                              <span className="truncate">{member.PEKERJAAN || '-'}</span>
                            </div>
                          </div>

                          {canEdit ? (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                onClick={() => {
                                  setSelectedWarga(member);
                                  setFormData({
                                    ...INITIAL_WARGA,
                                    ...member,
                                    STATUS_WARGA: member.STATUS_WARGA || 'Asli',
                                    KETERANGAN: member.KETERANGAN || 'Umum',
                                    KETERANGAN_TINGGAL: member.KETERANGAN_TINGGAL || 'Mukim',
                                  });
                                  setErrors({});
                                  setIsModalOpen(true);
                                }}
                                className="p-1.5 text-slate-400 hover:text-brand-primary hover:bg-slate-100 rounded-md transition-colors cursor-pointer"
                                title="Edit Data Warga"
                              >
                                <Edit size={15} />
                              </button>
                              <button
                                onClick={() => handleOpenDeleteModal(member)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-md transition-colors cursor-pointer"
                                title="Hapus Data Warga"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-1 shrink-0">
                              <button
                                disabled
                                className="p-1.5 text-slate-300 cursor-not-allowed rounded-md"
                                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat mengedit data warga"
                              >
                                <Edit size={15} />
                              </button>
                              <button
                                disabled
                                className="p-1.5 text-slate-300 cursor-not-allowed rounded-md"
                                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menghapus data warga"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>

                  {/* Card Footer Actions */}
                  <div className="p-3 bg-slate-50 border-t border-slate-100 flex items-center justify-between text-xs">
                    <button
                      onClick={() => {
                        setSelectedKK(group.nomorKK);
                        setViewMode('tabel');
                      }}
                      className="font-bold text-brand-primary hover:text-brand-hover flex items-center gap-1 transition-colors"
                    >
                      <List size={14} />
                      <span>Buka di Tabel</span>
                    </button>

                    {canEdit ? (
                      <button
                        onClick={() => handleAddMemberToKK(group.nomorKK)}
                        className="font-bold text-slate-600 hover:text-brand-primary flex items-center gap-1 transition-colors cursor-pointer"
                        title="Tambah Anggota ke KK ini"
                      >
                        <Plus size={14} />
                        <span>Tambah Anggota</span>
                      </button>
                    ) : (
                      <button
                        disabled
                        className="font-bold text-slate-300 cursor-not-allowed flex items-center gap-1"
                        title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menambah anggota"
                      >
                        <Plus size={14} />
                        <span>Tambah Anggota</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {/* VIEW 2: Table View */}
      {viewMode === 'tabel' && (
        <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left">
              <thead>
                <tr className="bg-slate-50 border-b border-slate-200 text-[10px] font-bold text-slate-400 uppercase tracking-widest">
                  <th className="px-6 py-4">Nama / NIK</th>
                  <th className="px-6 py-4">Nomor KK</th>
                  <th className="px-6 py-4">Jenis Kelamin / Usia</th>
                  <th className="px-6 py-4">Status Hubungan</th>
                  <th className="px-6 py-4">Pekerjaan</th>
                  <th className="px-6 py-4 text-right">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {loading ? (
                  Array(5).fill(0).map((_, i) => (
                    <tr key={i} className="animate-pulse">
                      <td colSpan={6} className="px-6 py-6"><div className="h-6 bg-slate-100 rounded-lg w-full"></div></td>
                    </tr>
                  ))
                ) : filteredData.length === 0 ? (
                  <tr>
                    <td colSpan={6} className="px-6 py-12 text-center text-slate-400">
                      Data warga tidak ditemukan.
                    </td>
                  </tr>
                ) : (
                  filteredData.map((w, wIdx) => {
                    const isKepala = (w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('kepala');
                    const isIstri = (w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('istri') || (w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('suami');
                    const isAnak = (w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('anak');
                    const age = getAge(w.TANGGAL_LAHIR);

                    return (
                      <tr key={w.ID_WARGA ? `warga-row-${w.ID_WARGA}` : `warga-row-${w.NIK || wIdx}`} className="hover:bg-slate-50/50 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="font-bold text-slate-900">{w.NAMA_LENGKAP}</span>
                              {w.KETERANGAN && w.KETERANGAN !== 'Umum' && (
                                <span className={cn(
                                  "text-[9px] font-bold px-1.5 py-0.5 rounded uppercase tracking-wider",
                                  w.KETERANGAN === 'Meninggal Dunia' && "bg-rose-100 text-rose-700 border border-rose-200",
                                  w.KETERANGAN === 'Pindah' && "bg-amber-100 text-amber-800 border border-amber-200",
                                  w.KETERANGAN === 'Balita' && "bg-sky-100 text-sky-700 border border-sky-200",
                                  w.KETERANGAN === 'Lansia' && "bg-purple-100 text-purple-700 border border-purple-200",
                                  !['Meninggal Dunia', 'Pindah', 'Balita', 'Lansia'].includes(w.KETERANGAN) && "bg-slate-100 text-slate-700"
                                )}>
                                  {w.KETERANGAN}
                                </span>
                              )}
                            </div>
                            <span className="text-[10px] text-slate-400 tracking-wider font-mono font-bold uppercase">{w.NIK}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <button 
                            onClick={() => setSelectedKK(w.NOMOR_KK)}
                            className={cn(
                              "text-[10px] font-bold px-2 py-0.5 rounded font-mono uppercase tracking-wider transition-colors inline-flex items-center gap-1",
                              selectedKK === w.NOMOR_KK 
                                ? "bg-brand-primary/15 text-brand-sidebar ring-1 ring-brand-primary/30" 
                                : "text-slate-600 bg-slate-100 hover:bg-brand-primary/10 hover:text-brand-primary"
                            )}
                            title="Klik untuk memfilter semua anggota keluarga ini"
                          >
                            <span>{w.NOMOR_KK}</span>
                          </button>
                        </td>
                        <td className="px-6 py-4">
                          <div className="flex items-center gap-1.5">
                            <span className={cn(
                              "text-[10px] font-bold px-2 py-0.5 rounded uppercase",
                              w.JENIS_KELAMIN === 'Laki-laki' ? "bg-blue-100 text-blue-700" : "bg-pink-100 text-pink-700"
                            )}>
                              {w.JENIS_KELAMIN}
                            </span>
                            {age && (
                              <span className="text-[10px] text-slate-400 font-medium">({age})</span>
                            )}
                          </div>
                        </td>
                        <td className="px-6 py-4">
                          <span className={cn(
                            "text-[10px] font-bold px-2.5 py-0.5 rounded uppercase tracking-tight inline-block",
                            isKepala && "bg-brand-primary/15 text-brand-sidebar border border-brand-primary/25",
                            isIstri && "bg-purple-50 text-purple-700 border border-purple-200",
                            isAnak && "bg-sky-50 text-sky-700 border border-sky-200",
                            !isKepala && !isIstri && !isAnak && "bg-slate-100 text-slate-600"
                          )}>
                            {w.HUBUNGAN_KELUARGA || 'Anggota'}
                          </span>
                        </td>
                        <td className="px-6 py-4">
                           <span className="text-[10px] font-bold text-slate-600 bg-slate-100 px-2 py-0.5 rounded uppercase">
                            {w.PEKERJAAN || 'N/A'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          {canEdit ? (
                            <div className="flex items-center justify-end gap-1 text-slate-400 group-hover:text-slate-600">
                              <button 
                                onClick={() => handleAddMemberToKK(w.NOMOR_KK)}
                                className="p-1.5 hover:bg-brand-primary/10 hover:text-brand-primary rounded-lg transition-colors cursor-pointer"
                                title="Tambah Anggota ke KK ini"
                              >
                                <UserPlus size={16} />
                              </button>
                              <button 
                                onClick={() => {
                                  setSelectedWarga(w);
                                  setFormData({
                                    ...INITIAL_WARGA,
                                    ...w,
                                    STATUS_WARGA: w.STATUS_WARGA || 'Asli',
                                    KETERANGAN: w.KETERANGAN || 'Umum',
                                    KETERANGAN_TINGGAL: w.KETERANGAN_TINGGAL || 'Mukim',
                                  });
                                  setErrors({});
                                  setIsModalOpen(true);
                                }}
                                className="p-1.5 hover:bg-slate-100 hover:text-slate-800 rounded-lg transition-colors cursor-pointer"
                                title="Edit Data Warga"
                              >
                                <Edit size={16} />
                              </button>
                              <button 
                                onClick={() => handleOpenDeleteModal(w)}
                                className="p-1.5 hover:bg-rose-50 hover:text-rose-600 rounded-lg transition-colors cursor-pointer"
                                title="Hapus Data Warga"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center justify-end gap-1 text-slate-300">
                              <button 
                                disabled
                                className="p-1.5 text-slate-300 cursor-not-allowed rounded-lg"
                                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menambah anggota ke KK ini"
                              >
                                <UserPlus size={16} />
                              </button>
                              <button 
                                disabled
                                className="p-1.5 text-slate-300 cursor-not-allowed rounded-lg"
                                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat mengedit data warga"
                              >
                                <Edit size={16} />
                              </button>
                              <button 
                                disabled
                                className="p-1.5 text-slate-300 cursor-not-allowed rounded-lg"
                                title="Hanya Akun Admin, Ketua RT, dan Sekretaris yang dapat menghapus data warga"
                              >
                                <Trash2 size={16} />
                              </button>
                            </div>
                          )}
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

          <div className="px-6 py-4 bg-slate-50/50 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500 font-bold uppercase tracking-widest">
            <span>Total: {filteredData.length} Warga {selectedKK ? `(dalam KK ${selectedKK})` : ''}</span>
            {selectedKK && (
              <button 
                onClick={() => setSelectedKK('')}
                className="text-brand-primary hover:underline lowercase capitalize"
              >
                Tampilkan semua warga
              </button>
            )}
          </div>
        </div>
      )}

      {/* DETAILED MODAL */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => !saving && closeWargaModal()}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className="relative w-full max-w-5xl bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
            >
              {/* Header */}
              <div className="bg-brand-sidebar p-6 flex justify-between items-center">
                <div>
                  <h3 className="text-lg font-bold text-white tracking-tight italic uppercase">
                    {selectedWarga ? 'Update Profile Warga' : 'Registrasi Warga Baru'}
                  </h3>
                  <p className="text-[10px] font-bold text-brand-sidebar-text uppercase tracking-widest mt-1">
                    23 Data KK &amp; 8 Data Tambahan (Dukcapil &amp; RT)
                  </p>
                </div>
                {!saving && (
                  <button 
                    onClick={closeWargaModal}
                    className="p-2 bg-brand-sidebar-hover text-brand-sidebar-text rounded-lg hover:bg-brand-hover transition-colors"
                  >
                    <X size={20} />
                  </button>
                )}
              </div>

              {/* Sub-Header Navigation / Quick Jump Bar */}
              <div className="flex flex-wrap items-center justify-between gap-3 px-6 py-3 bg-slate-50 border-b border-slate-200">
                <div className="flex items-center gap-2">
                  <button 
                    type="button"
                    onClick={() => document.getElementById('section-data-kk')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-3 py-1.5 rounded-lg bg-emerald-50 text-emerald-800 border border-emerald-200 text-xs font-bold hover:bg-emerald-100 transition-colors flex items-center gap-1.5"
                  >
                    <FileText size={14} className="text-emerald-600" />
                    <span>1. Data Kartu Keluarga (KK)</span>
                    <span className="bg-emerald-200/80 text-emerald-900 text-[10px] px-1.5 py-0.5 rounded-full font-black">23 Kolom</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => document.getElementById('section-data-tambahan')?.scrollIntoView({ behavior: 'smooth' })}
                    className="px-3 py-1.5 rounded-lg bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold hover:bg-blue-100 transition-colors flex items-center gap-1.5"
                  >
                    <ShieldCheck size={14} className="text-blue-600" />
                    <span>2. Data Tambahan Warga</span>
                    <span className="bg-blue-200/80 text-blue-900 text-[10px] px-1.5 py-0.5 rounded-full font-black">8 Kolom</span>
                  </button>
                </div>
                {!selectedWarga && canEdit && (
                  <button
                    type="button"
                    onClick={() => {
                      setIsModalOpen(false);
                      setIsKKExtractModalOpen(true);
                    }}
                    className="px-3 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 border border-indigo-200 text-xs font-bold hover:bg-indigo-100 transition-colors flex items-center gap-1.5 cursor-pointer"
                  >
                    <Sparkles size={14} />
                    <span>Ekstrak Otomatis dari Foto / PDF KK</span>
                  </button>
                )}
              </div>

              {/* Form Content - Single Unified Scrollable View */}
              <div className="p-6 md:p-8 overflow-y-auto flex-1 space-y-8">
                {/* 1. SECTION DATA KARTU KELUARGA (KK) - 23 KOLOM */}
                <div id="section-data-kk" className="space-y-6">
                  <div className="flex items-center justify-between pb-3 border-b border-emerald-200/60">
                    <div className="flex items-center gap-2.5">
                      <span className="p-2 rounded-lg bg-emerald-100/80 text-emerald-800">
                        <FileText size={18} />
                      </span>
                      <div>
                        <h4 className="text-sm font-black uppercase tracking-wider text-slate-800">
                          1. Data Kartu Keluarga (KK) — 23 Kolom
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Sesuai dokumen resmi Kartu Keluarga (KK) dan KTP Kementerian Dalam Negeri / Dukcapil
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
                    {/* 1. NOMOR_KK */}
                    <FormField 
                      name="NOMOR_KK" 
                      label="1. NOMOR KK (16 Digit)" 
                      icon={UsersIcon} 
                      value={formData.NOMOR_KK} 
                      onChange={handleInputChange} 
                      maxLength={16} 
                      placeholder="Contoh: 3304060903059958"
                      error={errors.NOMOR_KK} 
                    />

                    {/* 2. NIK */}
                    <FormField 
                      name="NIK" 
                      label="2. NIK (Nomor Induk Kependudukan - 16 Digit)" 
                      icon={ShieldCheck} 
                      value={formData.NIK} 
                      onChange={handleInputChange} 
                      maxLength={16} 
                      placeholder="Contoh: 3304061012520001"
                      error={errors.NIK} 
                    />

                    {/* 3. NAMA_LENGKAP */}
                    <FormField 
                      name="NAMA_LENGKAP" 
                      label="3. NAMA LENGKAP (Sesuai KTP/KK)" 
                      icon={UserIcon} 
                      value={formData.NAMA_LENGKAP} 
                      onChange={handleInputChange} 
                      placeholder="Nama lengkap warga"
                      error={errors.NAMA_LENGKAP} 
                    />

                    {/* 4 & 5. TEMPAT_LAHIR & TANGGAL_LAHIR */}
                    <div className="grid grid-cols-2 gap-3">
                      <FormField 
                        name="TEMPAT_LAHIR" 
                        label="4. TEMPAT LAHIR" 
                        icon={MapPin} 
                        value={formData.TEMPAT_LAHIR} 
                        onChange={handleInputChange} 
                        placeholder="Kota/Kab"
                      />
                      <FormField 
                        name="TANGGAL_LAHIR" 
                        label="5. TANGGAL LAHIR" 
                        icon={Calendar} 
                        type="date" 
                        value={formData.TANGGAL_LAHIR} 
                        onChange={handleInputChange} 
                      />
                    </div>

                    {/* 6. JENIS_KELAMIN */}
                    <FormSelect 
                      name="JENIS_KELAMIN" 
                      label="6. JENIS KELAMIN" 
                      icon={UserIcon} 
                      options={['Laki-laki', 'Perempuan']} 
                      value={formData.JENIS_KELAMIN} 
                      onChange={handleInputChange} 
                    />

                    {/* 7. AGAMA */}
                    <FormSelect 
                      name="AGAMA" 
                      label="7. AGAMA" 
                      icon={Heart} 
                      options={[...AGAMA_OPTIONS]} 
                      value={formData.AGAMA} 
                      onChange={handleInputChange} 
                    />

                    {/* 8. PENDIDIKAN */}
                    <FormSelect 
                      name="PENDIDIKAN" 
                      label="8. PENDIDIKAN TERAKHIR" 
                      icon={BookOpen} 
                      options={[...PENDIDIKAN_OPTIONS]} 
                      value={formData.PENDIDIKAN} 
                      onChange={handleInputChange} 
                    />

                    {/* 9. PEKERJAAN */}
                    <FormSelect 
                      name="PEKERJAAN" 
                      label="9. PEKERJAAN" 
                      icon={Briefcase} 
                      options={[...PEKERJAAN_OPTIONS]} 
                      value={formData.PEKERJAAN} 
                      onChange={handleInputChange} 
                    />

                    {/* 10. GOLONGAN_DARAH */}
                    <FormSelect 
                      name="GOLONGAN_DARAH" 
                      label="10. GOLONGAN DARAH" 
                      icon={Heart} 
                      options={[...GOLONGAN_DARAH_OPTIONS]} 
                      value={formData.GOLONGAN_DARAH} 
                      onChange={handleInputChange} 
                    />

                    {/* 11. STATUS_PERKAWINAN */}
                    <FormSelect 
                      name="STATUS_PERKAWINAN" 
                      label="11. STATUS PERKAWINAN" 
                      icon={Heart} 
                      options={[...STATUS_PERKAWINAN_OPTIONS]} 
                      value={formData.STATUS_PERKAWINAN} 
                      onChange={handleInputChange} 
                    />

                    {/* 12. HUBUNGAN_KELUARGA */}
                    <FormSelect 
                      name="HUBUNGAN_KELUARGA" 
                      label="12. HUBUNGAN KELUARGA" 
                      icon={UsersIcon} 
                      options={[...STATUS_HUBUNGAN_OPTIONS]} 
                      value={formData.HUBUNGAN_KELUARGA} 
                      onChange={handleInputChange} 
                    />

                    {/* 13. KEWARGANEGARAAN */}
                    <FormSelect 
                      name="KEWARGANEGARAAN" 
                      label="13. KEWARGANEGARAAN" 
                      icon={MapPin} 
                      options={['WNI', 'WNA']} 
                      value={formData.KEWARGANEGARAAN} 
                      onChange={handleInputChange} 
                    />

                    {/* 14. NOMOR_PASPOR */}
                    <FormField 
                      name="NOMOR_PASPOR" 
                      label="14. NOMOR PASPOR" 
                      icon={Info} 
                      value={formData.NOMOR_PASPOR} 
                      onChange={handleInputChange} 
                      placeholder="Bila memiliki paspor (atau -)"
                    />

                    {/* 15. NOMOR_KITAS_KITAP */}
                    <FormField 
                      name="NOMOR_KITAS_KITAP" 
                      label="15. NOMOR KITAS / KITAP" 
                      icon={Info} 
                      value={formData.NOMOR_KITAS_KITAP} 
                      onChange={handleInputChange} 
                      placeholder="Khusus WNA (atau -)"
                    />

                    {/* 16. NAMA_AYAH */}
                    <FormField 
                      name="NAMA_AYAH" 
                      label="16. NAMA AYAH KANDUNG" 
                      icon={UserIcon} 
                      value={formData.NAMA_AYAH} 
                      onChange={handleInputChange} 
                      placeholder="Nama ayah kandung"
                    />

                    {/* 17. NAMA_IBU */}
                    <FormField 
                      name="NAMA_IBU" 
                      label="17. NAMA IBU KANDUNG" 
                      icon={UserIcon} 
                      value={formData.NAMA_IBU} 
                      onChange={handleInputChange} 
                      placeholder="Nama ibu kandung"
                    />

                    {/* 18. ALAMAT */}
                    <div className="md:col-span-2 space-y-1.5">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">
                        18. ALAMAT LENGKAP
                      </label>
                      <textarea 
                        name="ALAMAT"
                        className="w-full px-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-sm font-medium"
                        rows={2}
                        value={formData.ALAMAT}
                        onChange={handleInputChange}
                        placeholder="Contoh: Jl. Merdeka No. 12"
                      />
                    </div>

                    {/* 19 & 20. RT & RW */}
                    <div className="grid grid-cols-2 gap-3">
                      <FormField 
                        name="RT" 
                        label="19. RT" 
                        icon={MapPin} 
                        value={formData.RT} 
                        onChange={handleInputChange} 
                        placeholder="004"
                      />
                      <FormField 
                        name="RW" 
                        label="20. RW" 
                        icon={MapPin} 
                        value={formData.RW} 
                        onChange={handleInputChange} 
                        placeholder="003"
                      />
                    </div>

                    {/* 21. DESA_KELURAHAN */}
                    <FormField 
                      name="DESA_KELURAHAN" 
                      label="21. DESA / KELURAHAN" 
                      icon={MapPin} 
                      value={formData.DESA_KELURAHAN} 
                      onChange={handleInputChange} 
                      placeholder="Nama Desa / Kelurahan"
                    />

                    {/* 22. KECAMATAN */}
                    <FormField 
                      name="KECAMATAN" 
                      label="22. KECAMATAN" 
                      icon={MapPin} 
                      value={formData.KECAMATAN} 
                      onChange={handleInputChange} 
                      placeholder="Nama Kecamatan"
                    />

                    {/* 23. KABUPATEN_KOTA */}
                    <FormField 
                      name="KABUPATEN_KOTA" 
                      label="23. KABUPATEN / KOTA" 
                      icon={MapPin} 
                      value={formData.KABUPATEN_KOTA} 
                      onChange={handleInputChange} 
                      placeholder="Nama Kabupaten / Kota"
                    />

                    {/* 24. PROVINSI */}
                    <FormField 
                      name="PROVINSI" 
                      label="24. PROVINSI" 
                      icon={MapPin} 
                      value={formData.PROVINSI} 
                      onChange={handleInputChange} 
                      placeholder="Nama Provinsi"
                    />
                  </div>
                </div>

                {/* 2. SECTION DATA TAMBAHAN WARGA - 8 KOLOM */}
                <div id="section-data-tambahan" className="space-y-6 pt-4 border-t-2 border-slate-100">
                  <div className="flex items-center justify-between pb-3 border-b border-blue-200/60">
                    <div className="flex items-center gap-2.5">
                      <span className="p-2 rounded-lg bg-blue-100/80 text-blue-800">
                        <ShieldCheck size={18} />
                      </span>
                      <div>
                        <h4 className="text-sm font-black uppercase tracking-wider text-slate-800">
                          2. Data Tambahan Warga — 8 Kolom
                        </h4>
                        <p className="text-[11px] text-slate-500">
                          Informasi kontak WhatsApp, hunian, jaminan sosial, kendaraan, status warga dan keterangan
                        </p>
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 gap-y-5">
                    {/* 24. HP_WHATSAPP */}
                    <div>
                      <FormField 
                        name="HP_WHATSAPP" 
                        label="24. HP / WHATSAPP" 
                        icon={Smartphone} 
                        value={formData.HP_WHATSAPP} 
                        onChange={handleInputChange} 
                        onBlur={(e: any) => {
                          if (e.target.value) {
                            const formatted = formatIndonesianPhone(e.target.value);
                            setFormData(prev => ({ ...prev, HP_WHATSAPP: formatted }));
                          }
                        }}
                        placeholder="Contoh: 08123456789 atau 628123456789"
                        error={errors.HP_WHATSAPP} 
                      />
                      <div className="flex items-center justify-between mt-1 px-1">
                        <span className="text-[10px] text-slate-400">Otomatis diformat 628xxx untuk pengiriman WhatsApp</span>
                        {formData.HP_WHATSAPP && (
                          <span className={cn(
                            "text-[9px] font-mono px-1.5 py-0.5 rounded font-bold",
                            isValidIndonesianPhone(formData.HP_WHATSAPP)
                              ? "text-emerald-700 bg-emerald-50 border border-emerald-200"
                              : "text-amber-700 bg-amber-50 border border-amber-200"
                          )}>
                            {isValidIndonesianPhone(formData.HP_WHATSAPP) ? '✓ Format 628 Sesuai' : 'Periksa Format'}
                          </span>
                        )}
                      </div>
                    </div>

                    {/* 25. STATUS_RUMAH */}
                    <FormSelect 
                      name="STATUS_RUMAH" 
                      label="25. STATUS RUMAH" 
                      icon={Home} 
                      options={[...STATUS_RUMAH_OPTIONS]} 
                      value={formData.STATUS_RUMAH || 'Milik Sendiri'} 
                      onChange={handleInputChange} 
                    />

                    {/* 26. KETERANGAN_TINGGAL */}
                    <FormSelect 
                      name="KETERANGAN_TINGGAL" 
                      label="26. KETERANGAN TINGGAL" 
                      icon={MapPin} 
                      options={[...KETERANGAN_TINGGAL_OPTIONS]} 
                      value={formData.KETERANGAN_TINGGAL || 'Mukim'} 
                      onChange={handleInputChange} 
                    />

                    {/* 27. BPJS */}
                    <FormField 
                      name="BPJS" 
                      label="27. BPJS (Kesehatan / Ketenagakerjaan)" 
                      icon={ShieldCheck} 
                      value={formData.BPJS} 
                      onChange={handleInputChange} 
                      placeholder="Contoh: 0001234567890 atau -"
                    />

                    {/* 28. BANTUAN_SOSIAL */}
                    <FormField 
                      name="BANTUAN_SOSIAL" 
                      label="28. BANTUAN SOSIAL" 
                      icon={Info} 
                      value={formData.BANTUAN_SOSIAL} 
                      onChange={handleInputChange} 
                      placeholder="Contoh: PKH, BPNT, BLT, atau -"
                    />

                    {/* 29. KENDARAAN */}
                    <FormField 
                      name="KENDARAAN" 
                      label="29. KENDARAAN" 
                      icon={Info} 
                      value={formData.KENDARAAN} 
                      onChange={handleInputChange} 
                      placeholder="Contoh: B 1234 ABC (Vario), B 5678 XYZ (Avanza)" 
                    />

                    {/* 30. STATUS_WARGA */}
                    <FormSelect 
                      name="STATUS_WARGA" 
                      label="30. STATUS WARGA (Asli / Pendatang)" 
                      icon={ShieldCheck} 
                      options={[...STATUS_WARGA_OPTIONS]} 
                      value={formData.STATUS_WARGA || 'Asli'} 
                      onChange={handleInputChange} 
                    />

                    {/* 31. KETERANGAN */}
                    <FormSelect 
                      name="KETERANGAN" 
                      label="31. KETERANGAN (Umum / Balita / Lansia / Meninggal Dunia / Pindah / dll)" 
                      icon={Info} 
                      options={[...KETERANGAN_OPTIONS]} 
                      value={formData.KETERANGAN || 'Umum'} 
                      onChange={handleInputChange} 
                    />

                    {formData.KETERANGAN === 'Meninggal Dunia' && (
                      <div className="md:col-span-2 p-4 bg-rose-50 border border-rose-200 rounded-lg text-rose-800 text-xs flex items-start gap-3">
                        <AlertTriangle size={18} className="shrink-0 text-rose-600 mt-0.5" />
                        <div>
                          <p className="font-bold text-rose-900">Perhatian: Keterangan Warga "Meninggal Dunia"</p>
                          <p className="text-[11px] text-rose-700 mt-1 leading-relaxed">
                            Data warga dengan keterangan <strong>Meninggal Dunia</strong> akan otomatis disembunyikan dari daftar warga aktif RT dan presentasi kependudukan di Dashboard, namun data tetap tersimpan aman di arsip pencatatan.
                          </p>
                        </div>
                      </div>
                    )}

                    {formData.KETERANGAN === 'Pindah' && (
                      <div className="md:col-span-2 p-4 bg-amber-50 border border-amber-200 rounded-lg text-amber-800 text-xs flex items-start gap-3">
                        <AlertTriangle size={18} className="shrink-0 text-amber-600 mt-0.5" />
                        <div>
                          <p className="font-bold text-amber-900">Keterangan Warga "Pindah"</p>
                          <p className="text-[11px] text-amber-700 mt-1 leading-relaxed">
                            Data warga dengan keterangan <strong>Pindah</strong> akan otomatis dicatat dalam <strong>Arsip Pindah Keluar</strong> pada filter kependudukan RT.
                          </p>
                        </div>
                      </div>
                    )}

                    <div className="md:col-span-2 flex justify-end pt-2">
                       {!selectedWarga && (
                         <button 
                          onClick={handleSaveAndAdd}
                          disabled={saving}
                          className="flex items-center gap-2 px-8 py-3 bg-emerald-600 text-white rounded-lg font-bold uppercase tracking-widest text-[10px] hover:bg-emerald-700 disabled:opacity-50 shadow-lg shadow-emerald-100"
                         >
                           {saving ? <Loader2 size={16} className="animate-spin" /> : <Plus size={16} />}
                           Simpan & Tambah Anggota Lain (KK Sama)
                         </button>
                       )}
                    </div>
                  </div>
                </div>
              </div>

              {/* Footer Actions */}
              <div className="p-6 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-4 bg-slate-50">
                <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
                  {selectedWarga ? (
                    <>
                      {autoSaveStatus === 'saving' && <Loader2 size={14} className="animate-spin text-amber-600 shrink-0" />}
                      {autoSaveStatus === 'saved' && <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />}
                      {autoSaveStatus === 'error' && <AlertCircle size={14} className="text-rose-600 shrink-0" />}
                      <span>{autoSaveHint || 'Perubahan valid tersimpan otomatis'}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={14} className="text-emerald-600 shrink-0" />
                      <span>Draf formulir warga tersimpan otomatis</span>
                    </>
                  )}
                </div>
                <div className="flex gap-3 w-full sm:w-auto justify-end">
                  <button 
                    onClick={closeWargaModal}
                    disabled={saving}
                    className="px-6 py-2.5 rounded-lg border border-slate-200 text-slate-600 font-bold uppercase tracking-widest text-[10px] hover:bg-slate-100 transition-colors disabled:opacity-50"
                  >
                    {selectedWarga ? 'Tutup' : 'Batal'}
                  </button>
                  <button 
                    onClick={handleSave}
                    disabled={saving}
                    className="px-10 py-2.5 rounded-lg bg-brand-primary text-white font-bold uppercase tracking-widest text-[10px] hover:bg-brand-hover transition-all shadow-lg shadow-brand-primary/20 flex items-center gap-2 disabled:opacity-50"
                  >
                    {saving && <Loader2 size={14} className="animate-spin" />}
                    {selectedWarga ? 'Update' : 'Simpan'} Data
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Konfirmasi & Preview Import Excel */}
      <AnimatePresence>
        {isImportModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl max-w-2xl w-full overflow-hidden shadow-2xl border border-slate-200 flex flex-col max-h-[90vh]"
            >
              {/* State 1: Success */}
              {importSuccessResult ? (
                <div className="p-8 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center shadow-inner">
                    <Check size={32} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-black text-slate-800">
                      Import Data Berhasil!
                    </h3>
                    <p className="text-sm font-semibold text-emerald-700">
                      {importSuccessResult.message}
                    </p>
                    <p className="text-xs text-slate-400 pt-1">
                      Data warga telah tersimpan di sistem dan dapat dilihat langsung pada daftar.
                    </p>
                  </div>
                  <div className="pt-4">
                    <button
                      type="button"
                      onClick={() => {
                        setIsImportModalOpen(false);
                        setImportSuccessResult(null);
                        setImportPreview(null);
                      }}
                      className="w-full py-3 px-6 rounded-xl bg-brand-primary text-white font-bold text-xs uppercase tracking-wider hover:bg-brand-hover transition-colors shadow-lg shadow-brand-primary/20"
                    >
                      Selesai &amp; Lihat Data Warga
                    </button>
                  </div>
                </div>
              ) : importErrorMessage ? (
                /* State 2: Error */
                <div className="p-8 text-center space-y-4">
                  <div className="w-16 h-16 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shadow-inner">
                    <AlertTriangle size={32} />
                  </div>
                  <div className="space-y-1">
                    <h3 className="text-lg font-black text-slate-800">
                      Gagal Membaca File Excel
                    </h3>
                    <p className="text-xs text-rose-600 bg-rose-50 p-3 rounded-xl border border-rose-200 text-left">
                      {importErrorMessage}
                    </p>
                    <p className="text-xs text-slate-500 pt-1">
                      Pastikan Anda menggunakan Template Excel yang telah disediakan untuk memastikan kecocokan kolom.
                    </p>
                  </div>
                  <div className="pt-4 flex items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setIsImportModalOpen(false);
                        setImportErrorMessage(null);
                      }}
                      className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 transition-colors"
                    >
                      Tutup
                    </button>
                  </div>
                </div>
              ) : importPreview ? (
                /* State 3: Preview and Confirmation */
                <>
                  <div className="p-5 border-b border-slate-100 flex items-center justify-between bg-slate-50/50">
                    <div className="flex items-center gap-2.5">
                      <div className="p-2 bg-emerald-100 text-emerald-700 rounded-lg">
                        <FileSpreadsheet size={20} />
                      </div>
                      <div>
                        <h3 className="text-base font-bold text-slate-800">
                          Konfirmasi Import Data Warga
                        </h3>
                        <p className="text-xs text-slate-400 font-medium truncate max-w-xs sm:max-w-md">
                          File: {importPreview.fileName}
                        </p>
                      </div>
                    </div>
                    <button
                      onClick={() => {
                        setIsImportModalOpen(false);
                        setImportPreview(null);
                      }}
                      className="p-1.5 text-slate-400 hover:text-slate-600 rounded-lg hover:bg-slate-100 transition-colors"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {/* Summary Bar */}
                  <div className="p-4 bg-emerald-50/60 border-b border-emerald-100/80 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-emerald-800">Total Terdeteksi:</span>
                      <span className="px-2.5 py-0.5 bg-emerald-600 text-white rounded-full font-bold">
                        {importPreview.items.length} Jiwa Warga
                      </span>
                      <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 border border-emerald-300 rounded-full font-bold">
                        {importPreview.totalKK} Kartu Keluarga (KK)
                      </span>
                    </div>
                    <span className="text-emerald-700 font-medium text-[11px]">
                      Status: Asli / Aktif
                    </span>
                  </div>
                  {importSkippedCount > 0 && (
                    <div className="px-4 py-2.5 bg-amber-50 border-b border-amber-200 text-amber-800 text-xs space-y-1">
                      <div className="font-semibold flex items-center gap-2">
                        <AlertTriangle size={14} className="text-amber-600 shrink-0" />
                        <span>{importSkippedCount} baris dilewati otomatis karena tidak memenuhi format data warga.</span>
                      </div>
                      {importSkipReasons.length > 0 && (
                        <ul className="list-disc list-inside text-[11px] text-amber-900/90 pl-5 space-y-0.5">
                          {importSkipReasons.slice(0, 5).map((reason, rIdx) => (
                            <li key={rIdx}>{reason}</li>
                          ))}
                          {importSkipReasons.length > 5 && (
                            <li className="italic">...dan {importSkipReasons.length - 5} baris lainnya</li>
                          )}
                        </ul>
                      )}
                    </div>
                  )}

                  {/* Table Preview */}
                  <div className="p-4 overflow-y-auto flex-1 max-h-72">
                    <p className="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-2">
                      Pratinjau Data (Maks. 5 baris pertama):
                    </p>
                    <div className="border border-slate-200 rounded-lg overflow-hidden">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-slate-100 text-slate-600 font-bold border-b border-slate-200">
                          <tr>
                            <th className="py-2 px-3">No. KK</th>
                            <th className="py-2 px-3">NIK</th>
                            <th className="py-2 px-3">Nama Lengkap</th>
                            <th className="py-2 px-3">L/P</th>
                            <th className="py-2 px-3">Hubungan</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100 font-medium text-slate-700">
                          {importPreview.items.slice(0, 5).map((item, idx) => (
                            <tr key={idx} className="hover:bg-slate-50">
                              <td className="py-2 px-3 font-mono text-[11px] text-slate-500">{item.NOMOR_KK || '-'}</td>
                              <td className="py-2 px-3 font-mono text-[11px] font-bold text-slate-800">{item.NIK || '-'}</td>
                              <td className="py-2 px-3 font-bold text-slate-900">{item.NAMA_LENGKAP}</td>
                              <td className="py-2 px-3">{item.JENIS_KELAMIN === 'Perempuan' ? 'P' : 'L'}</td>
                              <td className="py-2 px-3 text-slate-600">{item.HUBUNGAN_KELUARGA || 'Anggota'}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    {importPreview.items.length > 5 && (
                      <p className="text-center text-xs text-slate-400 italic mt-2">
                        ... dan {importPreview.items.length - 5} data warga lainnya siap dimasukkan ke sistem.
                      </p>
                    )}
                  </div>

                  {/* Modal Footer */}
                  <div className="p-4 border-t border-slate-100 bg-slate-50 flex items-center justify-end gap-2.5">
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={() => {
                        setIsImportModalOpen(false);
                        setImportPreview(null);
                      }}
                      className="py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 transition-colors disabled:opacity-50"
                    >
                      Batal
                    </button>
                    <button
                      type="button"
                      disabled={isImporting}
                      onClick={executeImport}
                      className="py-2.5 px-5 rounded-xl bg-emerald-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-emerald-700 transition-colors shadow-lg shadow-emerald-600/20 flex items-center gap-2 disabled:opacity-50"
                    >
                      {isImporting ? (
                        <>
                          <Loader2 size={16} className="animate-spin" />
                          <span>{importProgress || 'Mengimpor Data...'}</span>
                        </>
                      ) : (
                        <>
                          <FileUp size={16} />
                          <span>Import Sekarang ({importPreview.items.length} Data)</span>
                        </>
                      )}
                    </button>
                  </div>
                </>
              ) : null}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Konfirmasi Reset Database Warga */}
      <AnimatePresence>
        {isResetModalOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-rose-100"
            >
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shadow-inner">
                  <AlertTriangle size={28} />
                </div>
                
                <div className="space-y-2">
                  <h3 className="text-base font-black text-slate-800">
                    Konfirmasi Reset Database Warga
                  </h3>
                  <div className="p-3 bg-rose-50 border border-rose-200 rounded-xl">
                    <p className="text-sm font-bold text-rose-800">
                      Apa Anda Yakin untuk Menghapus/Mereset Database Warga?
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed pt-1">
                    Seluruh data warga dan Kartu Keluarga yang tersimpan di sistem akan dihapus bersih secara permanen. Tindakan ini tidak dapat dibatalkan.
                  </p>
                </div>

                <div className="pt-4 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => setIsResetModalOpen(false)}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 transition-colors disabled:opacity-50"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={executeResetData}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-rose-700 transition-colors shadow-lg shadow-rose-200 flex items-center justify-center gap-1.5 disabled:opacity-50"
                  >
                    {loading ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                    <span>Ya, Hapus/Reset</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* CONFIRMATION MODAL: HAPUS DATA WARGA SATU PER SATU */}
      <AnimatePresence>
        {isDeleteModalOpen && wargaToDelete && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl max-w-md w-full overflow-hidden shadow-2xl border border-rose-100"
            >
              <div className="p-6 text-center space-y-4">
                <div className="w-14 h-14 mx-auto rounded-full bg-rose-100 text-rose-600 flex items-center justify-center shadow-inner">
                  <Trash2 size={26} />
                </div>
                
                <div className="space-y-2">
                  <h3 className="text-base font-black text-slate-800">
                    Konfirmasi Hapus Data Warga
                  </h3>
                  <div className="p-3.5 bg-rose-50 border border-rose-200 rounded-xl text-left space-y-1">
                    <p className="text-xs font-black text-rose-900">
                      {wargaToDelete.NAMA_LENGKAP}
                    </p>
                    <p className="text-[11px] text-rose-700">
                      NIK: <span className="font-mono font-bold">{wargaToDelete.NIK || '-'}</span> • No. KK: <span className="font-mono">{wargaToDelete.NOMOR_KK || '-'}</span>
                    </p>
                    <p className="text-[11px] text-rose-700">
                      Hubungan: <span className="font-bold">{wargaToDelete.HUBUNGAN_KELUARGA || 'Anggota'}</span> • RT/RW: {wargaToDelete.RT || '-'}/{wargaToDelete.RW || '-'}
                    </p>
                  </div>
                  <p className="text-xs text-slate-500 leading-relaxed pt-1">
                    Apakah Anda yakin ingin menghapus data warga ini? Data yang dihapus tidak akan tampil lagi di daftar kependudukan RT.
                  </p>
                </div>

                <div className="pt-2 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    disabled={deletingWarga}
                    onClick={() => {
                      setIsDeleteModalOpen(false);
                      setWargaToDelete(null);
                    }}
                    className="flex-1 py-2.5 px-4 rounded-xl border border-slate-200 text-slate-700 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    Batal
                  </button>
                  <button
                    type="button"
                    disabled={deletingWarga}
                    onClick={handleConfirmDelete}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-rose-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-rose-700 transition-colors shadow-lg shadow-rose-200 flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    {deletingWarga ? <Loader2 size={15} className="animate-spin" /> : <Trash2 size={15} />}
                    <span>Hapus Data</span>
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      <KKExtractModal
        isOpen={isKKExtractModalOpen}
        onClose={() => setIsKKExtractModalOpen(false)}
        existingNiks={existingNiks}
        defaultRt={settings?.RT}
        defaultRw={settings?.RW}
        defaultDesa={settings?.KELURAHAN_DESA}
        defaultKecamatan={settings?.KECAMATAN}
        defaultKabupaten={settings?.KABUPATEN_KOTA}
        defaultProvinsi={settings?.PROVINSI}
        onNotify={showToast}
        onSaved={(count, message) => {
          setIsKKExtractModalOpen(false);
          showToast('success', message || `Berhasil menambahkan ${count} data warga dari Kartu Keluarga.`);
          loadWarga();
        }}
      />
    </div>
  );
}

function FormField({ label, icon: Icon, type = "text", value, name, onChange, onBlur, maxLength, placeholder, error }: any) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">{label}</label>
      <div className="relative">
        <Icon className={cn("absolute left-3 top-1/2 -translate-y-1/2", error ? "text-red-400" : "text-slate-400")} size={16} />
        <input 
          name={name}
          type={type}
          maxLength={maxLength}
          placeholder={placeholder}
          className={cn(
            "w-full pl-10 pr-4 py-2.5 bg-slate-50 border rounded-lg outline-none transition-all text-sm font-bold",
            error ? "border-red-300 focus:ring-red-500 text-red-900 bg-red-50/30" : "border-slate-200 focus:ring-brand-primary text-slate-800"
          )}
          value={value || ''}
          onChange={onChange}
          onBlur={onBlur}
        />
      </div>
      {error && <p className="text-[9px] font-bold text-red-500 uppercase tracking-widest ml-1">{error}</p>}
    </div>
  );
}

function FormSelect({ label, icon: Icon, options, value, name, onChange }: any) {
  return (
    <div className="space-y-1.5">
      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-widest ml-1">{label}</label>
      <div className="relative">
        <Icon className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
        <select 
          name={name}
          className="w-full pl-10 pr-4 py-2.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-brand-primary text-sm font-bold text-slate-800 transition-all appearance-none"
          value={value || ''}
          onChange={onChange}
        >
          <option value="">Pilih {label}</option>
          {options.map((opt: string) => (
            <option key={opt} value={opt}>{opt}</option>
          ))}
        </select>
      </div>
    </div>
  );
}

