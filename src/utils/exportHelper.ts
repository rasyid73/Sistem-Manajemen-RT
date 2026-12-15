import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import * as XLSX from 'xlsx';
import { Warga, Keuangan, Surat, Setting } from '../types';
import { getLocalDateYMD } from '../lib/utils';

// Helper to format currency in IDR
export const formatCurrency = (val: number): string => {
  return new Intl.NumberFormat('id-ID', {
    style: 'currency',
    currency: 'IDR',
    maximumFractionDigits: 0
  }).format(val);
};

// Helper for standard date format
export const formatDateIndo = (dateStr?: string): string => {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    return new Intl.DateTimeFormat('id-ID', {
      day: 'numeric',
      month: 'long',
      year: 'numeric'
    }).format(d);
  } catch {
    return dateStr;
  }
};

interface KopInfo {
  rt?: string;
  rw?: string;
  desa?: string;
  kecamatan?: string;
  kota?: string;
  provinsi?: string;
  ketua?: string;
  sekretaris?: string;
  bendahara?: string;
  alamat?: string;
  telepon?: string;
}

function getKop(settings?: Setting | null): KopInfo {
  return {
    rt: settings?.RT || '04',
    rw: settings?.RW || '03',
    desa: settings?.KELURAHAN_DESA || 'Kutabanjarnegara',
    kecamatan: settings?.KECAMATAN || 'Banjarnegara',
    kota: settings?.KABUPATEN_KOTA || 'Banjarnegara',
    provinsi: settings?.PROVINSI || 'Jawa Tengah',
    ketua: settings?.KETUA_RT || 'Ketua RT',
    sekretaris: settings?.SEKRETARIS || 'Sekretaris RT',
    bendahara: settings?.BENDAHARA || 'Bendahara RT',
    alamat: settings?.ALAMAT_LENGKAP || '',
    telepon: settings?.NOMOR_HP || ''
  };
}

// ==========================================
// 1. DATA WARGA EXPORT (PDF & EXCEL)
// ==========================================

export interface WargaExportFilters {
  searchTerm?: string;
  selectedKK?: string;
  statusFilter?: string;
  genderFilter?: string;
}

export function exportWargaToExcel(data: Warga[], filters?: WargaExportFilters, settings?: Setting | null) {
  const kop = getKop(settings);
  const rows = data.map((w, index) => ({
    'No': index + 1,
    'No. KK': w.NOMOR_KK || '-',
    'NIK': w.NIK || '-',
    'Nama Lengkap': w.NAMA_LENGKAP || '-',
    'Tempat Lahir': w.TEMPAT_LAHIR || '-',
    'Tanggal Lahir': w.TANGGAL_LAHIR || '-',
    'Jenis Kelamin': w.JENIS_KELAMIN || '-',
    'Agama': w.AGAMA || '-',
    'Pendidikan': w.PENDIDIKAN || '-',
    'Pekerjaan': w.PEKERJAAN || '-',
    'Gol. Darah': w.GOLONGAN_DARAH || '-',
    'Status Perkawinan': w.STATUS_PERKAWINAN || '-',
    'Hubungan Keluarga': w.HUBUNGAN_KELUARGA || '-',
    'Kewarganegaraan': w.KEWARGANEGARAAN || 'WNI',
    'No. Paspor': w.NOMOR_PASPOR || '-',
    'No. KITAS/KITAP': w.NOMOR_KITAS_KITAP || '-',
    'Nama Ayah': w.NAMA_AYAH || '-',
    'Nama Ibu': w.NAMA_IBU || '-',
    'Alamat': w.ALAMAT || '-',
    'RT': w.RT || kop.rt,
    'RW': w.RW || kop.rw,
    'Kelurahan/Desa': w.DESA_KELURAHAN || kop.desa,
    'Kecamatan': w.KECAMATAN || kop.kecamatan,
    'Kabupaten/Kota': w.KABUPATEN_KOTA || kop.kota,
    'Provinsi': w.PROVINSI || kop.provinsi,
    'No. WhatsApp': w.HP_WHATSAPP || '-',
    'Status Rumah': w.STATUS_RUMAH || '-',
    'Keterangan Tinggal': w.KETERANGAN_TINGGAL || 'Mukim',
    'BPJS': w.BPJS || '-',
    'Bansos': w.BANTUAN_SOSIAL || '-',
    'Kendaraan': w.KENDARAAN || '-',
    'Status Warga': w.STATUS_WARGA || 'Asli',
    'Keterangan Status': w.KETERANGAN || 'Umum'
  }));

  const worksheet = XLSX.utils.json_to_sheet(rows);

  // Set column widths
  worksheet['!cols'] = [
    { wch: 5 },  // No
    { wch: 18 }, // No KK
    { wch: 18 }, // NIK
    { wch: 25 }, // Nama Lengkap
    { wch: 18 }, // Tempat Lahir
    { wch: 14 }, // Tgl Lahir
    { wch: 14 }, // Jenis Kelamin
    { wch: 12 }, // Agama
    { wch: 16 }, // Pendidikan
    { wch: 20 }, // Pekerjaan
    { wch: 10 }, // Gol Darah
    { wch: 16 }, // Kawin
    { wch: 20 }, // Hubungan
    { wch: 14 }, // Kewarganegaraan
    { wch: 16 }, // Paspor
    { wch: 16 }, // KITAS
    { wch: 20 }, // Ayah
    { wch: 20 }, // Ibu
    { wch: 30 }, // Alamat
    { wch: 6 },  // RT
    { wch: 6 },  // RW
    { wch: 18 }, // Desa
    { wch: 18 }, // Kecamatan
    { wch: 18 }, // Kota
    { wch: 18 }, // Provinsi
    { wch: 16 }, // No WA
    { wch: 15 }, // Rumah
    { wch: 16 }, // Keterangan Tinggal
    { wch: 14 }, // BPJS
    { wch: 14 }, // Bansos
    { wch: 18 }, // Kendaraan
    { wch: 14 }, // Status Warga (Asli/Pendatang)
    { wch: 20 }, // Keterangan (Balita/Lansia/dll)
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Data Warga RT');
  
  const dateStr = getLocalDateYMD();
  XLSX.writeFile(workbook, `Data_Warga_RT${kop.rt}_RW${kop.rw}_${dateStr}.xlsx`);
}

export function exportWargaToPDF(data: Warga[], filters?: WargaExportFilters, settings?: Setting | null) {
  const kop = getKop(settings);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const today = formatDateIndo(getLocalDateYMD());

  // Header KOP RT
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`RUKUN TETANGGA ${kop.rt} / RUKUN WARGA ${kop.rw}`, pageWidth / 2, 14, { align: 'center' });
  
  doc.setFontSize(11);
  doc.text(`DESA/KELURAHAN ${kop.desa.toUpperCase()} - KECAMATAN ${kop.kecamatan.toUpperCase()}`, pageWidth / 2, 20, { align: 'center' });
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Kabupaten/Kota ${kop.kota}, Provinsi ${kop.provinsi} • Kontak: ${kop.telepon || '-'}`, pageWidth / 2, 25, { align: 'center' });

  // Divider line
  doc.setLineWidth(0.8);
  doc.setDrawColor(20, 30, 45);
  doc.line(14, 28, pageWidth - 14, 28);
  doc.setLineWidth(0.2);
  doc.line(14, 29, pageWidth - 14, 29);

  // Title of Report
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('LAPORAN DATA KEPENDUDUKAN & KARTU KELUARGA', pageWidth / 2, 36, { align: 'center' });

  // Parameters / Filter Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let filterText = `Tanggal Cetak: ${today} | Total Warga: ${data.length} Jiwa`;
  if (filters?.selectedKK) filterText += ` | No. KK: ${filters.selectedKK}`;
  if (filters?.searchTerm) filterText += ` | Pencarian: "${filters.searchTerm}"`;
  if (filters?.genderFilter && filters.genderFilter !== 'Semua') filterText += ` | JK: ${filters.genderFilter}`;
  doc.text(filterText, pageWidth / 2, 41, { align: 'center' });

  // Table Body
  const tableData = data.map((w, idx) => [
    idx + 1,
    w.NIK || '-',
    w.NAMA_LENGKAP || '-',
    w.JENIS_KELAMIN === 'Laki-laki' ? 'L' : w.JENIS_KELAMIN === 'Perempuan' ? 'P' : '-',
    w.HUBUNGAN_KELUARGA || '-',
    w.NOMOR_KK || '-',
    `${w.TEMPAT_LAHIR || '-'}, ${w.TANGGAL_LAHIR || '-'}`,
    w.PEKERJAAN || '-',
    w.HP_WHATSAPP || '-',
    w.ALAMAT || '-'
  ]);

  autoTable(doc, {
    startY: 46,
    head: [[
      'No', 'NIK', 'Nama Lengkap', 'JK', 'Hubungan KK', 'No. KK', 'Tempat & Tgl Lahir', 'Pekerjaan', 'No. WhatsApp', 'Alamat'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 1.8,
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 26 },
      2: { cellWidth: 42, fontStyle: 'bold' },
      3: { cellWidth: 10, halign: 'center' },
      4: { cellWidth: 26 },
      5: { cellWidth: 26 },
      6: { cellWidth: 36 },
      7: { cellWidth: 26 },
      8: { cellWidth: 24 },
      9: { cellWidth: 'auto' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (data) => {
      // Footer page numbering
      const pageStr = `Halaman ${data.pageNumber}`;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'italic');
      doc.text(pageStr, pageWidth - 20, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
      doc.text(`Sistem Informasi Administrasi RT ${kop.rt}/RW ${kop.rw}`, 14, doc.internal.pageSize.getHeight() - 8);
    }
  });

  // Signature Block
  const finalY = (doc as any).lastAutoTable.finalY || 150;
  if (finalY < doc.internal.pageSize.getHeight() - 35) {
    const signY = finalY + 10;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    
    // Left: Sekretaris
    doc.text('Mengetahui / Dicatat oleh,', 30, signY);
    doc.text('Sekretaris RT', 30, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.sekretaris, 30, signY + 22);
    
    // Right: Ketua RT
    doc.setFont('helvetica', 'normal');
    doc.text(`${kop.desa}, ${today}`, pageWidth - 70, signY);
    doc.text('Ketua Rukun Tetangga', pageWidth - 70, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.ketua, pageWidth - 70, signY + 22);
  }

  const dateStr = getLocalDateYMD();
  doc.save(`Data_Warga_RT${kop.rt}_RW${kop.rw}_${dateStr}.pdf`);
}

// ==========================================
// 2. KEUANGAN EXPORT (PDF & EXCEL)
// ==========================================

export interface KeuanganExportFilters {
  searchTerm?: string;
  jenisFilter?: string;
  startDate?: string;
  endDate?: string;
}

export function exportKeuanganToExcel(
  data: Keuangan[], 
  filters?: KeuanganExportFilters, 
  settings?: Setting | null
) {
  const kop = getKop(settings);
  
  let totalMasuk = 0;
  let totalKeluar = 0;

  const rows = data.map((t, idx) => {
    totalMasuk += Number(t.PENERIMAAN || 0);
    totalKeluar += Number(t.PENGELUARAN || 0);
    return {
      'No': idx + 1,
      'Tanggal': t.TANGGAL || '-',
      'Uraian / Keterangan Transaksi': t.URAIAN || '-',
      'Jenis': t.JENIS || '-',
      'Penerimaan (Rp)': Number(t.PENERIMAAN || 0),
      'Pengeluaran (Rp)': Number(t.PENGELUARAN || 0),
      'Saldo Berjalan (Rp)': Number(t.SALDO || 0),
      'Dicatat Oleh': t.DIBUAT_OLEH || '-'
    };
  });

  // Summary Row
  rows.push({
    'No': '' as any,
    'Tanggal': 'TOTAL',
    'Uraian / Keterangan Transaksi': `Total Transaksi: ${data.length}`,
    'Jenis': '',
    'Penerimaan (Rp)': totalMasuk,
    'Pengeluaran (Rp)': totalKeluar,
    'Saldo Berjalan (Rp)': totalMasuk - totalKeluar,
    'Dicatat Oleh': ''
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);

  worksheet['!cols'] = [
    { wch: 6 },  // No
    { wch: 14 }, // Tanggal
    { wch: 40 }, // Uraian
    { wch: 14 }, // Jenis
    { wch: 18 }, // Penerimaan
    { wch: 18 }, // Pengeluaran
    { wch: 18 }, // Saldo
    { wch: 18 }, // Petugas
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Kas Keuangan RT');

  const dateStr = getLocalDateYMD();
  XLSX.writeFile(workbook, `Laporan_Kas_Keuangan_RT${kop.rt}_${dateStr}.xlsx`);
}

export function exportKeuanganToPDF(
  data: Keuangan[], 
  filters?: KeuanganExportFilters, 
  settings?: Setting | null
) {
  const kop = getKop(settings);
  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const today = formatDateIndo(getLocalDateYMD());

  // Header KOP RT
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text(`RUKUN TETANGGA ${kop.rt} / RUKUN WARGA ${kop.rw}`, pageWidth / 2, 14, { align: 'center' });
  
  doc.setFontSize(10.5);
  doc.text(`DESA/KELURAHAN ${kop.desa.toUpperCase()} - KECAMATAN ${kop.kecamatan.toUpperCase()}`, pageWidth / 2, 19, { align: 'center' });
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  doc.text(`Kabupaten/Kota ${kop.kota}, Provinsi ${kop.provinsi} • Kontak: ${kop.telepon || '-'}`, pageWidth / 2, 24, { align: 'center' });

  // Divider
  doc.setLineWidth(0.7);
  doc.setDrawColor(20, 30, 45);
  doc.line(14, 27, pageWidth - 14, 27);
  doc.setLineWidth(0.2);
  doc.line(14, 28, pageWidth - 14, 28);

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(12);
  doc.text('LAPORAN REKAPITULASI BUKU KAS & KEUANGAN RT', pageWidth / 2, 35, { align: 'center' });

  // Filter Subtitle
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8);
  let filterText = `Tanggal Laporan: ${today}`;
  if (filters?.startDate || filters?.endDate) {
    filterText += ` | Periode: ${filters?.startDate || 'Awal'} s/d ${filters?.endDate || 'Kini'}`;
  }
  if (filters?.jenisFilter && filters.jenisFilter !== 'Semua') {
    filterText += ` | Jenis: ${filters.jenisFilter}`;
  }
  if (filters?.searchTerm) {
    filterText += ` | Cari: "${filters.searchTerm}"`;
  }
  doc.text(filterText, pageWidth / 2, 40, { align: 'center' });

  // Totals calculations
  const totalMasuk = data.reduce((acc, curr) => acc + Number(curr.PENERIMAAN || 0), 0);
  const totalKeluar = data.reduce((acc, curr) => acc + Number(curr.PENGELUARAN || 0), 0);
  const saldoAkhir = totalMasuk - totalKeluar;

  // Summary Metrics Box
  doc.setDrawColor(226, 232, 240);
  doc.setFillColor(248, 250, 252);
  doc.roundedRect(14, 43, pageWidth - 28, 14, 2, 2, 'FD');

  doc.setFontSize(7.5);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(30, 41, 59);

  const boxCol = (pageWidth - 28) / 3;
  
  // Penerimaan
  doc.setTextColor(22, 101, 52); // Emerald
  doc.text('TOTAL PENERIMAAN', 14 + boxCol * 0.5, 48, { align: 'center' });
  doc.setFontSize(9);
  doc.text(formatCurrency(totalMasuk), 14 + boxCol * 0.5, 53, { align: 'center' });

  // Pengeluaran
  doc.setFontSize(7.5);
  doc.setTextColor(159, 18, 57); // Rose
  doc.text('TOTAL PENGELUARAN', 14 + boxCol * 1.5, 48, { align: 'center' });
  doc.setFontSize(9);
  doc.text(formatCurrency(totalKeluar), 14 + boxCol * 1.5, 53, { align: 'center' });

  // Saldo
  doc.setFontSize(7.5);
  doc.setTextColor(15, 23, 42); // Slate
  doc.text('SALDO BERSIH KAS', 14 + boxCol * 2.5, 48, { align: 'center' });
  doc.setFontSize(9);
  doc.text(formatCurrency(saldoAkhir), 14 + boxCol * 2.5, 53, { align: 'center' });

  doc.setTextColor(0, 0, 0);

  // Table Body
  const tableData = data.map((t, idx) => [
    idx + 1,
    t.TANGGAL || '-',
    t.URAIAN || '-',
    t.JENIS || '-',
    t.PENERIMAAN ? formatCurrency(Number(t.PENERIMAAN)) : '-',
    t.PENGELUARAN ? formatCurrency(Number(t.PENGELUARAN)) : '-',
    t.SALDO ? formatCurrency(Number(t.SALDO)) : '-'
  ]);

  autoTable(doc, {
    startY: 61,
    head: [[
      'No', 'Tanggal', 'Uraian Transaksi', 'Jenis', 'Pemasukan', 'Pengeluaran', 'Saldo'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 7.5,
      cellPadding: 2,
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 22, halign: 'center' },
      2: { cellWidth: 'auto' },
      3: { cellWidth: 20, halign: 'center' },
      4: { cellWidth: 26, halign: 'right', textColor: [22, 101, 52] },
      5: { cellWidth: 26, halign: 'right', textColor: [159, 18, 57] },
      6: { cellWidth: 26, halign: 'right', fontStyle: 'bold' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (data) => {
      const pageStr = `Halaman ${data.pageNumber}`;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'italic');
      doc.text(pageStr, pageWidth - 20, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
      doc.text(`Sistem Informasi Keuangan RT ${kop.rt}/RW ${kop.rw}`, 14, doc.internal.pageSize.getHeight() - 8);
    }
  });

  // Signature block
  const finalY = (doc as any).lastAutoTable.finalY || 180;
  if (finalY < doc.internal.pageSize.getHeight() - 35) {
    const signY = finalY + 12;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    
    // Left: Bendahara
    doc.text('Dibuat & Diverifikasi oleh,', 25, signY);
    doc.text('Bendahara RT', 25, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.bendahara, 25, signY + 22);

    // Right: Ketua RT
    doc.setFont('helvetica', 'normal');
    doc.text(`${kop.desa}, ${today}`, pageWidth - 65, signY);
    doc.text('Menyetujui, Ketua RT', pageWidth - 65, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.ketua, pageWidth - 65, signY + 22);
  }

  const dateStr = getLocalDateYMD();
  doc.save(`Laporan_Kas_Keuangan_RT${kop.rt}_${dateStr}.pdf`);
}

// ==========================================
// 3. SURAT EXPORT (PDF & EXCEL)
// ==========================================

export interface SuratExportFilters {
  searchTerm?: string;
  statusFilter?: string;
}

export function exportSuratToExcel(
  data: Surat[], 
  wargaList: Warga[],
  filters?: SuratExportFilters, 
  settings?: Setting | null
) {
  const kop = getKop(settings);
  const rows = data.map((s, idx) => {
    const warga = wargaList.find(w => w.ID_WARGA === s.WARGA_ID);
    return {
      'No': idx + 1,
      'No. Surat': s.NOMOR_SURAT || '-',
      'Tanggal': s.TANGGAL || '-',
      'Nama Pemohon': warga?.NAMA_LENGKAP || '-',
      'NIK Pemohon': warga?.NIK || '-',
      'No. WhatsApp': warga?.HP_WHATSAPP || '-',
      'Jenis Surat': s.JENIS_SURAT || '-',
      'Keperluan': s.KEPERLUAN || '-',
      'Status': s.STATUS || '-'
    };
  });

  const worksheet = XLSX.utils.json_to_sheet(rows);

  worksheet['!cols'] = [
    { wch: 6 },  // No
    { wch: 22 }, // No Surat
    { wch: 14 }, // Tanggal
    { wch: 26 }, // Nama
    { wch: 18 }, // NIK
    { wch: 16 }, // WA
    { wch: 24 }, // Jenis
    { wch: 35 }, // Keperluan
    { wch: 12 }, // Status
  ];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, worksheet, 'Register Persuratan RT');

  const dateStr = getLocalDateYMD();
  XLSX.writeFile(workbook, `Register_Surat_RT${kop.rt}_${dateStr}.xlsx`);
}

export function exportSuratToPDF(
  data: Surat[], 
  wargaList: Warga[],
  filters?: SuratExportFilters, 
  settings?: Setting | null
) {
  const kop = getKop(settings);
  const doc = new jsPDF({
    orientation: 'landscape',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const today = formatDateIndo(getLocalDateYMD());

  // Header KOP RT
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(14);
  doc.text(`RUKUN TETANGGA ${kop.rt} / RUKUN WARGA ${kop.rw}`, pageWidth / 2, 14, { align: 'center' });
  
  doc.setFontSize(11);
  doc.text(`DESA/KELURAHAN ${kop.desa.toUpperCase()} - KECAMATAN ${kop.kecamatan.toUpperCase()}`, pageWidth / 2, 20, { align: 'center' });
  
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(9);
  doc.text(`Kabupaten/Kota ${kop.kota}, Provinsi ${kop.provinsi} • Kontak: ${kop.telepon || '-'}`, pageWidth / 2, 25, { align: 'center' });

  // Divider
  doc.setLineWidth(0.8);
  doc.setDrawColor(20, 30, 45);
  doc.line(14, 28, pageWidth - 14, 28);
  doc.setLineWidth(0.2);
  doc.line(14, 29, pageWidth - 14, 29);

  // Title
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(13);
  doc.text('BUKU REGISTER & ARSIP PERSURATAN RT', pageWidth / 2, 36, { align: 'center' });

  // Subtitle / Filters
  doc.setFont('helvetica', 'normal');
  doc.setFontSize(8.5);
  let filterText = `Tanggal Cetak: ${today} | Total Surat: ${data.length} Berkas`;
  if (filters?.statusFilter && filters.statusFilter !== 'Semua') {
    filterText += ` | Status: ${filters.statusFilter}`;
  }
  if (filters?.searchTerm) {
    filterText += ` | Pencarian: "${filters.searchTerm}"`;
  }
  doc.text(filterText, pageWidth / 2, 41, { align: 'center' });

  // Table Body
  const tableData = data.map((s, idx) => {
    const warga = wargaList.find(w => w.ID_WARGA === s.WARGA_ID);
    return [
      idx + 1,
      s.NOMOR_SURAT || '-',
      s.TANGGAL || '-',
      warga?.NAMA_LENGKAP || '-',
      warga?.NIK || '-',
      s.JENIS_SURAT || '-',
      s.KEPERLUAN || '-',
      s.STATUS || '-'
    ];
  });

  autoTable(doc, {
    startY: 46,
    head: [[
      'No', 'No. Surat', 'Tanggal', 'Nama Pemohon', 'NIK Pemohon', 'Jenis Layanan Surat', 'Keperluan Pengajuan', 'Status'
    ]],
    body: tableData,
    theme: 'grid',
    styles: {
      fontSize: 8,
      cellPadding: 2,
      overflow: 'linebreak'
    },
    headStyles: {
      fillColor: [15, 23, 42],
      textColor: [255, 255, 255],
      fontStyle: 'bold',
      halign: 'center'
    },
    columnStyles: {
      0: { cellWidth: 8, halign: 'center' },
      1: { cellWidth: 32, fontStyle: 'bold' },
      2: { cellWidth: 20, halign: 'center' },
      3: { cellWidth: 42, fontStyle: 'bold' },
      4: { cellWidth: 28 },
      5: { cellWidth: 40 },
      6: { cellWidth: 'auto' },
      7: { cellWidth: 18, halign: 'center', fontStyle: 'bold' }
    },
    alternateRowStyles: {
      fillColor: [248, 250, 252]
    },
    margin: { left: 14, right: 14 },
    didDrawPage: (data) => {
      const pageStr = `Halaman ${data.pageNumber}`;
      doc.setFontSize(8);
      doc.setFont('helvetica', 'italic');
      doc.text(pageStr, pageWidth - 20, doc.internal.pageSize.getHeight() - 8, { align: 'right' });
      doc.text(`Sistem Pelayanan Persuratan RT ${kop.rt}/RW ${kop.rw}`, 14, doc.internal.pageSize.getHeight() - 8);
    }
  });

  // Signature Block
  const finalY = (doc as any).lastAutoTable.finalY || 150;
  if (finalY < doc.internal.pageSize.getHeight() - 35) {
    const signY = finalY + 12;
    doc.setFontSize(8.5);
    doc.setFont('helvetica', 'normal');
    
    // Left: Sekretaris
    doc.text('Petugas Administrasi / Sekretaris,', 30, signY);
    doc.text('Sekretariat RT', 30, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.sekretaris, 30, signY + 22);

    // Right: Ketua RT
    doc.setFont('helvetica', 'normal');
    doc.text(`${kop.desa}, ${today}`, pageWidth - 70, signY);
    doc.text('Ketua Rukun Tetangga', pageWidth - 70, signY + 5);
    doc.setFont('helvetica', 'bold');
    doc.text(kop.ketua, pageWidth - 70, signY + 22);
  }

  const dateStr = getLocalDateYMD();
  doc.save(`Register_Surat_RT${kop.rt}_${dateStr}.pdf`);
}

// ==========================================
// 4. SINGLE SURAT KETERANGAN PENGANTAR (PDF)
// ==========================================

const ROMAN_MONTHS = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

function padUnitCode(val: string | undefined, fallback: string): string {
  const cleaned = String(val || '').replace(/^(RT|RW)\s*/i, '').trim() || fallback;
  return /^\d+$/.test(cleaned) && cleaned.length < 3 ? cleaned.padStart(3, '0') : cleaned;
}

export function formatNomorSuratResmi(surat?: Partial<Surat> | null, settings?: Setting | null): string {
  const existing = String(surat?.NOMOR_SURAT || '').trim();
  if (
    existing &&
    existing.toUpperCase() !== 'PENDING_APPROVAL' &&
    !/^SRT\/\d{4}\/\d+$/i.test(existing)
  ) {
    return existing;
  }

  const rt = padUnitCode(surat?.RT || settings?.RT, '004');
  const rw = padUnitCode(surat?.RW || settings?.RW, '003');
  const parsed = surat?.TANGGAL ? new Date(surat.TANGGAL) : new Date();
  const validDate = !isNaN(parsed.getTime()) ? parsed : new Date();
  const romanMonth = ROMAN_MONTHS[validDate.getMonth()] || 'I';
  const year = validDate.getFullYear();

  return `....../SKP/${rt}-${rw}/${romanMonth}/${year}`;
}

const DEFAULT_BANJARNEGARA_SVG = `<svg viewBox="0 0 100 120" xmlns="http://www.w3.org/2000/svg">
  <path d="M50 4 C76 4, 94 18, 94 48 C94 82, 68 108, 50 116 C32 108, 6 82, 6 48 C6 18, 24 4, 50 4 Z" fill="#1e3a2b" stroke="#d4af37" stroke-width="3.5"/>
  <path d="M50 8 C73 8, 90 20, 90 48 C90 79, 66 103, 50 111 C34 103, 10 79, 10 48 C10 20, 27 8, 50 8 Z" fill="#14532d" stroke="#ffffff" stroke-width="1.2"/>
  <path d="M50 12 C70 12, 86 23, 86 48 C86 76, 64 98, 50 106 C36 98, 14 76, 14 48 C14 23, 30 12, 50 12 Z" fill="#38bdf8"/>
  <polygon points="50,42 22,86 78,86" fill="#047857"/>
  <polygon points="50,42 36,86 64,86" fill="#065f46"/>
  <rect x="44" y="60" width="12" height="18" fill="#facc15" stroke="#78350f" stroke-width="0.8"/>
  <polygon points="50,50 41,60 59,60" fill="#f59e0b" stroke="#78350f" stroke-width="0.8"/>
  <polygon points="50,45 46,50 54,50" fill="#d97706"/>
  <rect x="48" y="66" width="4" height="12" fill="#78350f"/>
  <path d="M26 82 C20 70 20 48 32 30" stroke="#eab308" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  <circle cx="23" cy="74" r="2.2" fill="#facc15"/><circle cx="21" cy="65" r="2.2" fill="#facc15"/><circle cx="20" cy="56" r="2.2" fill="#facc15"/><circle cx="22" cy="47" r="2.2" fill="#facc15"/><circle cx="26" cy="38" r="2.2" fill="#facc15"/><circle cx="31" cy="31" r="2.2" fill="#facc15"/>
  <path d="M74 82 C80 70 80 48 68 30" stroke="#15803d" stroke-width="2.5" stroke-linecap="round" fill="none"/>
  <circle cx="77" cy="72" r="3.2" fill="#ffffff" stroke="#15803d" stroke-width="0.8"/><circle cx="79" cy="58" r="3.2" fill="#ffffff" stroke="#15803d" stroke-width="0.8"/><circle cx="76" cy="45" r="3.2" fill="#ffffff" stroke="#15803d" stroke-width="0.8"/><circle cx="69" cy="33" r="3.2" fill="#ffffff" stroke="#15803d" stroke-width="0.8"/>
  <polygon points="50,16 53,24 61,24 55,29 57,37 50,32 43,37 45,29 39,24 47,24" fill="#facc15" stroke="#ca8a04" stroke-width="0.6"/>
  <path d="M20 94 C34 90, 66 90, 80 94 L84 103 L78 100 C64 97, 36 97, 22 100 L16 103 Z" fill="#ffffff" stroke="#b91c1c" stroke-width="1.2"/>
  <text x="50" y="99" text-anchor="middle" font-size="5" font-weight="bold" fill="#b91c1c" font-family="sans-serif">BANJARNEGARA</text>
</svg>`;

async function resolveLogoPngDataUrl(customLogoUrl?: string): Promise<string | null> {
  const src =
    customLogoUrl && customLogoUrl.trim()
      ? customLogoUrl.trim()
      : `data:image/svg+xml;charset=utf-8,${encodeURIComponent(DEFAULT_BANJARNEGARA_SVG)}`;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (val: string | null) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      resolve(val);
    };
    const timer = setTimeout(() => finish(null), 5000);

    try {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      img.onload = () => {
        try {
          const canvas = document.createElement('canvas');
          const targetW = 200;
          const targetH = Math.round((img.height / (img.width || 1)) * targetW) || 240;
          canvas.width = targetW;
          canvas.height = targetH;
          const ctx = canvas.getContext('2d');
          if (!ctx) return finish(null);
          ctx.clearRect(0, 0, targetW, targetH);
          ctx.drawImage(img, 0, 0, targetW, targetH);
          finish(canvas.toDataURL('image/png'));
        } catch {
          finish(null);
        }
      };
      img.onerror = () => finish(null);
      img.src = src;
    } catch {
      finish(null);
    }
  });
}

export async function exportSingleSuratToPDF(
  surat: Surat,
  wargaList: Warga[],
  settings?: Setting | null,
  customLogoUrl?: string
) {
  const kop = getKop(settings);
  const applicantWarga = wargaList.find(w => w.ID_WARGA === surat.WARGA_ID);
  const s = surat as any;

  const rtVal = padUnitCode(s.RT || applicantWarga?.RT || kop.rt, '004');
  const rwVal = padUnitCode(s.RW || applicantWarga?.RW || kop.rw, '003');
  const kelVal = String(s.KELURAHAN_DESA || applicantWarga?.DESA_KELURAHAN || kop.desa || 'Kutabanjarnegara').trim();
  const kecVal = String(s.KECAMATAN || applicantWarga?.KECAMATAN || kop.kecamatan || 'Banjarnegara').trim();
  const kabVal = String(s.KABUPATEN_KOTA || applicantWarga?.KABUPATEN_KOTA || kop.kota || 'Banjarnegara').trim();
  const alamatKantor = String(settings?.ALAMAT_LENGKAP || `Jl. Jend. Sudirman, Gang Kebaon RT ${rtVal} / RW ${rwVal} ${kelVal}`).trim();

  const nama = String(s.NAMA_LENGKAP || s.NAMA_PEMOHON || applicantWarga?.NAMA_LENGKAP || '...................................................').trim();
  const tempat = String(s.TEMPAT_LAHIR || applicantWarga?.TEMPAT_LAHIR || 'Banjarnegara').trim();
  const rawTglLahir = s.TANGGAL_LAHIR || applicantWarga?.TANGGAL_LAHIR;
  const tglLahir = rawTglLahir ? formatDateIndo(rawTglLahir) : '................';
  const jkRaw = String(s.JENIS_KELAMIN || applicantWarga?.JENIS_KELAMIN || '').trim();
  const jk = jkRaw ? (jkRaw.toLowerCase().startsWith('l') ? 'Laki-laki (Lk)' : 'Perempuan (Pr)') : 'Lk / Pr';
  const wnaWni = String(s.KEWARGANEGARAAN || applicantWarga?.KEWARGANEGARAAN || 'WNI').trim();
  const agama = String(s.AGAMA || applicantWarga?.AGAMA || 'Islam').trim();
  const statusNikah = String(s.STATUS_PERKAWINAN || applicantWarga?.STATUS_PERKAWINAN || 'Kawin').trim();
  const pekerjaan = String(s.PEKERJAAN || applicantWarga?.PEKERJAAN || 'Karyawan Swasta').trim();
  const alamat = String(s.ALAMAT || applicantWarga?.ALAMAT || alamatKantor || kelVal).trim();
  const nik = String(s.NIK || applicantWarga?.NIK || '...................................................').trim();
  const noKk = String(s.NOMOR_KK || applicantWarga?.NOMOR_KK || '...................................................').trim();
  const keperluan = String(s.KEPERLUAN || '...................................................').trim();
  const berlakuMulai = s.BERLAKU_MULAI ? formatDateIndo(s.BERLAKU_MULAI) : formatDateIndo(surat.TANGGAL || getLocalDateYMD());
  const berlakuSampai = s.BERLAKU_SAMPAI ? formatDateIndo(s.BERLAKU_SAMPAI) : '30 (Tiga Puluh) Hari Sejak Diterbitkan';
  const ketLain = String(s.KETERANGAN_LAIN || s.KETERANGAN_TAMBAHAN || 'Surat pengantar ini diberikan untuk melengkapi berkas administrasi.').trim();
  const nomorResmi = formatNomorSuratResmi({ ...surat, RT: rtVal, RW: rwVal }, settings);
  const tglSuratStr = formatDateIndo(surat.TANGGAL || getLocalDateYMD());

  const doc = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4'
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const leftMargin = 20;
  const rightMargin = 20;
  const contentWidth = pageWidth - leftMargin - rightMargin;

  // Logo KOP
  const logoPng = await resolveLogoPngDataUrl(customLogoUrl || surat.LOGO_URL || settings?.LOGO_KOP_SURAT);
  if (logoPng) {
    try {
      doc.addImage(logoPng, 'PNG', leftMargin, 13, 21, 25);
    } catch {
      // Ignore logo drawing error gracefully
    }
  }

  // Header / KOP Surat
  const textCenterX = logoPng ? leftMargin + 24 + (contentWidth - 24) / 2 : pageWidth / 2;
  doc.setFont('times', 'bold');
  doc.setFontSize(13.5);
  doc.text(`PEMERINTAH KABUPATEN ${kabVal.toUpperCase()}`, textCenterX, 17, { align: 'center' });
  doc.setFontSize(12);
  doc.text(`KECAMATAN ${kecVal.toUpperCase()}`, textCenterX, 22.5, { align: 'center' });
  doc.text(`KELURAHAN ${kelVal.toUpperCase()}`, textCenterX, 28, { align: 'center' });
  doc.setFontSize(11);
  doc.text(`RUKUN TETANGGA ${rtVal} - RUKUN WARGA ${rwVal}`, textCenterX, 33.5, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.setFontSize(9.5);
  const alamatKopLines = doc.splitTextToSize(`Alamat: ${alamatKantor.toUpperCase()}`, contentWidth - (logoPng ? 26 : 0));
  doc.text(alamatKopLines, textCenterX, 38.5, { align: 'center' });

  const dividerY = Math.max(43, 38.5 + (alamatKopLines.length - 1) * 4 + 3);
  doc.setDrawColor(0, 0, 0);
  doc.setLineWidth(0.9);
  doc.line(leftMargin, dividerY, pageWidth - rightMargin, dividerY);
  doc.setLineWidth(0.3);
  doc.line(leftMargin, dividerY + 1.2, pageWidth - rightMargin, dividerY + 1.2);

  // Title + Nomor Surat
  let y = dividerY + 9;
  doc.setFont('times', 'bold');
  doc.setFontSize(13);
  const titleStr = 'SURAT KETERANGAN PENGANTAR';
  doc.text(titleStr, pageWidth / 2, y, { align: 'center' });
  const titleWidth = doc.getTextWidth(titleStr);
  doc.setLineWidth(0.4);
  doc.line((pageWidth - titleWidth) / 2, y + 1, (pageWidth + titleWidth) / 2, y + 1);

  y += 6.5;
  doc.setFont('helvetica', 'bold');
  doc.setFontSize(10);
  doc.text(`Nomor : ${nomorResmi}`, pageWidth / 2, y, { align: 'center' });

  // Opening Paragraph
  y += 10;
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  const introText = `Yang bertanda tangan di bawah ini Ketua Rukun Tetangga ${rtVal} Rukun Warga ${rwVal} Kelurahan ${kelVal} Kecamatan ${kecVal} Kabupaten ${kabVal}, dengan ini menerangkan bahwa :`;
  const introLines = doc.splitTextToSize(introText, contentWidth);
  doc.text(introLines, leftMargin, y, { align: 'justify', maxWidth: contentWidth });
  y += introLines.length * 5.2 + 4;

  // Page break helper so multi-page letters never collide with bottom margin
  const pageHeight = doc.internal.pageSize.getHeight();
  const ensureSpace = (neededHeight: number) => {
    if (y + neededHeight > pageHeight - 18) {
      doc.addPage();
      y = 20;
    }
  };

  // 12 Numbered Rows
  const numX = leftMargin + 3;
  const labelX = leftMargin + 10;
  const colonX = leftMargin + 56;
  const valueX = leftMargin + 60;
  const valueWidth = pageWidth - rightMargin - valueX;

  const drawRow = (
    num: string,
    label: string,
    valueLines: string[],
    opts?: { boldValue?: boolean; italicValue?: boolean }
  ) => {
    const style = opts?.boldValue ? 'bold' : opts?.italicValue ? 'italic' : 'normal';
    doc.setFont('times', style);
    doc.setFontSize(10.5);
    const wrapped = doc.splitTextToSize(valueLines.join('\n'), valueWidth);
    const rowHeight = Math.max(1, wrapped.length) * 4.8 + 1.8;
    ensureSpace(rowHeight);

    doc.setFont('times', 'bold');
    doc.setFontSize(10.5);
    doc.text(num, numX, y);
    doc.setFont('times', 'normal');
    doc.text(label, labelX, y);
    doc.text(':', colonX, y);

    doc.setFont('times', style);
    doc.text(wrapped, valueX, y);
    y += rowHeight;
  };

  drawRow('1.', 'Nama Lengkap', [nama.toUpperCase()], { boldValue: true });
  drawRow('2.', 'Tempat & Tanggal Lahir', [`${tempat}, ${tglLahir}`]);
  drawRow('3.', 'Jenis Kelamin', [jk]);
  drawRow('4.', 'Kewarganegaraan', [wnaWni]);
  drawRow('5.', 'Agama', [agama]);
  drawRow('6.', 'Status Perkawinan', [statusNikah]);
  drawRow('7.', 'Pekerjaan', [pekerjaan]);
  drawRow('8.', 'Tempat Tinggal / Alamat', [
    alamat.toUpperCase(),
    `RT. ${rtVal} / RW. ${rwVal}, KEL. ${kelVal.toUpperCase()}, KEC. ${kecVal.toUpperCase()}, KAB. ${kabVal.toUpperCase()}`
  ]);

  // Row 9: Surat Bukti Diri (NIK & KK)
  ensureSpace(12);
  doc.setFont('times', 'bold');
  doc.setFontSize(10.5);
  doc.text('9.', numX, y);
  doc.setFont('times', 'normal');
  doc.text('Surat Bukti Diri', labelX, y);
  doc.text(':', colonX, y);
  doc.text(`• No. KTP / NIK       : ${nik}`, valueX, y);
  y += 5;
  doc.text(`• No. Kartu Keluarga  : ${noKk}`, valueX, y);
  y += 6.5;

  drawRow('10.', 'Keperluan / Perihal', [keperluan.toUpperCase()], { boldValue: true });
  drawRow('11.', 'Berlaku', [`mulai tanggal ${berlakuMulai} s/d ${berlakuSampai}`]);
  drawRow('12.', 'Keterangan Lain-lain', [ketLain], { italicValue: true });

  // Closing Paragraph
  y += 4;
  doc.setFont('times', 'normal');
  doc.setFontSize(11);
  const closingText = 'Demikian untuk menjadikan periksa dan dapat dipergunakan sebagaimana mestinya bagi yang berkepentingan.';
  const closingLines = doc.splitTextToSize(closingText, contentWidth);
  const closingHeight = closingLines.length * 5.2 + 10;
  ensureSpace(closingHeight + 35);
  doc.text(closingLines, leftMargin, y, { align: 'justify', maxWidth: contentWidth });
  y += closingHeight;

  // Signature Section (2 Columns: Pemohon & Ketua RT dilengkapi RW)
  ensureSpace(34);
  const leftSignX = leftMargin + contentWidth * 0.23;
  const rightSignX = leftMargin + contentWidth * 0.77;

  doc.setFont('times', 'bold');
  doc.setFontSize(10);
  doc.text('TANDA TANGAN PEMOHON,', leftSignX, y + 4.5, { align: 'center' });

  doc.setFont('times', 'normal');
  doc.text(`${kabVal}, ${tglSuratStr}`, rightSignX, y, { align: 'center' });
  doc.setFont('times', 'bold');
  doc.text(`KETUA RT. ${rtVal} / RW. ${rwVal}`, rightSignX, y + 4.5, { align: 'center' });

  const signNameY = y + 26;
  doc.text(`( ${nama.toUpperCase()} )`, leftSignX, signNameY, { align: 'center' });
  doc.text(`( ${(kop.ketua || '........................................').toUpperCase()} )`, rightSignX, signNameY, { align: 'center' });

  const safeSlug = nama.replace(/[^a-zA-Z0-9]+/g, '_').replace(/^_|_$/g, '').slice(0, 30) || 'Warga';
  const dateStr = getLocalDateYMD();
  doc.save(`Surat_Pengantar_${safeSlug}_RT${rtVal}_${dateStr}.pdf`);
}

// Export aliases for consistent lowercase 'Pdf' and uppercase 'PDF' naming
export const exportWargaToPdf = exportWargaToPDF;
export const exportKeuanganToPdf = exportKeuanganToPDF;
export const exportSuratToPdf = exportSuratToPDF;
export const exportSingleSuratToPdf = exportSingleSuratToPDF;
