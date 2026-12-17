import React, { useState, useEffect, useRef, useMemo } from 'react';
import { 
  PlusSquare, 
  ArrowUpCircle, 
  ArrowDownCircle, 
  Download, 
  Search,
  Filter,
  TrendingUp,
  CreditCard,
  History,
  Loader2,
  X,
  FileUp,
  FileSpreadsheet,
  FileText,
  Send,
  MessageSquare,
  CheckCircle2,
  ExternalLink,
  Smartphone,
  Laptop,
  Check,
  AlertCircle,
  CheckSquare,
  Calendar,
  Save,
  Info,
  Trash2
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { api } from '../services/api';
import { Keuangan, Warga, User, Setting } from '../types';
import { formatCurrency, formatDate, getLocalDateYMD, cn } from '../lib/utils';
import * as XLSX from 'xlsx';
import { parseTransaksiRows, getLastCsvImportStats } from '../utils/csvHelper';
import { exportKeuanganToExcel, exportKeuanganToPdf } from '../utils/exportHelper';
import { openWhatsAppWeb, formatPhoneDisplay, isMobileOrTablet, getWhatsAppTargetLabel } from '../utils/phoneHelper';
import { renderWhatsAppPersonalGreeting, getTimeBasedGreeting } from '../utils/whatsappGreeting';

const MONTH_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
const MONTH_LONG = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
];

const DEFAULT_TARIF_IURAN: Record<string, number> = {
  'Iuran Dansos': 10000,
  'Iuran Sampah': 25000,
  'Jimpitan Ronda': 15000,
  'Iuran Bulanan': 40000,
  'Iuran Keamanan': 20000,
};

function formatCompactRupiah(amount: number): string {
  if (!amount || amount <= 0) return '0';
  if (amount >= 1000000) {
    const jt = amount / 1000000;
    return `${Number.isInteger(jt) ? jt : jt.toFixed(1)}jt`;
  }
  if (amount >= 1000) {
    const rb = amount / 1000;
    return `${Number.isInteger(rb) ? rb : rb.toFixed(1)}rb`;
  }
  return String(amount);
}

export default function KeuanganPage({ user }: { user: User }) {
  const canEdit = ['admin', 'ketua', 'bendahara'].includes(user.ROLE);
  const canImportFinance = ['admin', 'bendahara'].includes(user.ROLE);
  const [transactions, setTransactions] = useState<Keuangan[]>([]);
  const [warga, setWarga] = useState<Warga[]>([]);
  const [allWarga, setAllWarga] = useState<Warga[]>([]);
  const [settings, setSettings] = useState<Setting | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [importing, setImporting] = useState(false);
  const [confirmOverdraft, setConfirmOverdraft] = useState(false);
  const [isModalOpen, setIsModalOpen] = useState(false);
  const [inputMode, setInputMode] = useState<'manual' | 'checklist'>('manual');
  const [isReminderModalOpen, setIsReminderModalOpen] = useState(false);
  const [reminderTarget, setReminderTarget] = useState('');
  const [reminderCustomMessage, setReminderCustomMessage] = useState('');
  const [reminderSending, setReminderSending] = useState(false);
  const [sentViaWebIds, setSentViaWebIds] = useState<Set<string>>(new Set());
  const [searchTerm, setSearchTerm] = useState('');
  const [jenisFilter, setJenisFilter] = useState<'Semua' | 'Pemasukan' | 'Pengeluaran'>('Semua');
  const [toastMsg, setToastMsg] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [pendingImportItems, setPendingImportItems] = useState<any[] | null>(null);
  const [importSkippedCount, setImportSkippedCount] = useState(0);
  const [importSkipReasons, setImportSkipReasons] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const showToast = (type: 'success' | 'error', text: string) => {
    setToastMsg({ type, text });
    setTimeout(() => {
      setToastMsg(prev => (prev?.text === text ? null : prev));
    }, 5000);
  };

  // Date Filter State (Asia/Jakarta local date)
  const now = new Date();
  const currentYear = now.getFullYear();
  const firstDay = getLocalDateYMD(new Date(now.getFullYear(), now.getMonth(), 1));
  const lastDay = getLocalDateYMD(now);
  
  const [filter, setFilter] = useState({
    startDate: firstDay,
    endDate: lastDay
  });
  
  const [formData, setFormData] = useState({
    TANGGAL: lastDay,
    URAIAN: '',
    JENIS: 'Pemasukan' as 'Pemasukan' | 'Pengeluaran',
    KATEGORI_PEMASUKAN: 'Iuran Bulanan',
    NOMINAL: 0,
    PEMBAYAR: '',
    IS_MANUAL_PEMBAYAR: false,
    IS_SETOR_BANK: false,
  });

  // Checklist Bulanan State
  const [tarifIuran, setTarifIuran] = useState<Record<string, number>>(DEFAULT_TARIF_IURAN);
  const [checklistKategori, setChecklistKategori] = useState<string>('Iuran Dansos');
  const [customChecklistKategori, setCustomChecklistKategori] = useState<string>('');
  const [checklistYear, setChecklistYear] = useState<number>(currentYear);
  const [checklistDate, setChecklistDate] = useState<string>(lastDay);
  const [checklistNominal, setChecklistNominal] = useState<number>(DEFAULT_TARIF_IURAN['Iuran Dansos']);
  const [checklistSearch, setChecklistSearch] = useState<string>('');
  const [savingTarif, setSavingTarif] = useState(false);
  const [tarifAutoSave, setTarifAutoSave] = useState<'idle' | 'saving' | 'saved' | 'error'>('idle');
  const [savingCells, setSavingCells] = useState<Record<string, boolean>>({});
  const [checklistNotice, setChecklistNotice] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [hasDraftSaved, setHasDraftSaved] = useState(false);
  const [pendingUncheckTx, setPendingUncheckTx] = useState<{
    tx: Keuangan;
    kkName: string;
    monthLabel: string;
    kategori: string;
  } | null>(null);
  const [unchecking, setUnchecking] = useState(false);

  const [errors, setErrors] = useState<Record<string, string>>({});

  const [stats, setStats] = useState({
    totalMasuk: 0,
    totalKeluar: 0,
    saldo: 0,
    saldoBank: 0
  });

  useEffect(() => {
    try {
      const savedDraft = localStorage.getItem('rt_draft_keuangan_new');
      if (savedDraft) {
        const parsed = JSON.parse(savedDraft);
        if (parsed && typeof parsed === 'object') {
          setFormData(prev => ({ ...prev, ...parsed }));
          setHasDraftSaved(true);
        }
      }
    } catch {}
    loadKeuangan();
    loadWarga();
  }, []);

  useEffect(() => {
    if (!isModalOpen || inputMode !== 'manual') return;
    const timer = setTimeout(() => {
      try {
        localStorage.setItem('rt_draft_keuangan_new', JSON.stringify(formData));
        setHasDraftSaved(true);
      } catch {}
    }, 350);
    return () => clearTimeout(timer);
  }, [formData, isModalOpen, inputMode]);

  async function loadKeuangan(silent = false) {
    if (!silent) setLoading(true);
    setLoadError(null);
    try {
      const [data, settingRes] = await Promise.all([
        api.fetch('getKeuangan'),
        api.fetch('getSettings').catch(() => [])
      ]);
      if (Array.isArray(settingRes) && settingRes.length > 0) {
        const s = settingRes[0];
        setSettings(s);
        if (s?.TARIF_IURAN && typeof s.TARIF_IURAN === 'object') {
          const merged = { ...DEFAULT_TARIF_IURAN, ...s.TARIF_IURAN };
          setTarifIuran(merged);
          setChecklistNominal(prev => {
            const k = checklistKategori === '__CUSTOM__' ? customChecklistKategori.trim() : checklistKategori;
            return merged[k] !== undefined ? Number(merged[k]) : prev;
          });
        }
      }
      const rawTransactions = Array.isArray(data) ? data : [];
      
      let tunai = 0;
      let bank = 0;
      let totalMasuk = 0;
      let totalKeluar = 0;

      // Sort by date to calculate cumulative balance correctly
      const sortedTransactions = [...rawTransactions].sort((a, b) => new Date(a.TANGGAL).getTime() - new Date(b.TANGGAL).getTime());

      const transactionList = sortedTransactions.map((item: any) => {
        const p = parseFloat(item.PENERIMAAN) || 0;
        const e = parseFloat(item.PENGELUARAN) || 0;
        const uraian = (item.URAIAN || '').trim().toLowerCase();
        const isSetorBank = item.MUTASI_TYPE === 'setor_bank' || uraian.startsWith('setor bank') || uraian === 'setor ke bank';
        const isTarikBank = item.MUTASI_TYPE === 'tarik_bank' || uraian.startsWith('tarik bank') || uraian === 'tarik dari bank';

        if (isSetorBank) {
          const nominal = e || p;
          tunai -= nominal;
          bank += nominal;
        } else if (isTarikBank) {
          const nominal = p || e;
          bank -= nominal;
          tunai += nominal;
        } else {
          totalMasuk += p;
          totalKeluar += e;
          tunai += p;
          tunai -= e;
        }

        return {
          ...item,
          SALDO_TUNAI_CUMULATIVE: tunai,
          SALDO_BANK_CUMULATIVE: bank
        };
      });

      // Show newest first in UI
      setTransactions([...transactionList].reverse());
      
      setStats({
        totalMasuk,
        totalKeluar,
        saldo: tunai,
        saldoBank: bank
      });
    } catch (err: any) {
      console.error(err);
      const errText = err?.message || 'Gagal memuat data transaksi keuangan.';
      setLoadError(errText);
      showToast('error', errText);
    } finally {
      setLoading(false);
    }
  }

  async function loadWarga() {
    try {
      const result = await api.fetch('getWarga');
      const wargaList = Array.isArray(result) ? result : [];
      setAllWarga(wargaList);
      const kkMap = new Map<string, Warga>();
      wargaList.forEach((w: Warga) => {
        const kk = String(w.NOMOR_KK || w.ID_WARGA || '').trim();
        if (!kk) return;
        const existing = kkMap.get(kk);
        const isKepala = String(w.HUBUNGAN_KELUARGA || '').toLowerCase().includes('kepala');
        if (!existing || isKepala) {
          kkMap.set(kk, w);
        }
      });
      setWarga(Array.from(kkMap.values()));
    } catch (err) {
      console.error(err);
    }
  }

  const isDateRangeInvalid = Boolean(filter.startDate && filter.endDate && filter.startDate > filter.endDate);

  const filteredTransactions = transactions.filter(t => {
    const tDate = t.TANGGAL.split('T')[0];
    const matchesDate = !isDateRangeInvalid &&
      (!filter.startDate || tDate >= filter.startDate) &&
      (!filter.endDate || tDate <= filter.endDate);
    const q = searchTerm.toLowerCase();
    const matchesSearch = !searchTerm ||
      (t.URAIAN || '').toLowerCase().includes(q) ||
      (t.PEMBAYAR || '').toLowerCase().includes(q);
    const matchesJenis = jenisFilter === 'Semua' || t.JENIS === jenisFilter;
    return matchesDate && matchesSearch && matchesJenis;
  });

  // Memoized target list for reminder
  const reminderRecipientList = React.useMemo(() => {
    if (!reminderTarget) return [];
    if (reminderTarget === 'ALL_WHATSAPP') {
      return allWarga.filter(w => !!w.HP_WHATSAPP);
    }
    if (reminderTarget === 'ALL_KK_WHATSAPP') {
      const kkMap = new Map<string, Warga>();
      allWarga.forEach(w => {
        const kk = w.NOMOR_KK || w.ID_WARGA;
        const hasPhone = !!w.HP_WHATSAPP;
        if (!kkMap.has(kk) && hasPhone) {
          kkMap.set(kk, w);
        } else if (kkMap.has(kk) && hasPhone && w.HUBUNGAN_KELUARGA === 'Kepala Keluarga') {
          kkMap.set(kk, w);
        }
      });
      return Array.from(kkMap.values());
    }
    const single = allWarga.find(w => w.ID_WARGA === reminderTarget || w.NOMOR_KK === reminderTarget);
    return single ? [single] : [];
  }, [reminderTarget, allWarga]);

  const getReminderMessage = (namaWarga: string) => {
    const baseTarif = Number(settings?.TARIF_IURAN?.['Iuran Bulanan'] || tarifIuran['Iuran Bulanan'] || 40000);
    const nominalIuran = formatCurrency(baseTarif);
    const rtLabel = settings?.RT || '004';
    const rwLabel = settings?.RW || '003';
    const rekeningInfo = settings?.REKENING_RT || 'Silakan konfirmasi rekening kas RT ke Bendahara';
    const bendaharaInfo = settings?.BENDAHARA ? `Bendahara RT (${settings.BENDAHARA})` : 'Bendahara RT';
    const sapaanWaktu =
      settings?.WA_AUTO_GREETING_ENABLED === false ? 'Halo' : getTimeBasedGreeting(settings);
    const greetingLine = renderWhatsAppPersonalGreeting(settings, namaWarga);
    let currentMonth = '';
    try {
      currentMonth = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());
    } catch {
      currentMonth = 'Bulan Ini';
    }

    const defaultMsg = `📢 *PENGINGAT IURAN KAS & SAMPAH RT ${rtLabel} / RW ${rwLabel}*\n\n` +
                       `${greetingLine}\n` +
                       `Kami menginformasikan pembayaran iuran bulanan RT periode *${currentMonth}* sebesar *${nominalIuran}*.\n\n` +
                       `Pembayaran dapat ditransfer ke rekening RT:\n` +
                       `*Rekening Kas RT:* ${rekeningInfo}\n\n` +
                       `Atau dibayarkan langsung kepada ${bendaharaInfo}.\n` +
                       `_Abaikan pesan ini apabila Bapak/Ibu telah melakukan pembayaran. Terima kasih atas partisipasinya._`;

    return reminderCustomMessage.trim()
      ? reminderCustomMessage
          .replace(/{sapaan_waktu}/gi, () => sapaanWaktu)
          .replace(/{sapaan}/gi, () => sapaanWaktu)
          .replace(/{nama_warga}/gi, () => namaWarga)
          .replace(/{nama}/gi, () => namaWarga)
          .replace(/{bulan}/gi, () => currentMonth)
          .replace(/{nominal}/gi, () => nominalIuran)
          .replace(/{rt}/gi, () => rtLabel)
          .replace(/{rw}/gi, () => rwLabel)
          .replace(/{rekening_rt}/gi, () => rekeningInfo)
          .replace(/{rekening}/gi, () => rekeningInfo)
      : defaultMsg;
  };

  // Handler kirim WA via WA Web (Komputer/Laptop) atau Aplikasi WhatsApp (Mobile/Tablet)
  const handleSendReminderViaWeb = (targetResident?: Warga) => {
    let resident = targetResident;
    if (!resident) {
      resident = allWarga.find(w => w.ID_WARGA === reminderTarget || w.NOMOR_KK === reminderTarget);
    }

    if (!resident || !resident.HP_WHATSAPP) {
      showToast('error', 'Pilih warga yang memiliki nomor WhatsApp terdaftar.');
      return;
    }

    const text = getReminderMessage(resident.NAMA_LENGKAP);
    openWhatsAppWeb(resident.HP_WHATSAPP, text);

    const id = String(resident.ID_WARGA || resident.NOMOR_KK || resident.NIK);
    if (id) {
      setSentViaWebIds(prev => new Set(prev).add(id));
    }
  };

  // Handler kirim bukti penerimaan transaksi via WA Web / App
  const handleSendReceiptWA = (t: any) => {
    const rawPembayar = String(t.PEMBAYAR || '').trim().toLowerCase();
    const rawUraian = String(t.URAIAN || '').trim().toLowerCase();
    const pool = allWarga.length > 0 ? allWarga : warga;

    let match = rawPembayar
      ? pool.find(w => (w.NAMA_LENGKAP || '').trim().toLowerCase() === rawPembayar)
      : undefined;

    if (!match && t.NO_KK) {
      match = pool.find(w => String(w.NOMOR_KK || '').trim() === String(t.NO_KK).trim() && !!w.HP_WHATSAPP);
    }

    if (!match) {
      match = pool.find(w => {
        const nama = (w.NAMA_LENGKAP || '').trim().toLowerCase();
        return (rawPembayar && nama && (nama.includes(rawPembayar) || rawPembayar.includes(nama))) ||
               (rawUraian && nama.length > 3 && rawUraian.includes(nama));
      });
    }

    let phone = match?.HP_WHATSAPP || '';
    if (!phone && match?.NOMOR_KK) {
      const sameKkWithPhone = pool.find(w => w.NOMOR_KK === match?.NOMOR_KK && !!w.HP_WHATSAPP);
      if (sameKkWithPhone) {
        phone = sameKkWithPhone.HP_WHATSAPP || '';
      }
    }

    if (!phone) {
      showToast('error', 'Nomor WhatsApp pembayar tidak ditemukan atau belum terdaftar di data warga.');
      return;
    }
    const nama = match?.NAMA_LENGKAP || t.PEMBAYAR || 'Bapak/Ibu Warga';

    const text = `📢 *BUKTI PENERIMAAN KAS RT ${settings?.RT || '04'} / RW ${settings?.RW || '03'}*\n\n` +
                 `Kepada Yth. Bapak/Ibu *${nama}*,\n` +
                 `Terima kasih, transaksi pembayaran telah tercatat dalam kas RT:\n\n` +
                 `• *Uraian:* ${t.URAIAN}\n` +
                 `• *Penerimaan:* ${formatCurrency(t.PENERIMAAN)}\n` +
                 `• *Tanggal:* ${formatDate(t.TANGGAL)}\n` +
                 `• *Status:* Lunas / Tercatat Resmi\n\n` +
                 `_Terima kasih atas partisipasi dan kerjasamanya._\n` +
                 `*Bendahara RT*`;

    openWhatsAppWeb(phone, text);
  };

  const handleSendReminderWA = async () => {
    if (!reminderTarget) {
      showToast('error', 'Pilih warga penerima pengingat iuran.');
      return;
    }

    setReminderSending(true);
    try {
      const baseTarif = Number(settings?.TARIF_IURAN?.['Iuran Bulanan'] || tarifIuran['Iuran Bulanan'] || 40000);
      const nominalIuran = formatCurrency(baseTarif);
      const currentMonth = new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric' }).format(new Date());

      if (reminderTarget === 'ALL_WHATSAPP' || reminderTarget === 'ALL_KK_WHATSAPP') {
        let targetsToSend: Warga[] = [];
        if (reminderTarget === 'ALL_KK_WHATSAPP') {
          const kkMap = new Map<string, Warga>();
          allWarga.forEach(w => {
            const kk = w.NOMOR_KK || w.ID_WARGA;
            const hasPhone = !!w.HP_WHATSAPP;
            if (!kkMap.has(kk) && hasPhone) {
              kkMap.set(kk, w);
            } else if (kkMap.has(kk) && hasPhone && w.HUBUNGAN_KELUARGA === 'Kepala Keluarga') {
              kkMap.set(kk, w);
            }
          });
          targetsToSend = Array.from(kkMap.values());
        } else {
          targetsToSend = allWarga.filter(w => !!w.HP_WHATSAPP);
        }

        if (targetsToSend.length === 0) {
          showToast('error', 'Tidak ada warga dengan nomor WhatsApp yang valid.');
          return;
        }

        const res = await api.fetch('kirimPengingatIuran', {
          targets: targetsToSend.map(w => ({
            HP_WHATSAPP: w.HP_WHATSAPP,
            NAMA_LENGKAP: w.NAMA_LENGKAP
          })),
          message: reminderCustomMessage.trim() || undefined,
          bulan: currentMonth,
          nominal: nominalIuran
        });

        if (res.success) {
          showToast('success', `Pengingat iuran berhasil dijadwalkan untuk ${targetsToSend.length} warga via WhatsApp Fonnte!`);
          setIsReminderModalOpen(false);
          setReminderCustomMessage('');
        } else {
          showToast('error', `Gagal mengirim pengingat: ${res.message || 'Periksa token Fonnte'}`);
        }
        return;
      }

      const selectedResident = allWarga.find(w => w.ID_WARGA === reminderTarget || w.NOMOR_KK === reminderTarget);
      if (!selectedResident || !selectedResident.HP_WHATSAPP) {
        showToast('error', 'Warga yang dipilih tidak memiliki nomor WhatsApp yang terdaftar.');
        return;
      }

      const nama = selectedResident.NAMA_LENGKAP;
      const finalMsg = getReminderMessage(nama);

      const res = await api.sendFonnteNotification({
        target: selectedResident.HP_WHATSAPP,
        message: finalMsg
      });

      if (res.success) {
        showToast('success', `Pengingat iuran berhasil dikirim ke WhatsApp ${selectedResident.HP_WHATSAPP} (${nama})!`);
        setIsReminderModalOpen(false);
        setReminderCustomMessage('');
      } else {
        showToast('error', `Gagal mengirim WhatsApp: ${res.message || res.error || 'Periksa token Fonnte'}`);
      }
    } catch (err: any) {
      showToast('error', `Terjadi kesalahan: ${err.message}`);
    } finally {
      setReminderSending(false);
    }
  };

  const validateField = (name: string, value: any) => {
    let error = '';
    if (name === 'NOMINAL') {
      if (!value || parseFloat(value) <= 0) error = 'Nominal harus lebih dari 0';
    } else if (name === 'URAIAN' && formData.JENIS === 'Pengeluaran') {
      if (!value) error = 'Uraian pengeluaran wajib diisi';
    } else if (name === 'TANGGAL') {
      if (!value) error = 'Tanggal wajib diisi';
    }
    
    setErrors(prev => ({ ...prev, [name]: error }));
    return error;
  };

  const updateFormData = (updates: Partial<typeof formData>) => {
    const newData = { ...formData, ...updates };
    setFormData(newData);
    setConfirmOverdraft(false);
    
    // Validate triggered field if any
    Object.keys(updates).forEach(key => {
      validateField(key, (newData as any)[key]);
    });
  };

  const isExceedingCash =
    formData.JENIS === 'Pengeluaran' &&
    !formData.IS_SETOR_BANK &&
    Number(formData.NOMINAL) > stats.saldo;

  const handleSave = async () => {
    if (!canEdit) {
      showToast('error', 'Anda tidak memiliki izin untuk menambah transaksi keuangan.');
      return;
    }
    const e1 = validateField('NOMINAL', formData.NOMINAL);
    const e2 = validateField('URAIAN', formData.URAIAN);
    const e3 = validateField('TANGGAL', formData.TANGGAL);

    if (e1 || e2 || e3 || !(Number(formData.NOMINAL) > 0)) {
      showToast('error', 'Mohon lengkapi data transaksi dengan benar (nominal harus lebih dari 0).');
      return;
    }

    const isSetorBank = formData.JENIS === 'Pengeluaran' && (formData.IS_SETOR_BANK || formData.URAIAN.trim().toLowerCase().startsWith('setor bank'));
    const numericNominal = Number(formData.NOMINAL);

    if (formData.JENIS === 'Pengeluaran' && !isSetorBank && numericNominal > stats.saldo && !confirmOverdraft) {
      setConfirmOverdraft(true);
      showToast('error', 'Nominal pengeluaran melebihi saldo kas tunai saat ini. Klik Simpan sekali lagi untuk konfirmasi.');
      return;
    }

    setSaving(true);
    try {
      const payload: any = {
        TANGGAL: formData.TANGGAL,
        URAIAN: formData.JENIS === 'Pemasukan' 
          ? `${formData.KATEGORI_PEMASUKAN}${formData.PEMBAYAR ? ' - ' + formData.PEMBAYAR : ''}` 
          : formData.URAIAN,
        JENIS: formData.JENIS === 'Pengeluaran' || isSetorBank ? 'Pengeluaran' : 'Pemasukan',
        PENERIMAAN: formData.JENIS === 'Pemasukan' && !isSetorBank ? numericNominal : 0,
        PENGELUARAN: formData.JENIS === 'Pengeluaran' || isSetorBank ? numericNominal : 0,
        TIPE_PEMBAYAR: formData.JENIS === 'Pemasukan' ? (formData.IS_MANUAL_PEMBAYAR ? 'Manual' : 'KK') : 'Umum',
        PEMBAYAR: formData.PEMBAYAR,
        ...(isSetorBank ? { MUTASI_TYPE: 'setor_bank' } : {})
      };

      const res: any = await api.fetch('tambahKeuangan', { data: payload });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan transaksi');
      }
      setConfirmOverdraft(false);
      setIsModalOpen(false);
      try {
        localStorage.removeItem('rt_draft_keuangan_new');
      } catch {}
      setHasDraftSaved(false);
      showToast('success', 'Transaksi keuangan berhasil disimpan.');
      loadKeuangan();
      setFormData({
        TANGGAL: getLocalDateYMD(),
        URAIAN: '',
        JENIS: 'Pemasukan',
        KATEGORI_PEMASUKAN: 'Iuran Bulanan',
        NOMINAL: 0,
        PEMBAYAR: '',
        IS_MANUAL_PEMBAYAR: false,
        IS_SETOR_BANK: false
      });
    } catch (err: any) {
      showToast('error', 'Gagal menyimpan transaksi: ' + (err.message || 'Periksa koneksi'));
      console.error(err);
    } finally {
      setSaving(false);
    }
  };

  // Checklist Helpers & Handlers
  const availableChecklistCategories = useMemo(() => {
    const keys = new Set<string>([
      'Iuran Dansos',
      'Iuran Sampah',
      'Jimpitan Ronda',
      'Iuran Bulanan',
      'Iuran Keamanan',
      ...Object.keys(tarifIuran || {})
    ]);
    return Array.from(keys);
  }, [tarifIuran]);

  const effectiveChecklistKategori = useMemo(() => {
    return checklistKategori === '__CUSTOM__'
      ? customChecklistKategori.trim()
      : checklistKategori;
  }, [checklistKategori, customChecklistKategori]);

  const showChecklistNotice = (type: 'success' | 'error', text: string) => {
    setChecklistNotice({ type, text });
    setTimeout(() => {
      setChecklistNotice(prev => (prev?.text === text ? null : prev));
    }, 4500);
  };

  const handleSelectChecklistKategori = (kat: string) => {
    setChecklistKategori(kat);
    if (kat !== '__CUSTOM__') {
      const savedNominal = tarifIuran[kat];
      setChecklistNominal(savedNominal && savedNominal > 0 ? Number(savedNominal) : 10000);
    }
  };

  useEffect(() => {
    if (!canEdit || !isModalOpen || inputMode !== 'checklist') return;
    if (checklistKategori === '__CUSTOM__') return;
    const rounded = Math.round(Number(checklistNominal) || 0);
    if (rounded <= 0) return;
    if (Number(tarifIuran[checklistKategori] ?? 0) === rounded) return;

    setTarifAutoSave('saving');
    const timer = setTimeout(async () => {
      try {
        const nextTarif = { ...tarifIuran, [checklistKategori]: rounded };
        const res: any = await api.fetch('updateTarifIuran', { TARIF_IURAN: nextTarif });
        if (res && res.success === false) {
          throw new Error(res.message || 'Gagal menyimpan nominal tarif');
        }
        setTarifIuran(res?.TARIF_IURAN || nextTarif);
        setTarifAutoSave('saved');
      } catch {
        setTarifAutoSave('error');
      }
    }, 650);

    return () => clearTimeout(timer);
  }, [canEdit, isModalOpen, inputMode, checklistKategori, checklistNominal, tarifIuran]);

  const handleSaveTarifNominal = async () => {
    const kat = effectiveChecklistKategori;
    if (!kat) {
      showChecklistNotice('error', 'Nama kategori iuran wajib diisi.');
      return;
    }
    if (!checklistNominal || checklistNominal <= 0) {
      showChecklistNotice('error', 'Nominal iuran harus lebih dari Rp 0.');
      return;
    }
    setSavingTarif(true);
    setTarifAutoSave('saving');
    try {
      const nextTarif = { ...tarifIuran, [kat]: Math.round(checklistNominal) };
      const res: any = await api.fetch('updateTarifIuran', { TARIF_IURAN: nextTarif });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal menyimpan nominal tarif');
      }
      setTarifIuran(res?.TARIF_IURAN || nextTarif);
      if (checklistKategori === '__CUSTOM__') {
        setChecklistKategori(kat);
        setCustomChecklistKategori('');
      }
      setTarifAutoSave('saved');
      showChecklistNotice(
        'success',
        `Nominal aktif "${kat}" diperbarui ke ${formatCurrency(checklistNominal)}. Pembayaran bulan lalu tetap Lunas (Rp 0 kekurangan).`
      );
    } catch (err: any) {
      setTarifAutoSave('error');
      showChecklistNotice('error', err.message || 'Gagal menyimpan nominal tarif.');
    } finally {
      setSavingTarif(false);
    }
  };

  const sortedChecklistKK = useMemo(() => {
    const q = checklistSearch.trim().toLowerCase();
    return [...warga]
      .sort((a, b) => String(a.NAMA_LENGKAP || '').localeCompare(String(b.NAMA_LENGKAP || ''), 'id'))
      .filter(w => {
        if (!q) return true;
        return (
          String(w.NAMA_LENGKAP || '').toLowerCase().includes(q) ||
          String(w.NOMOR_KK || '').toLowerCase().includes(q)
        );
      });
  }, [warga, checklistSearch]);

  const checklistMatchMap = useMemo(() => {
    const map = new Map<string, Keuangan>();
    const katLower = effectiveChecklistKategori.trim().toLowerCase();
    if (!katLower) return map;

    const kkByNama = new Map<string, string>();
    const kkSet = new Set<string>();
    const sourceWarga = allWarga.length > 0 ? allWarga : warga;
    sourceWarga.forEach(w => {
      const kkKey = String(w.NOMOR_KK || w.ID_WARGA || '').trim();
      if (!kkKey) return;
      kkSet.add(kkKey);
      const namaLower = String(w.NAMA_LENGKAP || '').trim().toLowerCase();
      if (namaLower && !kkByNama.has(namaLower)) {
        kkByNama.set(namaLower, kkKey);
      }
    });

    // Prioritize oldest/original recorded transaction first so first valid payment stands
    const chronological = [...transactions].reverse();
    for (const tx of chronological) {
      if (tx.JENIS !== 'Pemasukan' || !(Number(tx.PENERIMAAN) > 0)) continue;

      let kkKey = String(tx.NO_KK || '').trim();
      if (!kkKey || !kkSet.has(kkKey)) {
        const pembayarLower = String(tx.PEMBAYAR || '').trim().toLowerCase();
        if (pembayarLower && kkByNama.has(pembayarLower)) {
          kkKey = kkByNama.get(pembayarLower)!;
        }
      }
      if (!kkKey) continue;

      if (tx.PERIODE_TAHUN && tx.PERIODE_BULAN && tx.KATEGORI_IURAN) {
        if (
          Number(tx.PERIODE_TAHUN) === checklistYear &&
          String(tx.KATEGORI_IURAN).trim().toLowerCase() === katLower
        ) {
          const m = Number(tx.PERIODE_BULAN);
          if (m >= 1 && m <= 12) {
            const cellKey = `${kkKey}-${m}`;
            if (!map.has(cellKey)) map.set(cellKey, tx);
          }
        }
        continue;
      }

      // Fallback matching for manual entries matching category + month/year
      const uraianLower = String(tx.URAIAN || '').toLowerCase();
      if (!uraianLower.includes(katLower)) continue;
      const dateStr = String(tx.TANGGAL || '').split('T')[0];
      const d = dateStr ? new Date(dateStr + 'T00:00:00') : null;
      if (d && !isNaN(d.getTime()) && d.getFullYear() === checklistYear) {
        const m = d.getMonth() + 1;
        const cellKey = `${kkKey}-${m}`;
        if (!map.has(cellKey)) map.set(cellKey, tx);
      }
    }
    return map;
  }, [transactions, warga, allWarga, effectiveChecklistKategori, checklistYear]);

  const checklistSummary = useMemo(() => {
    const kkCount = sortedChecklistKK.length;
    let paidCells = 0;
    let collectedAmount = 0;
    let legacyRatePaidCount = 0;

    sortedChecklistKK.forEach(kk => {
      const kkKey = String(kk.NOMOR_KK || kk.ID_WARGA || '').trim();
      for (let m = 1; m <= 12; m++) {
        const tx = checklistMatchMap.get(`${kkKey}-${m}`);
        if (tx) {
          paidCells++;
          const paidAmt = Number(tx.PENERIMAAN || 0);
          collectedAmount += paidAmt;
          if (checklistNominal > 0 && paidAmt !== checklistNominal) {
            legacyRatePaidCount++;
          }
        }
      }
    });

    const totalPossibleCells = kkCount * 12;
    const unpaidCells = Math.max(0, totalPossibleCells - paidCells);
    // Hanya bulan yang belum tercekllis/belum dibayar yang dihitung dengan nominal aktif
    const remainingTarget = unpaidCells * (checklistNominal > 0 ? checklistNominal : 0);

    return {
      kkCount,
      paidCells,
      unpaidCells,
      collectedAmount,
      remainingTarget,
      legacyRatePaidCount,
    };
  }, [sortedChecklistKK, checklistMatchMap, checklistNominal]);

  const handleToggleChecklistCell = async (kk: Warga, monthNum: number) => {
    if (!canEdit) {
      showChecklistNotice('error', 'Anda tidak memiliki izin untuk mencatat transaksi.');
      return;
    }
    const kat = effectiveChecklistKategori;
    if (!kat) {
      showChecklistNotice('error', 'Pilih atau isi nama kategori iuran terlebih dahulu.');
      return;
    }

    const kkKey = String(kk.NOMOR_KK || kk.ID_WARGA || '').trim();
    const cellKey = `${kkKey}-${monthNum}`;
    if (savingCells[cellKey]) return;

    const existingTx = checklistMatchMap.get(cellKey);
    if (existingTx) {
      setPendingUncheckTx({
        tx: existingTx,
        kkName: kk.NAMA_LENGKAP,
        monthLabel: `${MONTH_LONG[monthNum - 1]} ${checklistYear}`,
        kategori: kat,
      });
      return;
    }

    if (!checklistNominal || checklistNominal <= 0) {
      showChecklistNotice('error', 'Nominal iuran harus lebih dari Rp 0 sebelum menceklis.');
      return;
    }
    if (!checklistDate) {
      showChecklistNotice('error', 'Tanggal pencatatan transaksi wajib diisi.');
      return;
    }

    setSavingCells(prev => ({ ...prev, [cellKey]: true }));
    try {
      const payload = {
        TANGGAL: checklistDate,
        URAIAN: `${kat} (${MONTH_LONG[monthNum - 1]} ${checklistYear}) - ${kk.NAMA_LENGKAP}`,
        JENIS: 'Pemasukan' as const,
        PENERIMAAN: Math.round(checklistNominal),
        PENGELUARAN: 0,
        TIPE_PEMBAYAR: 'KK',
        PEMBAYAR: kk.NAMA_LENGKAP,
        NO_KK: kkKey,
        KATEGORI_IURAN: kat,
        PERIODE_TAHUN: checklistYear,
        PERIODE_BULAN: monthNum,
        SOURCE: 'checklist',
      };

      const res: any = await api.fetch('tambahKeuangan', { data: payload });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal mencatat ceklis pembayaran');
      }

      // Also persist tarif if user entered a new custom category or updated nominal on the fly
      if (tarifIuran[kat] !== Math.round(checklistNominal)) {
        const nextTarif = { ...tarifIuran, [kat]: Math.round(checklistNominal) };
        setTarifIuran(nextTarif);
        api.fetch('updateTarifIuran', { TARIF_IURAN: nextTarif }).catch(() => {});
      }

      await loadKeuangan(true);
      const successText = `Tercatat di Input Transaksi: ${kat} (${MONTH_SHORT[monthNum - 1]} ${checklistYear}) - ${kk.NAMA_LENGKAP} (${formatCurrency(checklistNominal)})`;
      showChecklistNotice('success', successText);
      showToast('success', successText);
    } catch (err: any) {
      showChecklistNotice('error', err.message || 'Gagal menyimpan transaksi ceklis.');
    } finally {
      setSavingCells(prev => {
        const copy = { ...prev };
        delete copy[cellKey];
        return copy;
      });
    }
  };

  const handleConfirmUncheck = async () => {
    if (!pendingUncheckTx) return;
    setUnchecking(true);
    try {
      const res: any = await api.fetch('deleteKeuangan', { id: pendingUncheckTx.tx.ID_TRANSAKSI });
      if (res && res.success === false) {
        throw new Error(res.message || 'Gagal membatalkan pembayaran');
      }
      await loadKeuangan(true);
      const msg = `Pembayaran ${pendingUncheckTx.kategori} (${pendingUncheckTx.monthLabel}) - ${pendingUncheckTx.kkName} dibatalkan.`;
      showChecklistNotice('success', msg);
      showToast('success', msg);
      setPendingUncheckTx(null);
    } catch (err: any) {
      showChecklistNotice('error', err.message || 'Gagal membatalkan transaksi.');
    } finally {
      setUnchecking(false);
    }
  };

  const handleDownloadTemplate = () => {
    const todayYmd = getLocalDateYMD();
    const templateData = [
      {
        TANGGAL: todayYmd,
        URAIAN: 'Iuran Sampah & Keamanan Mei - Keluarga Ahmad',
        JENIS: 'Pemasukan',
        NOMINAL: 50000,
        PEMBAYAR: 'Ahmad Fauzi',
        KETERANGAN: 'Iuran Wajib Bulanan'
      },
      {
        TANGGAL: todayYmd,
        URAIAN: 'Beli Lampu Sorot Lapangan RT',
        JENIS: 'Pengeluaran',
        NOMINAL: 125000,
        PEMBAYAR: '',
        KETERANGAN: 'Pengeluaran Sarana Prasarana'
      }
    ];

    const ws = XLSX.utils.json_to_sheet(templateData);
    ws['!cols'] = [
      { wch: 15 }, // TANGGAL
      { wch: 45 }, // URAIAN
      { wch: 16 }, // JENIS
      { wch: 18 }, // NOMINAL
      { wch: 25 }, // PEMBAYAR
      { wch: 30 }  // KETERANGAN
    ];

    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Template_Transaksi');
    XLSX.writeFile(wb, 'Template_Import_Transaksi_Keuangan.xlsx');
  };

  const handleImportExcel = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (evt) => {
      try {
        const data = evt.target?.result;
        const wb = XLSX.read(data, { type: 'array' });
        const wsname = wb.SheetNames[0];
        const ws = wb.Sheets[wsname];
        const rows = XLSX.utils.sheet_to_json(ws, { header: 1 }) as any[][];
        const parsed = parseTransaksiRows(rows);
        const { skippedCount, skipReasons } = getLastCsvImportStats();
        if (parsed.length === 0) {
          const hint = skipReasons.length > 0 ? ` (${skipReasons[0]})` : '';
          showToast('error', `Tidak ada transaksi yang valid ditemukan dalam file.${hint}`);
          return;
        }
        setImportSkippedCount(skippedCount);
        setImportSkipReasons(skipReasons || []);
        setPendingImportItems(parsed);
      } catch (err: any) {
        console.error('Import error:', err);
        showToast('error', err.message || 'Gagal membaca file transaksi Excel.');
      } finally {
        if (e.target) e.target.value = '';
      }
    };
    reader.readAsArrayBuffer(file);
  };

  const confirmImportTransaksi = async () => {
    if (!pendingImportItems || pendingImportItems.length === 0) return;
    const items = [...pendingImportItems];

    setImporting(true);
    setLoading(true);
    let count = 0;
    try {
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        const res: any = await api.fetch('tambahKeuangan', { data: item });
        if (res && res.success === false) {
          throw new Error(res.message || 'Gagal mengimport transaksi');
        }
        count++;
      }
      setPendingImportItems(null);
      setImportSkippedCount(0);
      showToast('success', `Berhasil mengimport ${count} transaksi keuangan! Saldo dan riwayat telah diperbarui.`);
      await loadKeuangan();
    } catch (err: any) {
      console.error(err);
      const remaining = items.slice(count);
      setPendingImportItems(remaining.length > 0 ? remaining : null);
      if (count > 0) {
        await loadKeuangan(true);
      }
      showToast(
        'error',
        `${count} transaksi berhasil masuk, ${remaining.length} transaksi gagal (${err.message || 'Periksa koneksi'}). Anda dapat mencoba ulang sisa transaksi.`
      );
    } finally {
      setImporting(false);
      setLoading(false);
    }
  };

  return (
    <div className="space-y-8">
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
      {loadError && !loading && (
        <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 text-rose-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 text-xs font-bold">
            <AlertCircle size={16} className="text-rose-600 shrink-0" />
            <span>Gagal memuat data keuangan: {loadError}</span>
          </div>
          <button
            type="button"
            onClick={() => loadKeuangan()}
            className="px-4 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold uppercase tracking-wider shrink-0 cursor-pointer"
          >
            Coba Lagi
          </button>
        </div>
      )}
      {/* Finance Overview */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <BalanceCard 
          title="Saldo Kas Tunai" 
          amount={stats.saldo} 
          icon={CreditCard} 
          color="bg-brand-sidebar shadow-sm" 
          dark
        />
        <BalanceCard 
          title="Saldo di Bank" 
          amount={stats.saldoBank} 
          icon={TrendingUp} 
          color="bg-white border-brand-primary/20 shadow-sm" 
          accent="text-brand-primary"
        />
        <BalanceCard 
          title="Total Pemasukan" 
          amount={stats.totalMasuk} 
          icon={ArrowUpCircle} 
          color="bg-white border-slate-200 shadow-sm" 
          accent="text-brand-primary"
        />
        <BalanceCard 
          title="Total Pengeluaran" 
          amount={stats.totalKeluar} 
          icon={ArrowDownCircle} 
          color="bg-white border-slate-200 shadow-sm" 
          accent="text-orange-600"
        />
      </div>

      {/* Main Container */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-8">
        {/* Transaction History */}
        <div className="xl:col-span-2 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h3 className="font-bold text-slate-800 text-sm flex items-center gap-2 uppercase tracking-tight italic">
              <History size={18} className="text-brand-primary" />
              Riwayat Transaksi Terkini
            </h3>
            <div className="flex flex-wrap items-center gap-2">
              {/* WhatsApp Reminder Button (Bendahara / Admin / Ketua) */}
              {canEdit && (
                <button 
                  type="button"
                  onClick={() => setIsReminderModalOpen(true)}
                  className="flex items-center gap-1.5 px-3 py-2 bg-emerald-50 border border-emerald-300 text-emerald-800 hover:bg-emerald-100 rounded-lg transition-colors text-xs font-bold shadow-xs uppercase tracking-wider"
                  title="Kirim Pesan Pengingat Pembayaran Iuran Kas RT via WhatsApp"
                >
                  <MessageSquare size={15} className="text-emerald-600" />
                  <span>Pengingat Iuran WA</span>
                </button>
              )}

              {/* Export Buttons */}
              <button 
                type="button"
                onClick={() => exportKeuanganToExcel(filteredTransactions, { startDate: filter.startDate, endDate: filter.endDate, jenisFilter, searchTerm }, settings)}
                disabled={loading || filteredTransactions.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-lg transition-colors text-xs font-bold shadow-xs uppercase tracking-wider disabled:opacity-50"
                title="Export riwayat transaksi ke format Excel (.xlsx)"
              >
                <FileSpreadsheet size={15} />
                <span>Excel</span>
              </button>

              <button 
                type="button"
                onClick={() => exportKeuanganToPdf(filteredTransactions, { startDate: filter.startDate, endDate: filter.endDate, jenisFilter, searchTerm }, settings)}
                disabled={loading || filteredTransactions.length === 0}
                className="flex items-center gap-1.5 px-3 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded-lg transition-colors text-xs font-bold shadow-xs uppercase tracking-wider disabled:opacity-50"
                title="Export laporan keuangan ke format PDF resmi"
              >
                <FileText size={15} />
                <span>PDF</span>
              </button>

              {canImportFinance && (
                <>
                  <input 
                    type="file" 
                    ref={fileInputRef} 
                    onChange={handleImportExcel} 
                    accept=".xlsx, .xls, .csv" 
                    className="hidden" 
                  />
                  <button 
                    type="button"
                    onClick={handleDownloadTemplate}
                    disabled={loading || importing}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-xs font-bold text-slate-700 shadow-xs uppercase tracking-wider disabled:opacity-50"
                    title="Download Template Format Excel untuk Transaksi Keuangan"
                  >
                    <FileSpreadsheet size={15} className="text-emerald-600" />
                    <span>Template</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => fileInputRef.current?.click()}
                    disabled={loading || importing}
                    className="flex items-center gap-1.5 px-3 py-2 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors text-xs font-bold text-slate-700 shadow-xs uppercase tracking-wider disabled:opacity-50"
                    title="Import Transaksi dari File Excel / CSV (Khusus Admin dan Bendahara)"
                  >
                    <FileUp size={15} className="text-brand-primary" />
                    <span>Import</span>
                  </button>
                </>
              )}
              {canEdit ? (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setInputMode('checklist');
                      setChecklistNotice(null);
                      setIsModalOpen(true);
                    }}
                    className="flex items-center gap-1.5 px-3.5 py-2 bg-emerald-600 text-white rounded-lg hover:bg-emerald-700 transition-all shadow-md text-xs font-bold uppercase tracking-wider cursor-pointer"
                    title="Input Transaksi Cepat dengan Ceklis Bulan Januari - Desember per KK"
                  >
                    <CheckSquare size={15} />
                    <span>Ceklis Iuran KK</span>
                  </button>
                  <button 
                    type="button"
                    onClick={() => {
                      setInputMode('manual');
                      setChecklistNotice(null);
                      setIsModalOpen(true);
                    }}
                    className="flex items-center gap-2 px-4 py-2 bg-brand-primary text-white rounded-lg hover:bg-brand-hover transition-all shadow-md text-xs font-bold uppercase tracking-widest cursor-pointer"
                  >
                    <PlusSquare size={16} />
                    <span>Input Transaksi</span>
                  </button>
                </div>
              ) : (
                <span className="px-4 py-2 border border-slate-200 rounded-lg text-[10px] font-bold text-slate-400 uppercase tracking-widest flex items-center">
                  Read Only Mode
                </span>
              )}
            </div>
          </div>

          {/* Search and Category Filter Bar */}
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 rounded-xl border border-slate-200 shadow-xs">
            <div className="relative flex-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
              <input 
                type="text"
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
                placeholder="Cari uraian transaksi atau nama pembayar..."
                className="w-full pl-9 pr-8 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-brand-primary"
              />
              {searchTerm && (
                <button 
                  onClick={() => setSearchTerm('')} 
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600"
                >
                  <X size={14} />
                </button>
              )}
            </div>

            {/* Type Filters */}
            <div className="flex items-center bg-slate-100 p-1 rounded-lg border border-slate-200 text-xs font-bold">
              {(['Semua', 'Pemasukan', 'Pengeluaran'] as const).map(tab => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setJenisFilter(tab)}
                  className={cn(
                    "px-3 py-1.5 rounded-md transition-all",
                    jenisFilter === tab ? "bg-white text-brand-primary shadow-xs" : "text-slate-500 hover:text-slate-800"
                  )}
                >
                  {tab}
                </button>
              ))}
            </div>
          </div>


          <div className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden">
             <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 text-[10px] font-bold text-slate-400 uppercase tracking-widest border-b border-slate-100">
                    <th className="px-6 py-4">Tanggal / Uraian</th>
                    <th className="px-6 py-4 text-right">Penerimaan</th>
                    <th className="px-6 py-4 text-right">Pengeluaran</th>
                    <th className="px-6 py-4 text-right">Saldo Tunai</th>
                    <th className="px-6 py-4 text-right">Saldo Bank</th>
                    <th className="px-4 py-4 text-center">Kirim WA</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-50 text-xs">
                  {loading ? (
                    Array(5).fill(0).map((_, i) => (
                      <tr key={i} className="animate-pulse">
                        <td colSpan={6} className="px-6 py-6"><div className="h-6 bg-slate-100 rounded-lg w-full"></div></td>
                      </tr>
                    ))
                  ) : transactions.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-6 py-12 text-center text-slate-400 font-bold uppercase tracking-widest">Belum ada data transaksi.</td>
                    </tr>
                  ) : (
                    filteredTransactions.map((t: any) => (
                      <tr key={t.ID_TRANSAKSI} className="hover:bg-slate-50/30 transition-colors group">
                        <td className="px-6 py-4">
                          <div className="flex flex-col">
                            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">{formatDate(t.TANGGAL)}</span>
                            <span className="font-bold text-slate-800 uppercase tracking-tight">{t.URAIAN}</span>
                          </div>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <span className="font-bold text-brand-primary font-mono">
                            {parseFloat(t.PENERIMAAN) > 0 ? formatCurrency(t.PENERIMAAN) : '-'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <span className="font-bold text-rose-500 font-mono">
                            {parseFloat(t.PENGELUARAN) > 0 ? formatCurrency(t.PENGELUARAN) : '-'}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <span className="font-bold text-slate-700 font-mono italic">
                            {formatCurrency(t.SALDO_TUNAI_CUMULATIVE)}
                          </span>
                        </td>
                        <td className="px-6 py-4 text-right">
                          <span className="font-bold text-indigo-600 font-mono italic">
                            {formatCurrency(t.SALDO_BANK_CUMULATIVE)}
                          </span>
                        </td>
                        <td className="px-4 py-4 text-center">
                          {parseFloat(t.PENERIMAAN) > 0 ? (
                            <button
                              type="button"
                              onClick={() => handleSendReceiptWA(t)}
                              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 text-[11px] font-bold transition-all shadow-2xs cursor-pointer active:scale-95"
                              title={isMobileOrTablet() ? "Kirim Bukti via Aplikasi WhatsApp" : "Kirim Bukti via WhatsApp Web"}
                            >
                              <MessageSquare size={12} className="text-emerald-600" />
                              <span>Kirim WA</span>
                            </button>
                          ) : (
                            <span className="text-slate-300 text-xs">-</span>
                          )}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
             </div>
          </div>
        </div>

        {/* Filters/Summary Side */}
        <div className="space-y-6">
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm">
            <h4 className="text-[10px] font-black uppercase tracking-widest text-slate-400 mb-6 flex items-center gap-2">
              <Filter size={14} className="text-emerald-600" />
              Filter Laporan
            </h4>
            <div className="space-y-4">
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase px-1">Dari Tanggal</label>
                <input 
                  type="date"
                  value={filter.startDate}
                  onChange={(e) => setFilter({...filter, startDate: e.target.value})}
                  className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-[10px] font-bold text-slate-500 uppercase px-1">Sampai Tanggal</label>
                <input 
                  type="date"
                  value={filter.endDate}
                  onChange={(e) => setFilter({...filter, endDate: e.target.value})}
                  className={cn(
                    "w-full p-2.5 bg-slate-50 border rounded-lg outline-none text-xs font-bold text-slate-800",
                    isDateRangeInvalid ? "border-rose-400 focus:ring-1 focus:ring-rose-500" : "border-slate-200 focus:ring-1 focus:ring-emerald-500"
                  )}
                />
              </div>
              {isDateRangeInvalid && (
                <p className="text-[11px] font-bold text-rose-600 bg-rose-50 border border-rose-200 rounded-lg px-2.5 py-2 flex items-center gap-1.5">
                  <AlertCircle size={13} className="shrink-0" />
                  <span>Tanggal awal tidak boleh lebih besar dari tanggal akhir.</span>
                </p>
              )}
              <button 
                type="button"
                onClick={() => loadKeuangan()}
                className="w-full py-2.5 bg-slate-800 text-white font-bold text-xs uppercase tracking-widest rounded-lg hover:bg-slate-900 transition-colors mt-2"
              >
                Refresh Data
              </button>
              <div className="grid grid-cols-2 gap-2 pt-1">
                <button 
                  type="button"
                  onClick={() => exportKeuanganToExcel(filteredTransactions, { startDate: filter.startDate, endDate: filter.endDate, jenisFilter, searchTerm }, settings)}
                  disabled={loading || filteredTransactions.length === 0}
                  className="py-2.5 px-2 bg-emerald-50 border border-emerald-200 text-emerald-700 hover:bg-emerald-100 font-bold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  title="Export Data ke Excel"
                >
                  <FileSpreadsheet size={15} />
                  <span>Excel</span>
                </button>
                <button 
                  type="button"
                  onClick={() => exportKeuanganToPdf(filteredTransactions, { startDate: filter.startDate, endDate: filter.endDate, jenisFilter, searchTerm }, settings)}
                  disabled={loading || filteredTransactions.length === 0}
                  className="py-2.5 px-2 bg-rose-50 border border-rose-200 text-rose-700 hover:bg-rose-100 font-bold text-xs uppercase tracking-wider rounded-lg transition-colors flex items-center justify-center gap-1.5 disabled:opacity-50"
                  title="Export Laporan ke PDF"
                >
                  <FileText size={15} />
                  <span>PDF</span>
                </button>
              </div>
            </div>
          </div>

          <div className="bg-emerald-50 p-6 rounded-xl border border-emerald-100">
            <div className="flex items-center gap-2 mb-4">
              <div className="p-2 bg-emerald-500 text-white rounded-lg">
                <TrendingUp size={16} />
              </div>
              <h4 className="text-[10px] font-black uppercase tracking-widest text-emerald-800">Ringkasan Kas RT</h4>
            </div>
            <p className="text-[11px] text-emerald-800 leading-relaxed font-semibold">
              Total dana keseluruhan (Tunai + Bank) saat ini sebesar{' '}
              <span className="font-black font-mono">{formatCurrency(stats.saldo + stats.saldoBank)}</span>{' '}
              dari {filteredTransactions.length} transaksi pada rentang filter aktif.
            </p>
          </div>
        </div>
      </div>

      {/* Add Transaction Modal (2 Modes: Manual & Ceklis Bulanan per KK) */}
      <AnimatePresence>
        {isModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-3 sm:p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }}
              transition={{ duration: 0.22, ease: "easeOut" }}
              onClick={() => !saving && setIsModalOpen(false)}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              transition={{ type: "spring", damping: 25, stiffness: 320, mass: 0.8 }}
              className={cn(
                "relative w-full bg-white rounded-xl shadow-2xl overflow-hidden flex flex-col max-h-[92vh] transition-all duration-200",
                inputMode === 'checklist' ? "max-w-6xl" : "max-w-lg"
              )}
            >
              {/* Header + Dual Mode Switcher */}
              <div className="bg-emerald-950 px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-white shrink-0">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-black uppercase tracking-widest flex items-center gap-2 italic">
                    {inputMode === 'checklist' ? (
                      <CheckSquare size={18} className="text-emerald-400" />
                    ) : (
                      <PlusSquare size={18} className="text-emerald-400" />
                    )}
                    Input Transaksi Keuangan
                  </h3>
                  {!saving && (
                    <button onClick={() => setIsModalOpen(false)} className="sm:hidden p-1.5 hover:bg-emerald-900 rounded-lg cursor-pointer">
                      <X size={20} />
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-3">
                  <div className="flex items-center bg-emerald-900/70 p-1 rounded-lg border border-emerald-800">
                    <button
                      type="button"
                      onClick={() => setInputMode('manual')}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                        inputMode === 'manual'
                          ? "bg-white text-emerald-950 shadow-xs"
                          : "text-emerald-200 hover:text-white"
                      )}
                    >
                      <PlusSquare size={13} />
                      <span>Manual</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => setInputMode('checklist')}
                      className={cn(
                        "flex items-center gap-1.5 px-3 py-1.5 rounded-md text-[11px] font-bold uppercase tracking-wider transition-all cursor-pointer",
                        inputMode === 'checklist'
                          ? "bg-emerald-400 text-emerald-950 shadow-xs"
                          : "text-emerald-200 hover:text-white"
                      )}
                    >
                      <CheckSquare size={13} />
                      <span>Ceklis Bulan (Per KK)</span>
                    </button>
                  </div>
                  {!saving && (
                    <button onClick={() => setIsModalOpen(false)} className="hidden sm:block p-2 hover:bg-emerald-900 rounded-lg cursor-pointer">
                      <X size={20} />
                    </button>
                  )}
                </div>
              </div>

              {inputMode === 'manual' ? (
                <>
                  <div className="p-6 sm:p-8 space-y-6 overflow-y-auto flex-1">
                    <div className="grid grid-cols-2 gap-4">
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Jenis Transaksi</label>
                        <select 
                          value={formData.JENIS}
                          onChange={(e) => updateFormData({ JENIS: e.target.value as any, URAIAN: '', IS_SETOR_BANK: false })}
                          className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                        >
                          <option value="Pemasukan">Pemasukan (+)</option>
                          <option value="Pengeluaran">Pengeluaran (-)</option>
                        </select>
                      </div>
                      <div className="space-y-1.5">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Tanggal</label>
                        <input 
                          type="date"
                          value={formData.TANGGAL}
                          onChange={(e) => updateFormData({ TANGGAL: e.target.value })}
                          className={cn(
                            "w-full p-2.5 bg-slate-50 border rounded-lg outline-none transition-all text-xs font-bold text-slate-800",
                            errors.TANGGAL ? "border-red-300 focus:ring-red-500" : "border-slate-200 focus:ring-emerald-500"
                          )}
                        />
                        {errors.TANGGAL && <p className="text-[9px] font-bold text-red-500 uppercase mt-1 pl-1">{errors.TANGGAL}</p>}
                      </div>
                    </div>

                    {formData.JENIS === 'Pemasukan' ? (
                      <>
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Kategori Iuran</label>
                          <select 
                            value={formData.KATEGORI_PEMASUKAN}
                            onChange={(e) => setFormData({...formData, KATEGORI_PEMASUKAN: e.target.value})}
                            className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                          >
                            <option>Iuran Dansos</option>
                            <option>Iuran Sampah</option>
                            <option>Jimpitan Ronda</option>
                            <option>Iuran Bulanan</option>
                            <option>Iuran Keamanan</option>
                            <option>Donasi Warga</option>
                            <option>Lain-lain</option>
                          </select>
                        </div>

                        <div className="space-y-4 pt-2 border-t border-slate-100">
                          <div className="flex items-center justify-between">
                            <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Identitas Pembayar</label>
                            <button 
                              type="button"
                              onClick={() => setFormData(prev => ({ ...prev, IS_MANUAL_PEMBAYAR: !prev.IS_MANUAL_PEMBAYAR, PEMBAYAR: '' }))}
                              className="text-[9px] font-black text-emerald-600 uppercase tracking-widest hover:underline cursor-pointer"
                            >
                              {formData.IS_MANUAL_PEMBAYAR ? 'Pilih dari Warga' : 'Tulis Manual'}
                            </button>
                          </div>

                          {formData.IS_MANUAL_PEMBAYAR ? (
                            <input 
                              type="text"
                              placeholder="Nama Pembayar (Bukan Warga/Usaha)"
                              value={formData.PEMBAYAR}
                              onChange={(e) => setFormData({...formData, PEMBAYAR: e.target.value})}
                              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                            />
                          ) : (
                            <select 
                              value={formData.PEMBAYAR}
                              onChange={(e) => setFormData({...formData, PEMBAYAR: e.target.value})}
                              className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg outline-none focus:ring-1 focus:ring-emerald-500 text-xs font-bold text-slate-800"
                            >
                              <option value="">-- Umum / Tanpa Nama --</option>
                              {warga.map(w => (
                                <option key={w.NOMOR_KK || w.ID_WARGA} value={w.NAMA_LENGKAP}>
                                  [{w.NOMOR_KK || '-'}] {w.NAMA_LENGKAP}
                                </option>
                              ))}
                            </select>
                          )}
                        </div>
                      </>
                    ) : (
                      <div className="space-y-4">
                        <div className="space-y-1.5">
                          <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Uraian Pengeluaran</label>
                          <div className="flex gap-2 mb-2">
                            <button 
                              type="button"
                              onClick={() => updateFormData({ URAIAN: 'Setor Bank', IS_SETOR_BANK: true })}
                              className={cn(
                                "px-3 py-1.5 rounded-md text-[9px] font-black uppercase tracking-widest border transition-all cursor-pointer",
                                formData.IS_SETOR_BANK || formData.URAIAN === 'Setor Bank' ? "bg-emerald-600 text-white border-emerald-600" : "bg-white text-slate-400 border-slate-200 hover:border-emerald-500"
                              )}
                            >
                              Setor Bank
                            </button>
                            <button 
                              type="button"
                              onClick={() => updateFormData({ URAIAN: '', IS_SETOR_BANK: false })}
                              className={cn(
                                "px-3 py-1.5 rounded-md text-[9px] font-black uppercase tracking-widest border cursor-pointer",
                                !formData.IS_SETOR_BANK && formData.URAIAN !== 'Setor Bank' ? "bg-slate-800 text-white border-slate-800" : "bg-white text-slate-400 border-slate-200"
                              )}
                            >
                              Custom
                            </button>
                          </div>
                          <textarea 
                            value={formData.URAIAN}
                            onChange={(e) => updateFormData({ URAIAN: e.target.value, IS_SETOR_BANK: e.target.value.trim().toLowerCase().startsWith('setor bank') })}
                            className={cn(
                              "w-full p-3 bg-slate-50 border rounded-lg outline-none transition-all text-xs font-bold text-slate-800",
                              errors.URAIAN ? "border-red-300 focus:ring-red-500" : "border-slate-200 focus:ring-emerald-500"
                            )}
                            placeholder="Contoh: Perbaikan Atap Pos Ronda"
                            rows={2}
                          />
                          {errors.URAIAN && <p className="text-[9px] font-bold text-red-500 uppercase mt-1 pl-1">{errors.URAIAN}</p>}
                        </div>
                      </div>
                    )}

                    <div className="space-y-1.5">
                      <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest ml-1">Jumlah Nominal (IDR)</label>
                      <div className="relative">
                        <span className="absolute left-4 top-1/2 -translate-y-1/2 text-xs font-black text-slate-400">Rp</span>
                        <input 
                          type="number" 
                          value={formData.NOMINAL}
                          onChange={(e) => updateFormData({ NOMINAL: parseFloat(e.target.value) || 0 })}
                          className={cn(
                            "w-full pl-12 pr-4 py-3 bg-slate-50 border rounded-lg font-mono text-xl font-black outline-none transition-all",
                            errors.NOMINAL ? "border-red-300 text-red-600 focus:ring-red-500" : "border-slate-200 text-emerald-600 focus:ring-emerald-500"
                          )}
                          placeholder="0" 
                        />
                        {errors.NOMINAL && <p className="text-[9px] font-bold text-red-500 uppercase mt-1 pl-1">{errors.NOMINAL}</p>}
                      </div>
                      {isExceedingCash && (
                        <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 text-[11px] font-bold flex items-start gap-2 mt-2">
                          <AlertCircle size={14} className="text-amber-600 shrink-0 mt-0.5" />
                          <span>
                            Nominal melebihi saldo kas tunai saat ini ({formatCurrency(stats.saldo)}).
                            {confirmOverdraft ? ' Klik "Konfirmasi Tetap Simpan" jika memang disengaja.' : ''}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-6 bg-slate-50 border-t border-slate-200 flex flex-wrap items-center justify-between gap-3 shrink-0">
                    <div className="text-[11px] font-medium text-slate-500 flex items-center gap-1.5">
                      {hasDraftSaved && (
                        <>
                          <CheckCircle2 size={13} className="text-emerald-600 shrink-0" />
                          <span>Draf otomatis tersimpan</span>
                        </>
                      )}
                    </div>
                    <div className="flex items-center gap-3 ml-auto">
                      <button 
                        type="button"
                        disabled={saving}
                        onClick={() => setIsModalOpen(false)}
                        className="px-6 py-2.5 rounded-lg border border-slate-200 text-slate-600 font-bold text-[10px] uppercase tracking-widest hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                      >
                        Batal
                      </button>
                      <button 
                        type="button"
                        disabled={saving}
                        onClick={handleSave}
                        className={cn(
                          "px-10 py-2.5 rounded-lg text-white font-bold text-[10px] uppercase tracking-widest transition-all shadow-lg flex items-center gap-2 disabled:opacity-50 cursor-pointer",
                          confirmOverdraft ? "bg-amber-600 hover:bg-amber-700 shadow-amber-100" : "bg-emerald-600 hover:bg-emerald-700 shadow-emerald-100"
                        )}
                      >
                        {saving ? <Loader2 size={16} className="animate-spin" /> : <PlusSquare size={16} />}
                        {confirmOverdraft ? 'Konfirmasi Tetap Simpan' : 'Simpan Transaksi'}
                      </button>
                    </div>
                  </div>
                </>
              ) : (
                <>
                  {/* Mode 2: Ceklis Bulanan (Januari s.d. Desember per KK) */}
                  <div className="p-5 sm:p-6 space-y-4 overflow-y-auto flex-1 bg-slate-50/40">
                    {/* Rule Info Banner */}
                    <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl flex items-start gap-2.5">
                      <Info size={16} className="text-emerald-700 shrink-0 mt-0.5" />
                      <div className="text-xs text-emerald-900 leading-relaxed">
                        <strong>Ceklis Otomatis ke Input Transaksi:</strong> Menceklis bulan langsung mencatat transaksi pemasukan ke buku kas sesuai nominal aktif.{' '}
                        <span className="font-semibold">
                          Jika nominal iuran mengalami kenaikan/perubahan, pembayaran bulan-bulan sebelumnya tetap berstatus Lunas dan tidak dihitung sebagai tagihan/kekurangan.
                        </span>
                      </div>
                    </div>

                    {checklistNotice && (
                      <div
                        className={cn(
                          "p-3 rounded-xl text-xs font-bold flex items-center justify-between border",
                          checklistNotice.type === 'success'
                            ? "bg-emerald-100/80 border-emerald-300 text-emerald-900"
                            : "bg-rose-50 border-rose-200 text-rose-800"
                        )}
                      >
                        <div className="flex items-center gap-2">
                          {checklistNotice.type === 'success' ? (
                            <CheckCircle2 size={15} className="text-emerald-700 shrink-0" />
                          ) : (
                            <AlertCircle size={15} className="text-rose-600 shrink-0" />
                          )}
                          <span>{checklistNotice.text}</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => setChecklistNotice(null)}
                          className="p-1 opacity-70 hover:opacity-100 cursor-pointer"
                        >
                          <X size={14} />
                        </button>
                      </div>
                    )}

                    {/* Controls Bar */}
                    <div className="grid grid-cols-1 md:grid-cols-12 gap-3 bg-white p-4 rounded-xl border border-slate-200 shadow-2xs">
                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Jenis / Nama Iuran</label>
                        <select
                          value={checklistKategori}
                          onChange={(e) => handleSelectChecklistKategori(e.target.value)}
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          {availableChecklistCategories.map(kat => (
                            <option key={kat} value={kat}>{kat}</option>
                          ))}
                          <option value="__CUSTOM__">+ Kategori Lainnya (Custom)...</option>
                        </select>
                        {checklistKategori === '__CUSTOM__' && (
                          <input
                            type="text"
                            value={customChecklistKategori}
                            onChange={(e) => setCustomChecklistKategori(e.target.value)}
                            placeholder="Ketik nama iuran, mis: Iuran 17-an"
                            className="w-full mt-1.5 p-2 bg-white border border-emerald-300 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        )}
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Tahun Iuran</label>
                        <select
                          value={checklistYear}
                          onChange={(e) => setChecklistYear(Number(e.target.value))}
                          className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                        >
                          {[currentYear - 1, currentYear, currentYear + 1].map(y => (
                            <option key={y} value={y}>{y}</option>
                          ))}
                        </select>
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider flex items-center gap-1">
                          <Calendar size={11} className="text-emerald-600" />
                          Tgl Transaksi
                        </label>
                        <input
                          type="date"
                          value={checklistDate}
                          onChange={(e) => setChecklistDate(e.target.value)}
                          className="w-full p-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                        />
                      </div>

                      <div className="md:col-span-3 space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">
                          Nominal Aktif / Bulan (Rp)
                        </label>
                        <div className="flex gap-1.5">
                          <input
                            type="number"
                            min={0}
                            step={500}
                            value={checklistNominal}
                            onChange={(e) => setChecklistNominal(parseFloat(e.target.value) || 0)}
                            className={cn(
                              "w-full p-2 bg-slate-50 border rounded-lg text-xs font-black font-mono outline-none focus:ring-2",
                              checklistNominal <= 0
                                ? "border-rose-400 text-rose-600 focus:ring-rose-500"
                                : "border-slate-200 text-emerald-700 focus:ring-emerald-500"
                            )}
                          />
                          <button
                            type="button"
                            disabled={savingTarif || checklistNominal <= 0}
                            onClick={handleSaveTarifNominal}
                            className="px-2.5 py-2 bg-slate-800 hover:bg-slate-900 text-white rounded-lg text-[10px] font-bold uppercase tracking-wider flex items-center gap-1 shrink-0 cursor-pointer disabled:opacity-50"
                            title="Simpan perubahan nominal standar untuk iuran ini"
                          >
                            {savingTarif ? <Loader2 size={12} className="animate-spin" /> : <Save size={12} />}
                            <span>Simpan</span>
                          </button>
                        </div>
                        {checklistNominal <= 0 ? (
                          <p className="text-[10px] font-bold text-rose-600 mt-1">Nominal harus lebih dari Rp 0.</p>
                        ) : tarifAutoSave === 'saving' ? (
                          <p className="text-[10px] font-semibold text-amber-700 mt-1 flex items-center gap-1">
                            <Loader2 size={10} className="animate-spin" /> Menyimpan tarif otomatis...
                          </p>
                        ) : tarifAutoSave === 'saved' ? (
                          <p className="text-[10px] font-semibold text-emerald-700 mt-1 flex items-center gap-1">
                            <CheckCircle2 size={10} /> Tarif otomatis tersimpan
                          </p>
                        ) : null}
                      </div>

                      <div className="md:col-span-2 space-y-1">
                        <label className="text-[10px] font-black text-slate-500 uppercase tracking-wider">Cari Nama / No. KK</label>
                        <div className="relative">
                          <Search size={13} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-slate-400" />
                          <input
                            type="text"
                            value={checklistSearch}
                            onChange={(e) => setChecklistSearch(e.target.value)}
                            placeholder="Cari KK..."
                            className="w-full pl-8 pr-2 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                          />
                        </div>
                      </div>
                    </div>

                    {/* Summary Strip */}
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500 uppercase">Total KK Ditampilkan</span>
                        <span className="text-sm font-black text-slate-800 font-mono">{checklistSummary.kkCount} KK</span>
                      </div>
                      <div className="bg-white px-4 py-2.5 rounded-xl border border-emerald-200 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-emerald-700 uppercase">
                          Terkumpul ({checklistSummary.paidCells} Ceklis)
                        </span>
                        <span className="text-sm font-black text-emerald-700 font-mono">
                          {formatCurrency(checklistSummary.collectedAmount)}
                        </span>
                      </div>
                      <div className="bg-white px-4 py-2.5 rounded-xl border border-slate-200 flex items-center justify-between">
                        <span className="text-[11px] font-bold text-slate-500 uppercase">
                          Sisa Belum Terceklis ({checklistSummary.unpaidCells} Bln)
                        </span>
                        <span className="text-sm font-black text-amber-700 font-mono">
                          {formatCurrency(checklistSummary.remainingTarget)}
                        </span>
                      </div>
                    </div>

                    {checklistSummary.legacyRatePaidCount > 0 && (
                      <p className="text-[11px] text-emerald-800 bg-emerald-50/70 px-3 py-1.5 rounded-lg border border-emerald-200 font-medium">
                        Catatan tarif: Terdapat <strong>{checklistSummary.legacyRatePaidCount}</strong> bulan yang terbayar dengan nominal lama (berbeda dari {formatCurrency(checklistNominal)}). Seluruhnya tetap dihitung <strong>Lunas penuh (kekurangan Rp 0)</strong>.
                      </p>
                    )}

                    {/* 12-Month Matrix Table */}
                    <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
                      <div className="overflow-x-auto max-h-[45vh]">
                        <table className="w-full text-left border-collapse">
                          <thead className="sticky top-0 z-20 bg-slate-100 border-b border-slate-200">
                            <tr className="text-[10px] font-black text-slate-600 uppercase tracking-wider">
                              <th className="sticky left-0 z-30 bg-slate-100 px-3 py-3 border-r border-slate-200 w-10 text-center">No</th>
                              <th className="sticky left-10 z-30 bg-slate-100 px-3 py-3 border-r border-slate-200 min-w-[200px]">Nama KK</th>
                              {MONTH_SHORT.map((m, idx) => (
                                <th key={m} className="px-2 py-3 text-center min-w-[54px]" title={`${MONTH_LONG[idx]} ${checklistYear}`}>
                                  {m}
                                </th>
                              ))}
                              <th className="px-3 py-3 text-center border-l border-slate-200 min-w-[68px]">Lunas</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-100 text-xs">
                            {sortedChecklistKK.length === 0 ? (
                              <tr>
                                <td colSpan={15} className="px-6 py-10 text-center text-slate-400 font-bold">
                                  Tidak ada data Kepala Keluarga yang sesuai pencarian.
                                </td>
                              </tr>
                            ) : (
                              sortedChecklistKK.map((kk, rowIdx) => {
                                const kkKey = String(kk.NOMOR_KK || kk.ID_WARGA || rowIdx).trim();
                                let rowPaidCount = 0;
                                for (let m = 1; m <= 12; m++) {
                                  if (checklistMatchMap.has(`${kkKey}-${m}`)) rowPaidCount++;
                                }
                                return (
                                  <tr key={kkKey} className="hover:bg-emerald-50/30 transition-colors">
                                    <td className="sticky left-0 z-10 bg-white px-3 py-2.5 border-r border-slate-100 text-center text-[11px] font-mono text-slate-400">
                                      {rowIdx + 1}
                                    </td>
                                    <td className="sticky left-10 z-10 bg-white px-3 py-2.5 border-r border-slate-100">
                                      <div className="font-bold text-slate-800 truncate max-w-[200px]" title={kk.NAMA_LENGKAP}>
                                        {kk.NAMA_LENGKAP}
                                      </div>
                                      <div className="text-[10px] font-mono text-slate-400 truncate">
                                        KK: {kk.NOMOR_KK || '-'}
                                      </div>
                                    </td>
                                    {MONTH_SHORT.map((mLabel, mIdx) => {
                                      const monthNum = mIdx + 1;
                                      const cellKey = `${kkKey}-${monthNum}`;
                                      const paidTx = checklistMatchMap.get(cellKey);
                                      const isSavingCell = !!savingCells[cellKey];
                                      const paidAmt = paidTx ? Number(paidTx.PENERIMAAN || 0) : 0;
                                      const isDifferentLegacyRate = !!paidTx && checklistNominal > 0 && paidAmt !== checklistNominal;

                                      return (
                                        <td key={mLabel} className="px-1.5 py-2 text-center">
                                          <button
                                            type="button"
                                            disabled={isSavingCell}
                                            onClick={() => handleToggleChecklistCell(kk, monthNum)}
                                            title={
                                              paidTx
                                                ? `Lunas (${MONTH_LONG[mIdx]} ${checklistYear}) • ${formatCurrency(paidAmt)} tercatat tgl ${formatDate(paidTx.TANGGAL)}${isDifferentLegacyRate ? ' (Tarif lama tetap lunas, kekurangan Rp 0)' : ''}. Klik untuk batalkan.`
                                                : `Klik untuk ceklis & catat ${effectiveChecklistKategori || 'Iuran'} ${MONTH_LONG[mIdx]} ${checklistYear} (${formatCurrency(checklistNominal)})`
                                            }
                                            className={cn(
                                              "w-11 py-1 rounded-lg border inline-flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer disabled:opacity-60",
                                              paidTx
                                                ? isDifferentLegacyRate
                                                  ? "bg-teal-50 border-teal-300 text-teal-800 hover:bg-teal-100"
                                                  : "bg-emerald-100 border-emerald-400 text-emerald-800 hover:bg-emerald-200/80"
                                                : "bg-white border-slate-200 text-slate-300 hover:border-emerald-400 hover:bg-emerald-50/40"
                                            )}
                                          >
                                            {isSavingCell ? (
                                              <Loader2 size={14} className="animate-spin text-emerald-600 my-1" />
                                            ) : paidTx ? (
                                              <>
                                                <Check size={14} className="text-emerald-700 stroke-[3]" />
                                                <span className="text-[9px] font-mono font-bold leading-none">
                                                  {formatCompactRupiah(paidAmt)}
                                                </span>
                                              </>
                                            ) : (
                                              <span className="w-4 h-4 rounded border border-slate-300 bg-slate-50 my-0.5" />
                                            )}
                                          </button>
                                        </td>
                                      );
                                    })}
                                    <td className="px-2 py-2 text-center border-l border-slate-100">
                                      <span
                                        className={cn(
                                          "inline-block px-2 py-0.5 rounded-full text-[10px] font-black font-mono",
                                          rowPaidCount === 12
                                            ? "bg-emerald-100 text-emerald-800"
                                            : rowPaidCount > 0
                                            ? "bg-amber-50 text-amber-800"
                                            : "bg-slate-100 text-slate-400"
                                        )}
                                      >
                                        {rowPaidCount}/12
                                      </span>
                                    </td>
                                  </tr>
                                );
                              })
                            )}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  </div>

                  <div className="px-6 py-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row items-center justify-between gap-2 shrink-0">
                    <p className="text-[11px] text-slate-500 font-medium">
                      Setiap kotak yang diceklis langsung tersimpan otomatis ke <strong>Riwayat Transaksi</strong>.
                    </p>
                    <button
                      type="button"
                      onClick={() => setIsModalOpen(false)}
                      className="px-6 py-2 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs uppercase tracking-wider cursor-pointer"
                    >
                      Selesai & Tutup
                    </button>
                  </div>
                </>
              )}
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* WhatsApp Iuran Reminder Modal */}
      <AnimatePresence>
        {isReminderModalOpen && (
          <div className="fixed inset-0 z-[60] flex items-center justify-center p-4">
            <motion.div 
              initial={{ opacity: 0 }} 
              animate={{ opacity: 1 }} 
              exit={{ opacity: 0 }} 
              onClick={() => !reminderSending && setIsReminderModalOpen(false)}
              className="absolute inset-0 bg-slate-950/60 backdrop-blur-md"
            />
            <motion.div 
              initial={{ opacity: 0, scale: 0.94, y: 18 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 14 }}
              className="relative w-full max-w-2xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[90vh]"
            >
              {/* Header */}
              <div className="bg-emerald-800 p-5 flex justify-between items-center text-white">
                <div className="flex items-center gap-2.5">
                  <div className="w-9 h-9 rounded-xl bg-emerald-700 flex items-center justify-center text-emerald-200 shadow-xs">
                    <MessageSquare size={18} />
                  </div>
                  <div>
                    <h3 className="text-sm font-black uppercase tracking-wider">
                      Kirim Pengingat Iuran via WhatsApp
                    </h3>
                    <div className="flex items-center gap-2 mt-0.5">
                      <span className="inline-flex items-center gap-1 text-[11px] font-bold text-emerald-100 bg-emerald-900/60 px-2 py-0.5 rounded-md">
                        {isMobileOrTablet() ? (
                          <>
                            <Smartphone size={12} className="text-emerald-300" />
                            <span>Mode HP/Tablet: Membuka Aplikasi WhatsApp</span>
                          </>
                        ) : (
                          <>
                            <Laptop size={12} className="text-emerald-300" />
                            <span>Mode Komputer/Laptop: Membuka WhatsApp Web</span>
                          </>
                        )}
                      </span>
                    </div>
                  </div>
                </div>
                {!reminderSending && (
                  <button 
                    onClick={() => setIsReminderModalOpen(false)} 
                    className="p-1.5 hover:bg-emerald-900 rounded-lg text-emerald-200 hover:text-white transition-colors cursor-pointer"
                  >
                    <X size={18} />
                  </button>
                )}
              </div>

              <div className="p-6 space-y-4 overflow-y-auto flex-1">
                {/* Device adaptive helper banner */}
                <div className="p-3 bg-emerald-50/70 border border-emerald-200/80 rounded-xl flex items-start gap-2.5">
                  <MessageSquare size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <p className="text-xs text-emerald-900 leading-relaxed font-medium">
                    Sama seperti di menu Pengaduan & Persuratan, Anda dapat langsung menekan tombol <strong>Kirim WA</strong> untuk membuka 
                    {isMobileOrTablet() ? ' Aplikasi WhatsApp di perangkat Anda' : ' WhatsApp Web di browser komputer Anda'}. Tidak bergantung pada server Fonnte!
                  </p>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Pilih Penerima Pengingat</label>
                  <select 
                    value={reminderTarget}
                    onChange={(e) => setReminderTarget(e.target.value)}
                    className="w-full p-2.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                  >
                    <option value="">-- Pilih Penerima Pengingat --</option>
                    <option value="ALL_WHATSAPP" className="font-bold text-emerald-700 bg-emerald-50">
                      📢 SEMUA WARGA BER-WHATSAPP ({warga.filter(w => !!w.HP_WHATSAPP).length} Warga)
                    </option>
                    <option value="ALL_KK_WHATSAPP" className="font-bold text-blue-700 bg-blue-50">
                      👨‍👩‍👧‍👦 SEMUA KEPALA KELUARGA (1 Per Kartu Keluarga)
                    </option>
                    <option disabled>─────────────── PILIH WARGA TERTENTU ───────────────</option>
                    {warga.map((w: Warga, idx: number) => (
                      <option key={w.ID_WARGA ? `keu-w-${w.ID_WARGA}` : `keu-w-${w.NIK || idx}`} value={w.ID_WARGA || w.NOMOR_KK}>
                        {w.NAMA_LENGKAP} ({w.HP_WHATSAPP ? `WA: ${w.HP_WHATSAPP}` : 'Tanpa No. WA'}) - No. KK: {w.NOMOR_KK}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-[10px] font-black text-slate-500 uppercase tracking-widest">Kustomisasi Pesan Pengingat (Opsional)</label>
                  <textarea 
                    rows={4}
                    value={reminderCustomMessage}
                    onChange={(e) => setReminderCustomMessage(e.target.value)}
                    placeholder="Biarkan kosong untuk menggunakan template pesan standar pengingat iuran kas RT dengan informasi rekening bank..."
                    className="w-full p-3 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-800 outline-none focus:ring-2 focus:ring-emerald-500"
                  />
                  <p className="text-[10px] text-slate-400">
                    Gunakan tag: <code className="text-sky-700 bg-sky-50 px-1 rounded">{'{sapaan_waktu}'}</code>, <code className="text-emerald-700 bg-emerald-50 px-1 rounded">{'{nama}'}</code>, <code className="text-emerald-700 bg-emerald-50 px-1 rounded">{'{bulan}'}</code>, <code className="text-emerald-700 bg-emerald-50 px-1 rounded">{'{nominal}'}</code> untuk isi dinamis.
                  </p>
                </div>

                {/* Recipient list & manual action when multiple are selected */}
                {reminderTarget && (reminderTarget === 'ALL_WHATSAPP' || reminderTarget === 'ALL_KK_WHATSAPP') && (
                  <div className="space-y-2 pt-2 border-t border-slate-100">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-bold text-slate-700">
                        Daftar Penerima ({reminderRecipientList.length} Warga):
                      </span>
                      <span className="text-[11px] font-bold text-emerald-700">
                        {sentViaWebIds.size} dari {reminderRecipientList.length} dikirim via WA
                      </span>
                    </div>

                    <div className="max-h-48 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-xl bg-slate-50/50">
                      {reminderRecipientList.length === 0 ? (
                        <p className="p-4 text-center text-xs text-slate-400 font-medium">Tidak ada warga dengan nomor WhatsApp.</p>
                      ) : (
                        reminderRecipientList.map((rw, rIdx) => {
                          const id = String(rw.ID_WARGA || rw.NOMOR_KK || rw.NIK || rIdx);
                          const isSent = sentViaWebIds.has(id);
                          return (
                            <div key={id} className="p-2.5 flex items-center justify-between gap-3 hover:bg-white transition-colors">
                              <div className="min-w-0">
                                <p className="text-xs font-bold text-slate-800 truncate">{rw.NAMA_LENGKAP}</p>
                                <p className="text-[10px] text-slate-500 font-mono">
                                  {formatPhoneDisplay(rw.HP_WHATSAPP || '')} • KK: {rw.NOMOR_KK || '-'}
                                </p>
                              </div>
                              <button
                                type="button"
                                onClick={() => handleSendReminderViaWeb(rw)}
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
                        })
                      )}
                    </div>
                  </div>
                )}

                {/* Single recipient preview */}
                {reminderTarget && reminderTarget !== 'ALL_WHATSAPP' && reminderTarget !== 'ALL_KK_WHATSAPP' && (
                  <div className="p-3 bg-slate-100 rounded-xl space-y-1.5 border border-slate-200">
                    <div className="flex items-center justify-between text-xs font-bold text-slate-700">
                      <span>Pratinjau Pesan yang Akan Terkirim:</span>
                      <span className="text-[11px] text-emerald-700 font-medium font-mono">
                        {warga.find(w => w.ID_WARGA === reminderTarget || w.NOMOR_KK === reminderTarget)?.HP_WHATSAPP || 'Nomor WA'}
                      </span>
                    </div>
                    <pre className="text-[11px] font-sans text-slate-700 whitespace-pre-wrap bg-white p-3 rounded-lg border border-slate-200 max-h-36 overflow-y-auto leading-relaxed">
                      {getReminderMessage(warga.find(w => w.ID_WARGA === reminderTarget || w.NOMOR_KK === reminderTarget)?.NAMA_LENGKAP || 'Warga')}
                    </pre>
                  </div>
                )}
              </div>

              {/* Bottom Action Buttons */}
              <div className="p-4 bg-slate-50 border-t border-slate-200 flex flex-col sm:flex-row justify-between items-center gap-3">
                <button 
                  disabled={reminderSending}
                  onClick={() => setIsReminderModalOpen(false)}
                  className="w-full sm:w-auto px-5 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-bold text-xs uppercase tracking-wider hover:bg-slate-100 disabled:opacity-50 cursor-pointer"
                >
                  Tutup
                </button>

                <div className="flex items-center gap-2 w-full sm:w-auto">
                  {/* Option 1: Direct Kirim via WA Web / App (Single target) */}
                  {reminderTarget && reminderTarget !== 'ALL_WHATSAPP' && reminderTarget !== 'ALL_KK_WHATSAPP' && (
                    <button 
                      type="button"
                      disabled={reminderSending || !reminderTarget}
                      onClick={() => handleSendReminderViaWeb()}
                      className="flex-1 sm:flex-initial px-5 py-2.5 rounded-xl bg-emerald-600 text-white font-bold text-xs uppercase tracking-wider hover:bg-emerald-700 transition-all shadow-md shadow-emerald-600/20 flex items-center justify-center gap-2 cursor-pointer active:scale-95"
                      title={isMobileOrTablet() ? "Buka di Aplikasi WhatsApp" : "Buka di WhatsApp Web"}
                    >
                      <MessageSquare size={15} />
                      <span>{isMobileOrTablet() ? 'Kirim via WhatsApp App' : 'Kirim via WA Web'}</span>
                    </button>
                  )}

                  {/* Option 2: Kirim via Bot Fonnte (Background queue) */}
                  <button 
                    disabled={reminderSending || !reminderTarget}
                    onClick={handleSendReminderWA}
                    className="flex-1 sm:flex-initial px-4 py-2.5 rounded-xl bg-slate-800 text-white font-bold text-xs uppercase tracking-wider hover:bg-slate-900 transition-all shadow-md flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                    title="Kirim otomatis ke antrean server background bot Fonnte"
                  >
                    {reminderSending ? (
                      <>
                        <Loader2 size={15} className="animate-spin" />
                        <span>Mengirim Bot...</span>
                      </>
                    ) : (
                      <>
                        <Send size={15} className="text-emerald-400" />
                        <span>Kirim via Bot Fonnte</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Konfirmasi Import Transaksi */}
      <AnimatePresence>
        {pendingImportItems && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !importing && setPendingImportItems(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-6 space-y-4 border border-slate-200 z-10"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-xl bg-emerald-100 text-emerald-700 flex items-center justify-center shrink-0">
                  <FileUp size={20} />
                </div>
                <div>
                  <h3 className="text-sm font-bold text-slate-800">Konfirmasi Import Transaksi</h3>
                  <p className="text-xs text-slate-500">
                    Ditemukan <strong>{pendingImportItems.length}</strong> transaksi valid dari file.
                  </p>
                </div>
              </div>
              <p className="text-xs text-slate-600 leading-relaxed bg-slate-50 p-3 rounded-xl border border-slate-200">
                Seluruh transaksi akan ditambahkan ke buku kas RT dan saldo kas/bank akan dihitung ulang secara otomatis.
              </p>
              {importSkippedCount > 0 && (
                <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200 space-y-1">
                  <p className="font-semibold">
                    Catatan: {importSkippedCount} baris dilewati otomatis karena format atau nominal tidak valid.
                  </p>
                  {importSkipReasons.length > 0 && (
                    <ul className="list-disc list-inside text-[11px] text-amber-900/90 space-y-0.5">
                      {importSkipReasons.slice(0, 5).map((r, rIdx) => (
                        <li key={rIdx}>{r}</li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  disabled={importing}
                  onClick={() => {
                    setPendingImportItems(null);
                    setImportSkippedCount(0);
                    setImportSkipReasons([]);
                  }}
                  className="px-4 py-2 rounded-xl border border-slate-200 text-xs font-bold text-slate-600 hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={importing}
                  onClick={confirmImportTransaksi}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  {importing ? <Loader2 size={14} className="animate-spin" /> : <Check size={14} />}
                  <span>{importing ? 'Mengimport...' : 'Lanjutkan Import'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Modal Konfirmasi Batalkan Ceklis Pembayaran */}
      <AnimatePresence>
        {pendingUncheckTx && (
          <div className="fixed inset-0 z-[80] flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => !unchecking && setPendingUncheckTx(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 12 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 12 }}
              className="relative w-full max-w-sm bg-white rounded-2xl shadow-2xl p-6 space-y-4 border border-rose-100 z-10"
            >
              <div className="w-11 h-11 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center mx-auto">
                <Trash2 size={20} />
              </div>
              <div className="text-center space-y-1.5">
                <h3 className="text-base font-bold text-slate-800">Batalkan Pembayaran Terceklis?</h3>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Transaksi <strong>{pendingUncheckTx.kategori}</strong> bulan{' '}
                  <strong>{pendingUncheckTx.monthLabel}</strong> atas nama{' '}
                  <strong>{pendingUncheckTx.kkName}</strong> sebesar{' '}
                  <strong className="font-mono">{formatCurrency(pendingUncheckTx.tx.PENERIMAAN)}</strong> akan dihapus dari riwayat kas.
                </p>
              </div>
              <div className="flex gap-2.5 pt-2">
                <button
                  type="button"
                  disabled={unchecking}
                  onClick={() => setPendingUncheckTx(null)}
                  className="flex-1 py-2.5 rounded-xl border border-slate-200 text-slate-600 text-xs font-bold uppercase tracking-wider hover:bg-slate-50 cursor-pointer disabled:opacity-50"
                >
                  Batal
                </button>
                <button
                  type="button"
                  disabled={unchecking}
                  onClick={handleConfirmUncheck}
                  className="flex-1 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold uppercase tracking-wider cursor-pointer disabled:opacity-50 flex items-center justify-center gap-1.5"
                >
                  {unchecking ? <Loader2 size={14} className="animate-spin" /> : null}
                  <span>{unchecking ? 'Menghapus...' : 'Ya, Batalkan'}</span>
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}

function BalanceCard({ title, amount, icon: Icon, color, accent, dark }: any) {
  return (
    <div className={cn(
      "p-6 rounded-xl transition-transform hover:-translate-y-1 flex flex-col justify-between h-40",
      color,
      !dark && "border border-slate-200"
    )}>
      <div className="flex items-center justify-between">
        <div className={cn("p-2 rounded-lg shadow-sm border", dark ? "bg-white/10 border-white/20 text-white" : "bg-slate-50 border-slate-200 text-slate-500")}>
          <Icon size={20} />
        </div>
        <div className={cn("w-2 h-2 rounded-full", dark ? "bg-emerald-400" : "bg-emerald-400 animate-pulse")}></div>
      </div>
      <div>
        <p className={cn("text-[10px] font-black uppercase tracking-widest mb-1 opacity-60", dark ? "text-emerald-400" : "text-slate-400")}>{title}</p>
        <h4 className={cn("text-2xl font-black font-mono tracking-tight", dark ? "text-white" : "text-slate-800", accent)}>{formatCurrency(amount)}</h4>
      </div>
    </div>
  );
}
