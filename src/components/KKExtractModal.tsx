import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Upload,
  FileImage,
  FileText,
  Sparkles,
  Loader2,
  CheckCircle2,
  AlertTriangle,
  AlertCircle,
  Plus,
  Trash2,
  Users,
  RefreshCw,
  Check,
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { api } from '../services/api';
import { compressImageFile } from '../utils/imageHelper';
import { formatIndonesianPhone, validateIndonesianPhone } from '../utils/phoneHelper';
import { cn, getLocalDateYMD } from '../lib/utils';
import {
  AGAMA_OPTIONS,
  PENDIDIKAN_OPTIONS,
  PEKERJAAN_OPTIONS,
  STATUS_PERKAWINAN_OPTIONS,
  STATUS_HUBUNGAN_OPTIONS,
  GOLONGAN_DARAH_OPTIONS,
  STATUS_WARGA_OPTIONS,
  KETERANGAN_OPTIONS,
} from '../constants/warga';

interface KKHeaderData {
  NOMOR_KK: string;
  ALAMAT: string;
  RT: string;
  RW: string;
  DESA_KELURAHAN: string;
  KECAMATAN: string;
  KABUPATEN_KOTA: string;
  PROVINSI: string;
}

interface ExtractedMember {
  localId: string;
  selected: boolean;
  NIK: string;
  NAMA_LENGKAP: string;
  JENIS_KELAMIN: 'Laki-laki' | 'Perempuan';
  TEMPAT_LAHIR: string;
  TANGGAL_LAHIR: string;
  AGAMA: string;
  PENDIDIKAN: string;
  PEKERJAAN: string;
  GOLONGAN_DARAH: string;
  STATUS_PERKAWINAN: string;
  HUBUNGAN_KELUARGA: string;
  KEWARGANEGARAAN: 'WNI' | 'WNA';
  NOMOR_PASPOR: string;
  NOMOR_KITAS_KITAP: string;
  NAMA_AYAH: string;
  NAMA_IBU: string;
  HP_WHATSAPP: string;
  STATUS_WARGA: string;
  KETERANGAN: string;
}

interface KKExtractModalProps {
  isOpen: boolean;
  onClose: () => void;
  existingNiks: Set<string>;
  defaultRt?: string;
  defaultRw?: string;
  defaultDesa?: string;
  defaultKecamatan?: string;
  defaultKabupaten?: string;
  defaultProvinsi?: string;
  onSaved: (count: number, message: string) => void;
  onNotify: (type: 'success' | 'error', text: string) => void;
}

const EMPTY_KK_HEADER: KKHeaderData = {
  NOMOR_KK: '',
  ALAMAT: '',
  RT: '',
  RW: '',
  DESA_KELURAHAN: '',
  KECAMATAN: '',
  KABUPATEN_KOTA: '',
  PROVINSI: '',
};

const createEmptyMember = (): ExtractedMember => ({
  localId: 'kk-' + Math.random().toString(36).substring(2, 10),
  selected: true,
  NIK: '',
  NAMA_LENGKAP: '',
  JENIS_KELAMIN: 'Laki-laki',
  TEMPAT_LAHIR: '',
  TANGGAL_LAHIR: '',
  AGAMA: 'Islam',
  PENDIDIKAN: 'SLTA/Sederajat',
  PEKERJAAN: 'Karyawan Swasta',
  GOLONGAN_DARAH: 'TIDAK TAHU',
  STATUS_PERKAWINAN: 'Belum Kawin',
  HUBUNGAN_KELUARGA: 'Anak',
  KEWARGANEGARAAN: 'WNI',
  NOMOR_PASPOR: '',
  NOMOR_KITAS_KITAP: '',
  NAMA_AYAH: '',
  NAMA_IBU: '',
  HP_WHATSAPP: '',
  STATUS_WARGA: 'Asli',
  KETERANGAN: 'Umum',
});

export default function KKExtractModal({
  isOpen,
  onClose,
  existingNiks,
  defaultRt = '',
  defaultRw = '',
  defaultDesa = '',
  defaultKecamatan = '',
  defaultKabupaten = '',
  defaultProvinsi = '',
  onSaved,
  onNotify,
}: KKExtractModalProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const [extracting, setExtracting] = useState(false);
  const [saving, setSaving] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractNotes, setExtractNotes] = useState<string>('');
  const [hasExtracted, setHasExtracted] = useState(false);
  const [kkHeader, setKkHeader] = useState<KKHeaderData>(EMPTY_KK_HEADER);
  const [members, setMembers] = useState<ExtractedMember[]>([]);

  useEffect(() => {
    return () => {
      if (previewUrl) URL.revokeObjectURL(previewUrl);
    };
  }, [previewUrl]);

  const resetState = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setSelectedFile(null);
    setPreviewUrl(null);
    setExtracting(false);
    setSaving(false);
    setExtractError(null);
    setExtractNotes('');
    setHasExtracted(false);
    setKkHeader(EMPTY_KK_HEADER);
    setMembers([]);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleClose = () => {
    if (extracting || saving) return;
    resetState();
    onClose();
  };

  const fileToBase64 = (file: File): Promise<{ base64: string; mimeType: string }> => {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = String(reader.result || '');
        const match = result.match(/^data:([^;]+);base64,(.+)$/i);
        if (match) {
          resolve({ mimeType: match[1], base64: match[2] });
        } else {
          reject(new Error('Gagal membaca berkas.'));
        }
      };
      reader.onerror = () => reject(new Error('Gagal membaca berkas.'));
      reader.readAsDataURL(file);
    });
  };

  const runExtraction = async (file: File) => {
    const mime = (file.type || '').toLowerCase();
    const lowerName = file.name.toLowerCase();
    const isPdf = mime === 'application/pdf' || lowerName.endsWith('.pdf');
    const isHeic = mime.includes('heic') || mime.includes('heif') || lowerName.endsWith('.heic') || lowerName.endsWith('.heif');
    const isImage = mime.startsWith('image/') || isHeic;

    if (!isPdf && !isImage) {
      setExtractError('Format berkas tidak didukung. Unggah gambar (JPG, PNG, WEBP) atau PDF Kartu Keluarga.');
      return;
    }

    if (file.size > 15 * 1024 * 1024) {
      setExtractError('Ukuran berkas melebihi batas maksimal 15 MB.');
      return;
    }

    setSelectedFile(file);
    setExtractError(null);
    setExtractNotes('');

    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (isImage && !isHeic) {
      setPreviewUrl(URL.createObjectURL(file));
    } else {
      setPreviewUrl(null);
    }

    setExtracting(true);
    try {
      let base64Payload = '';
      let mimeType = isPdf ? 'application/pdf' : isHeic ? 'image/heic' : mime || 'image/jpeg';

      if (isImage && !isHeic) {
        try {
          const compressedDataUrl = await compressImageFile(file, 1800, 0.9);
          const match = compressedDataUrl.match(/^data:([^;]+);base64,(.+)$/i);
          if (match) {
            mimeType = match[1];
            base64Payload = match[2];
          } else {
            const fallback = await fileToBase64(file);
            mimeType = fallback.mimeType;
            base64Payload = fallback.base64;
          }
        } catch {
          const fallback = await fileToBase64(file);
          mimeType = fallback.mimeType;
          base64Payload = fallback.base64;
        }
      } else if (isHeic) {
        const rawRead = await fileToBase64(file);
        mimeType = rawRead.mimeType || 'image/heic';
        base64Payload = rawRead.base64;
      } else {
        const pdfRead = await fileToBase64(file);
        base64Payload = pdfRead.base64;
        mimeType = 'application/pdf';
      }

      const res: any = await api.extractWargaFromKK({
        fileBase64: base64Payload,
        mimeType,
        fileName: file.name,
      });

      if (!res || res.success === false) {
        throw new Error(res?.message || 'Gagal mengekstrak data dari Kartu Keluarga.');
      }

      const kk = res.kk || {};
      setKkHeader({
        NOMOR_KK: String(kk.NOMOR_KK || '').replace(/\D/g, ''),
        ALAMAT: String(kk.ALAMAT || '').trim(),
        RT: String(kk.RT || defaultRt || '').replace(/\D/g, '').slice(0, 3),
        RW: String(kk.RW || defaultRw || '').replace(/\D/g, '').slice(0, 3),
        DESA_KELURAHAN: String(kk.DESA_KELURAHAN || defaultDesa || '').trim(),
        KECAMATAN: String(kk.KECAMATAN || defaultKecamatan || '').trim(),
        KABUPATEN_KOTA: String(kk.KABUPATEN_KOTA || defaultKabupaten || '').trim(),
        PROVINSI: String(kk.PROVINSI || defaultProvinsi || '').trim(),
      });

      const rawMembers = Array.isArray(res.members) ? res.members : [];
      const mappedMembers: ExtractedMember[] = rawMembers.map((m: any, idx: number) => {
        const cleanNik = String(m.NIK || '').replace(/\D/g, '');
        const alreadyExists = Boolean(cleanNik && existingNiks.has(cleanNik));
        return {
          localId: `kk-${Date.now()}-${idx}`,
          selected: !alreadyExists,
          NIK: cleanNik,
          NAMA_LENGKAP: String(m.NAMA_LENGKAP || '').trim(),
          JENIS_KELAMIN: m.JENIS_KELAMIN === 'Perempuan' ? 'Perempuan' : 'Laki-laki',
          TEMPAT_LAHIR: String(m.TEMPAT_LAHIR || '').trim(),
          TANGGAL_LAHIR: String(m.TANGGAL_LAHIR || '').trim(),
          AGAMA: String(m.AGAMA || 'Islam').trim(),
          PENDIDIKAN: String(m.PENDIDIKAN || 'Tamat SD/Sederajat').trim(),
          PEKERJAAN: String(m.PEKERJAAN || 'Belum/Tidak Bekerja').trim(),
          GOLONGAN_DARAH: String(m.GOLONGAN_DARAH || 'TIDAK TAHU').trim(),
          STATUS_PERKAWINAN: String(m.STATUS_PERKAWINAN || 'Belum Kawin').trim(),
          HUBUNGAN_KELUARGA: String(m.HUBUNGAN_KELUARGA || 'Anak').trim(),
          KEWARGANEGARAAN: m.KEWARGANEGARAAN === 'WNA' ? 'WNA' : 'WNI',
          NOMOR_PASPOR: String(m.NOMOR_PASPOR || '').trim(),
          NOMOR_KITAS_KITAP: String(m.NOMOR_KITAS_KITAP || '').trim(),
          NAMA_AYAH: String(m.NAMA_AYAH || '').trim(),
          NAMA_IBU: String(m.NAMA_IBU || '').trim(),
          HP_WHATSAPP: '',
          STATUS_WARGA: 'Asli',
          KETERANGAN: 'Umum',
        };
      });

      setMembers(mappedMembers);
      setExtractNotes(String(res.notes || '').trim());
      setHasExtracted(true);
    } catch (err: any) {
      setExtractError(err.message || 'Gagal mengekstrak data Kartu Keluarga.');
      setHasExtracted(false);
    } finally {
      setExtracting(false);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      runExtraction(file);
    }
    if (e.target) e.target.value = '';
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    if (extracting || saving) return;
    const file = e.dataTransfer.files?.[0];
    if (file) {
      runExtraction(file);
    }
  };

  const updateMemberField = (localId: string, field: keyof ExtractedMember, value: any) => {
    setMembers((prev) =>
      prev.map((m) => {
        if (m.localId !== localId) return m;
        if (field === 'NIK') {
          return { ...m, NIK: String(value || '').replace(/\D/g, '').slice(0, 16) };
        }
        return { ...m, [field]: value };
      })
    );
  };

  const toggleAllMembers = (selected: boolean) => {
    setMembers((prev) => prev.map((m) => ({ ...m, selected })));
  };

  const removeMemberRow = (localId: string) => {
    setMembers((prev) => prev.filter((m) => m.localId !== localId));
  };

  const addManualRow = () => {
    setMembers((prev) => [...prev, createEmptyMember()]);
  };

  const selectedMembers = members.filter((m) => m.selected);
  const existingConflictCount = selectedMembers.filter(
    (m) => m.NIK && existingNiks.has(m.NIK)
  ).length;

  const handleSaveSelected = async () => {
    if (selectedMembers.length === 0) {
      onNotify('error', 'Pilih minimal 1 anggota keluarga untuk disimpan.');
      return;
    }

    const cleanKK = String(kkHeader.NOMOR_KK || '').replace(/\D/g, '');
    if (!/^\d{16}$/.test(cleanKK)) {
      onNotify('error', 'Nomor KK harus terdiri dari 16 digit angka.');
      return;
    }

    const todayYmd = getLocalDateYMD();
    const seenInBatch = new Set<string>();
    for (let i = 0; i < selectedMembers.length; i++) {
      const m = selectedMembers[i];
      if (!m.NAMA_LENGKAP.trim()) {
        onNotify('error', `Nama Lengkap anggota #${i + 1} yang dipilih tidak boleh kosong.`);
        return;
      }
      if (!/^\d{16}$/.test(m.NIK)) {
        onNotify('error', `NIK untuk "${m.NAMA_LENGKAP}" harus 16 digit angka.`);
        return;
      }
      if (seenInBatch.has(m.NIK)) {
        onNotify('error', `Terdapat duplikasi NIK (${m.NIK}) pada daftar anggota terpilih.`);
        return;
      }
      seenInBatch.add(m.NIK);

      if (m.TANGGAL_LAHIR.trim()) {
        if (!/^\d{4}-\d{2}-\d{2}$/.test(m.TANGGAL_LAHIR) || m.TANGGAL_LAHIR > todayYmd) {
          onNotify('error', `Tanggal lahir "${m.NAMA_LENGKAP}" tidak valid atau melebihi hari ini.`);
          return;
        }
      }

      if (m.HP_WHATSAPP.trim()) {
        const phoneErr = validateIndonesianPhone(m.HP_WHATSAPP, false);
        if (phoneErr) {
          onNotify('error', `${m.NAMA_LENGKAP}: ${phoneErr}`);
          return;
        }
      }
    }

    setSaving(true);
    try {
      const itemsToSave = selectedMembers.map((m, idx) => ({
        ID_WARGA: `KK-${Date.now().toString(36)}-${idx}-${Math.random().toString(36).substring(2, 6)}`,
        NOMOR_KK: cleanKK,
        NIK: m.NIK,
        NAMA_LENGKAP: m.NAMA_LENGKAP.trim(),
        TEMPAT_LAHIR: m.TEMPAT_LAHIR.trim(),
        TANGGAL_LAHIR: m.TANGGAL_LAHIR,
        JENIS_KELAMIN: m.JENIS_KELAMIN,
        AGAMA: m.AGAMA || 'Islam',
        PENDIDIKAN: m.PENDIDIKAN || 'Tamat SD/Sederajat',
        PEKERJAAN: m.PEKERJAAN || 'Belum/Tidak Bekerja',
        GOLONGAN_DARAH: m.GOLONGAN_DARAH || 'TIDAK TAHU',
        STATUS_PERKAWINAN: m.STATUS_PERKAWINAN || 'Belum Kawin',
        HUBUNGAN_KELUARGA: m.HUBUNGAN_KELUARGA || 'Anak',
        KEWARGANEGARAAN: m.KEWARGANEGARAAN || 'WNI',
        NOMOR_PASPOR: m.NOMOR_PASPOR.trim(),
        NOMOR_KITAS_KITAP: m.NOMOR_KITAS_KITAP.trim(),
        NAMA_AYAH: m.NAMA_AYAH.trim(),
        NAMA_IBU: m.NAMA_IBU.trim(),
        ALAMAT: kkHeader.ALAMAT.trim(),
        RT: kkHeader.RT.trim(),
        RW: kkHeader.RW.trim(),
        DESA_KELURAHAN: kkHeader.DESA_KELURAHAN.trim(),
        KECAMATAN: kkHeader.KECAMATAN.trim(),
        KABUPATEN_KOTA: kkHeader.KABUPATEN_KOTA.trim(),
        PROVINSI: kkHeader.PROVINSI.trim(),
        HP_WHATSAPP: m.HP_WHATSAPP ? formatIndonesianPhone(m.HP_WHATSAPP) : '',
        STATUS_RUMAH: 'Milik Sendiri',
        KETERANGAN_TINGGAL: 'Mukim',
        BPJS: '',
        BANTUAN_SOSIAL: '',
        KENDARAAN: '',
        STATUS_WARGA: m.STATUS_WARGA || 'Asli',
        KETERANGAN: m.KETERANGAN || 'Umum',
        CREATED_AT: new Date().toISOString(),
      }));

      const res: any = await api.fetch('importWarga', { items: itemsToSave });
      if (!res || res.success === false) {
        throw new Error(res?.message || 'Gagal menyimpan data warga hasil ekstraksi KK.');
      }

      const savedCount = itemsToSave.length;
      const msg =
        res.message || `Berhasil menyimpan ${savedCount} data warga dari Kartu Keluarga.`;
      resetState();
      onSaved(savedCount, msg);
    } catch (err: any) {
      onNotify('error', err.message || 'Gagal menyimpan data ke sistem.');
    } finally {
      setSaving(false);
    }
  };

  if (!isOpen) return null;

  return (
    <AnimatePresence>
      <div className="fixed inset-0 z-[70] flex items-center justify-center p-3 sm:p-5">
        <motion.div
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={handleClose}
          className="absolute inset-0 bg-slate-950/65 backdrop-blur-sm"
        />
        <motion.div
          initial={{ opacity: 0, scale: 0.95, y: 14 }}
          animate={{ opacity: 1, scale: 1, y: 0 }}
          exit={{ opacity: 0, scale: 0.96, y: 10 }}
          className="relative w-full max-w-6xl bg-white rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[93vh] border border-slate-200"
        >
          {/* Modal Header */}
          <div className="bg-brand-sidebar px-6 py-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="p-2.5 rounded-xl bg-emerald-500/20 text-emerald-300 border border-emerald-400/20">
                <Sparkles size={20} />
              </div>
              <div>
                <h3 className="text-base sm:text-lg font-bold text-white tracking-tight">
                  Ekstrak Data Warga dari Kartu Keluarga (KK)
                </h3>
                <p className="text-[11px] text-brand-sidebar-text font-medium">
                  Unggah foto (JPG, PNG, WEBP) atau dokumen PDF Kartu Keluarga untuk pengisian otomatis
                </p>
              </div>
            </div>
            <button
              type="button"
              disabled={extracting || saving}
              onClick={handleClose}
              className="p-2 rounded-lg bg-brand-sidebar-hover text-brand-sidebar-text hover:text-white transition-colors disabled:opacity-40 cursor-pointer"
              title="Tutup"
            >
              <X size={18} />
            </button>
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".jpg,.jpeg,.png,.webp,.heic,.pdf,image/*,application/pdf"
            onChange={handleFileChange}
            className="hidden"
          />

          {/* Modal Body */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6 bg-slate-50/70">
            {/* Upload / Preview Strip */}
            {!hasExtracted ? (
              <div className="space-y-4">
                <div
                  onDragOver={(e) => {
                    e.preventDefault();
                    setIsDragging(true);
                  }}
                  onDragLeave={() => setIsDragging(false)}
                  onDrop={handleDrop}
                  onClick={() => !extracting && fileInputRef.current?.click()}
                  className={cn(
                    'border-2 border-dashed rounded-2xl p-8 sm:p-12 text-center transition-all cursor-pointer bg-white',
                    isDragging
                      ? 'border-emerald-500 bg-emerald-50/60 scale-[0.99]'
                      : 'border-slate-300 hover:border-brand-primary hover:bg-slate-50/60',
                    extracting && 'pointer-events-none opacity-80'
                  )}
                >
                  {extracting ? (
                    <div className="space-y-4 max-w-md mx-auto">
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-emerald-100 text-emerald-700 flex items-center justify-center">
                        <Loader2 size={32} className="animate-spin" />
                      </div>
                      <div className="space-y-1">
                        <h4 className="text-base font-bold text-slate-800">
                          Membaca &amp; Mengekstrak Kartu Keluarga...
                        </h4>
                        <p className="text-xs text-slate-500">
                          Sistem sedang mengenali Nomor KK, alamat, serta seluruh data anggota keluarga dari berkas{' '}
                          <span className="font-bold text-slate-700">{selectedFile?.name}</span>.
                        </p>
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-4 max-w-lg mx-auto">
                      <div className="w-16 h-16 mx-auto rounded-2xl bg-brand-primary/10 text-brand-primary flex items-center justify-center">
                        <Upload size={30} />
                      </div>
                      <div className="space-y-1.5">
                        <h4 className="text-base font-bold text-slate-800">
                          Pilih atau Seret Berkas Kartu Keluarga (Gambar / PDF)
                        </h4>
                        <p className="text-xs text-slate-500 leading-relaxed">
                          Mendukung format <span className="font-bold text-slate-700">JPG, PNG, WEBP, atau PDF</span> (maks. 15 MB).
                          Pastikan seluruh tabel anggota dan Nomor KK terlihat jelas tanpa terpotong.
                        </p>
                      </div>
                      <div className="pt-2 flex flex-wrap items-center justify-center gap-2">
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">
                          <FileImage size={14} className="text-emerald-600" /> Foto / Scan KK
                        </span>
                        <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-100 text-slate-600 text-[11px] font-bold">
                          <FileText size={14} className="text-rose-600" /> Dokumen PDF KK
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {extractError && (
                  <div className="p-4 rounded-xl bg-rose-50 border border-rose-200 flex items-start gap-3">
                    <AlertCircle size={18} className="text-rose-600 shrink-0 mt-0.5" />
                    <div className="flex-1 space-y-2">
                      <p className="text-xs font-bold text-rose-800">{extractError}</p>
                      {selectedFile && !extracting && (
                        <button
                          type="button"
                          onClick={() => runExtraction(selectedFile)}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-rose-600 text-white text-[11px] font-bold hover:bg-rose-700 transition-colors cursor-pointer"
                        >
                          <RefreshCw size={13} /> Coba Ekstrak Ulang
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            ) : (
              /* Step 2: Review & Edit Extracted Data */
              <div className="space-y-6">
                {/* Top File + Summary Banner */}
                <div className="bg-white p-4 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-4 shadow-xs">
                  <div className="flex items-center gap-3 min-w-0">
                    {previewUrl ? (
                      <img
                        src={previewUrl}
                        alt="Pratinjau KK"
                        className="w-16 h-12 object-cover rounded-lg border border-slate-200 shrink-0"
                      />
                    ) : (
                      <div className="w-12 h-12 rounded-lg bg-rose-50 border border-rose-200 text-rose-600 flex items-center justify-center shrink-0">
                        <FileText size={22} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase">
                          <CheckCircle2 size={11} /> Ekstraksi Berhasil
                        </span>
                        <span className="text-xs font-bold text-slate-800 truncate max-w-xs">
                          {selectedFile?.name}
                        </span>
                      </div>
                      <p className="text-[11px] text-slate-500 mt-1">
                        Terdeteksi <span className="font-bold text-slate-800">{members.length} anggota keluarga</span>. Periksa dan lengkapi kolom bila ada yang kurang tepat sebelum menyimpan.
                      </p>
                      {extractNotes && (
                        <p className="text-[11px] text-amber-700 mt-1 font-medium">
                          Catatan pembacaan: {extractNotes}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={extracting || saving}
                      onClick={() => fileInputRef.current?.click()}
                      className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-xs font-bold text-slate-700 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Upload size={14} />
                      <span>Unggah Berkas Lain</span>
                    </button>
                  </div>
                </div>

                {/* KK Header Fields */}
                <div className="bg-white rounded-xl border border-slate-200 p-5 space-y-4 shadow-xs">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                    <div>
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                        1. Data Kepala &amp; Alamat Kartu Keluarga
                      </h4>
                      <p className="text-[11px] text-slate-500">
                        Berlaku otomatis untuk seluruh anggota keluarga yang dipilih di bawah
                      </p>
                    </div>
                    <span
                      className={cn(
                        'text-[10px] font-bold px-2.5 py-1 rounded-md',
                        /^\d{16}$/.test(kkHeader.NOMOR_KK)
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-amber-50 text-amber-700 border border-amber-200'
                      )}
                    >
                      No. KK: {kkHeader.NOMOR_KK.length}/16 Digit
                    </span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Nomor KK (16 Digit) *
                      </label>
                      <input
                        type="text"
                        maxLength={16}
                        value={kkHeader.NOMOR_KK}
                        onChange={(e) =>
                          setKkHeader((prev) => ({
                            ...prev,
                            NOMOR_KK: e.target.value.replace(/\D/g, '').slice(0, 16),
                          }))
                        }
                        placeholder="16 digit Nomor KK"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-mono font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Alamat Lengkap
                      </label>
                      <input
                        type="text"
                        value={kkHeader.ALAMAT}
                        onChange={(e) => setKkHeader((prev) => ({ ...prev, ALAMAT: e.target.value }))}
                        placeholder="Nama jalan / dusun / perumahan"
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                          RT
                        </label>
                        <input
                          type="text"
                          maxLength={3}
                          value={kkHeader.RT}
                          onChange={(e) => setKkHeader((prev) => ({ ...prev, RT: e.target.value.replace(/\D/g, '').slice(0, 3) }))}
                          placeholder="004"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                        />
                      </div>
                      <div>
                        <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                          RW
                        </label>
                        <input
                          type="text"
                          maxLength={3}
                          value={kkHeader.RW}
                          onChange={(e) => setKkHeader((prev) => ({ ...prev, RW: e.target.value.replace(/\D/g, '').slice(0, 3) }))}
                          placeholder="003"
                          className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                        />
                      </div>
                    </div>

                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Desa / Kelurahan
                      </label>
                      <input
                        type="text"
                        value={kkHeader.DESA_KELURAHAN}
                        onChange={(e) =>
                          setKkHeader((prev) => ({ ...prev, DESA_KELURAHAN: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Kecamatan
                      </label>
                      <input
                        type="text"
                        value={kkHeader.KECAMATAN}
                        onChange={(e) =>
                          setKkHeader((prev) => ({ ...prev, KECAMATAN: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Kabupaten / Kota
                      </label>
                      <input
                        type="text"
                        value={kkHeader.KABUPATEN_KOTA}
                        onChange={(e) =>
                          setKkHeader((prev) => ({ ...prev, KABUPATEN_KOTA: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                    <div>
                      <label className="text-[10px] font-bold text-slate-500 uppercase tracking-wider block mb-1">
                        Provinsi
                      </label>
                      <input
                        type="text"
                        value={kkHeader.PROVINSI}
                        onChange={(e) =>
                          setKkHeader((prev) => ({ ...prev, PROVINSI: e.target.value }))
                        }
                        className="w-full px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none focus:ring-1 focus:ring-brand-primary"
                      />
                    </div>
                  </div>
                </div>

                {/* Members Section */}
                <div className="space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <Users size={16} className="text-brand-primary" />
                      <h4 className="text-xs font-black uppercase tracking-wider text-slate-800">
                        2. Daftar Anggota Keluarga ({selectedMembers.length}/{members.length} Dipilih)
                      </h4>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() => toggleAllMembers(true)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Pilih Semua
                      </button>
                      <button
                        type="button"
                        onClick={() => toggleAllMembers(false)}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-[11px] font-bold text-slate-700 hover:bg-slate-50 cursor-pointer"
                      >
                        Batalkan Semua
                      </button>
                      <button
                        type="button"
                        onClick={addManualRow}
                        className="px-3 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] font-bold text-emerald-800 hover:bg-emerald-100 flex items-center gap-1 cursor-pointer"
                      >
                        <Plus size={13} /> Tambah Baris
                      </button>
                    </div>
                  </div>

                  {existingConflictCount > 0 && (
                    <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex items-center gap-2 text-xs text-amber-800 font-medium">
                      <AlertTriangle size={16} className="text-amber-600 shrink-0" />
                      <span>
                        Ada {existingConflictCount} anggota terpilih dengan NIK yang sudah terdaftar di sistem — data lama dengan NIK tersebut akan diperbarui.
                      </span>
                    </div>
                  )}

                  {members.length === 0 ? (
                    <div className="bg-white rounded-xl border border-slate-200 p-8 text-center text-xs text-slate-500">
                      Belum ada anggota keluarga di daftar. Klik <strong>Tambah Baris</strong> atau unggah ulang berkas KK.
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {members.map((m, idx) => {
                        const nikValid = /^\d{16}$/.test(m.NIK);
                        const isExistingNik = Boolean(m.NIK && existingNiks.has(m.NIK));
                        const pendidikanHasExact = (PENDIDIKAN_OPTIONS as readonly string[]).includes(
                          m.PENDIDIKAN
                        );
                        const pekerjaanHasExact = (PEKERJAAN_OPTIONS as readonly string[]).includes(
                          m.PEKERJAAN
                        );

                        return (
                          <div
                            key={m.localId}
                            className={cn(
                              'bg-white rounded-xl border p-4 transition-all shadow-xs space-y-3',
                              m.selected
                                ? 'border-emerald-300 ring-1 ring-emerald-500/15'
                                : 'border-slate-200 opacity-70'
                            )}
                          >
                            {/* Card Header */}
                            <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-slate-100">
                              <label className="flex items-center gap-2.5 cursor-pointer select-none">
                                <input
                                  type="checkbox"
                                  checked={m.selected}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'selected', e.target.checked)
                                  }
                                  className="w-4 h-4 rounded border-slate-300 text-emerald-600 focus:ring-emerald-500 cursor-pointer"
                                />
                                <span className="text-xs font-black text-slate-800">
                                  #{idx + 1} {m.NAMA_LENGKAP || '(Nama Belum Diisi)'}
                                </span>
                                <span className="px-2 py-0.5 rounded bg-slate-100 text-slate-600 text-[10px] font-bold">
                                  {m.HUBUNGAN_KELUARGA || 'Anggota'}
                                </span>
                                {!nikValid && (
                                  <span className="px-2 py-0.5 rounded bg-rose-50 text-rose-700 border border-rose-200 text-[10px] font-bold">
                                    NIK {m.NIK.length}/16 digit
                                  </span>
                                )}
                                {isExistingNik && (
                                  <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-bold">
                                    Sudah Terdaftar {m.selected ? '(Akan Diperbarui)' : '(Dilewati)'}
                                  </span>
                                )}
                              </label>

                              <button
                                type="button"
                                onClick={() => removeMemberRow(m.localId)}
                                className="p-1.5 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded-lg transition-colors cursor-pointer"
                                title="Hapus baris ini"
                              >
                                <Trash2 size={15} />
                              </button>
                            </div>

                            {/* Editable Grid */}
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  NIK (16 Digit) *
                                </label>
                                <input
                                  type="text"
                                  maxLength={16}
                                  value={m.NIK}
                                  onChange={(e) => updateMemberField(m.localId, 'NIK', e.target.value)}
                                  className={cn(
                                    'w-full px-2.5 py-1.5 border rounded-lg text-xs font-mono font-bold outline-none',
                                    nikValid
                                      ? 'bg-slate-50 border-slate-200 text-slate-800'
                                      : 'bg-rose-50/40 border-rose-300 text-rose-900'
                                  )}
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Nama Lengkap *
                                </label>
                                <input
                                  type="text"
                                  value={m.NAMA_LENGKAP}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'NAMA_LENGKAP', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Jenis Kelamin
                                </label>
                                <select
                                  value={m.JENIS_KELAMIN}
                                  onChange={(e) =>
                                    updateMemberField(
                                      m.localId,
                                      'JENIS_KELAMIN',
                                      e.target.value as 'Laki-laki' | 'Perempuan'
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  <option value="Laki-laki">Laki-laki</option>
                                  <option value="Perempuan">Perempuan</option>
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Hubungan Keluarga
                                </label>
                                <select
                                  value={m.HUBUNGAN_KELUARGA}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'HUBUNGAN_KELUARGA', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {STATUS_HUBUNGAN_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Tempat Lahir
                                </label>
                                <input
                                  type="text"
                                  value={m.TEMPAT_LAHIR}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'TEMPAT_LAHIR', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Tanggal Lahir
                                </label>
                                <input
                                  type="date"
                                  max={getLocalDateYMD()}
                                  value={m.TANGGAL_LAHIR}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'TANGGAL_LAHIR', e.target.value)
                                  }
                                  className={cn(
                                    'w-full px-2.5 py-1.5 border rounded-lg text-xs font-bold outline-none',
                                    m.TANGGAL_LAHIR && m.TANGGAL_LAHIR > getLocalDateYMD()
                                      ? 'bg-rose-50 border-rose-300 text-rose-800'
                                      : 'bg-slate-50 border-slate-200 text-slate-800'
                                  )}
                                />
                                {!m.TANGGAL_LAHIR && (
                                  <p className="text-[9px] text-amber-600 font-semibold mt-0.5">Kosong — lengkapi bila tersedia</p>
                                )}
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Agama
                                </label>
                                <select
                                  value={m.AGAMA}
                                  onChange={(e) => updateMemberField(m.localId, 'AGAMA', e.target.value)}
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {AGAMA_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Status Perkawinan
                                </label>
                                <select
                                  value={m.STATUS_PERKAWINAN}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'STATUS_PERKAWINAN', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {STATUS_PERKAWINAN_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Pendidikan
                                </label>
                                <select
                                  value={m.PENDIDIKAN}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'PENDIDIKAN', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {!pendidikanHasExact && m.PENDIDIKAN && (
                                    <option value={m.PENDIDIKAN}>{m.PENDIDIKAN}</option>
                                  )}
                                  {PENDIDIKAN_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Pekerjaan
                                </label>
                                <select
                                  value={m.PEKERJAAN}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'PEKERJAAN', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {!pekerjaanHasExact && m.PEKERJAAN && (
                                    <option value={m.PEKERJAAN}>{m.PEKERJAAN}</option>
                                  )}
                                  {PEKERJAAN_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Golongan Darah
                                </label>
                                <select
                                  value={m.GOLONGAN_DARAH}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'GOLONGAN_DARAH', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {GOLONGAN_DARAH_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  HP / WhatsApp (Opsional)
                                </label>
                                <input
                                  type="text"
                                  value={m.HP_WHATSAPP}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'HP_WHATSAPP', e.target.value)
                                  }
                                  onBlur={(e) => {
                                    if (e.target.value) {
                                      updateMemberField(
                                        m.localId,
                                        'HP_WHATSAPP',
                                        formatIndonesianPhone(e.target.value)
                                      );
                                    }
                                  }}
                                  placeholder="0812xxx / 62812xxx"
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Nama Ayah Kandung
                                </label>
                                <input
                                  type="text"
                                  value={m.NAMA_AYAH}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'NAMA_AYAH', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Nama Ibu Kandung
                                </label>
                                <input
                                  type="text"
                                  value={m.NAMA_IBU}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'NAMA_IBU', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Status Warga
                                </label>
                                <select
                                  value={m.STATUS_WARGA}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'STATUS_WARGA', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {STATUS_WARGA_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Keterangan
                                </label>
                                <select
                                  value={m.KETERANGAN}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'KETERANGAN', e.target.value)
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  {KETERANGAN_OPTIONS.map((opt) => (
                                    <option key={opt} value={opt}>
                                      {opt}
                                    </option>
                                  ))}
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Kewarganegaraan
                                </label>
                                <select
                                  value={m.KEWARGANEGARAAN}
                                  onChange={(e) =>
                                    updateMemberField(
                                      m.localId,
                                      'KEWARGANEGARAAN',
                                      e.target.value === 'WNA' ? 'WNA' : 'WNI'
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                >
                                  <option value="WNI">WNI</option>
                                  <option value="WNA">WNA</option>
                                </select>
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  Nomor Paspor (Opsional)
                                </label>
                                <input
                                  type="text"
                                  value={m.NOMOR_PASPOR}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'NOMOR_PASPOR', e.target.value)
                                  }
                                  placeholder="-"
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>

                              <div>
                                <label className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                                  No. KITAS / KITAP (Opsional)
                                </label>
                                <input
                                  type="text"
                                  value={m.NOMOR_KITAS_KITAP}
                                  onChange={(e) =>
                                    updateMemberField(m.localId, 'NOMOR_KITAS_KITAP', e.target.value)
                                  }
                                  placeholder="-"
                                  className="w-full px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-lg text-xs font-bold text-slate-800 outline-none"
                                />
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Modal Footer */}
          <div className="px-6 py-4 bg-white border-t border-slate-200 flex flex-wrap items-center justify-between gap-3">
            <p className="text-[11px] text-slate-500">
              {hasExtracted
                ? 'Pastikan 16 digit Nomor KK dan NIK setiap warga sudah sesuai dokumen asli.'
                : 'Berkas KK diproses secara aman hanya untuk membaca teks menjadi isian formulir warga.'}
            </p>
            <div className="flex items-center gap-2.5 ml-auto">
              <button
                type="button"
                disabled={extracting || saving}
                onClick={handleClose}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-700 text-xs font-bold uppercase tracking-wider hover:bg-slate-100 transition-colors disabled:opacity-50 cursor-pointer"
              >
                Batal
              </button>
              {hasExtracted && (
                <button
                  type="button"
                  disabled={saving || extracting || selectedMembers.length === 0}
                  onClick={handleSaveSelected}
                  className="px-5 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-bold uppercase tracking-wider shadow-lg shadow-emerald-600/20 flex items-center gap-2 transition-colors disabled:opacity-50 cursor-pointer"
                >
                  {saving ? (
                    <>
                      <Loader2 size={15} className="animate-spin" />
                      <span>Menyimpan Data...</span>
                    </>
                  ) : (
                    <>
                      <Check size={15} />
                      <span>Simpan {selectedMembers.length} Warga Terpilih</span>
                    </>
                  )}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>
    </AnimatePresence>
  );
}
