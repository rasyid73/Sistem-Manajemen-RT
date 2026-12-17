import React, { useEffect, useMemo, useState } from 'react';
import {
  ClipboardList,
  Search,
  RefreshCw,
  Download,
  Trash2,
  Loader2,
  AlertCircle,
  CheckCircle2,
  X,
} from 'lucide-react';
import * as XLSX from 'xlsx';
import { ActivityLog, User } from '../types';
import { api } from '../services/api';
import { cn, getLocalDateYMD } from '../lib/utils';
import { sanitizeExcelRows } from '../utils/exportHelper';

const DEFAULT_MODULES = [
  'Autentikasi',
  'Data Warga',
  'Keuangan',
  'Agenda',
  'Inventaris',
  'Struktur Organisasi',
  'Persuratan',
  'Pengaduan',
  'WhatsApp',
  'Pengaturan',
  'Log Aktivitas',
];

function formatJakartaTimestamp(iso: string): string {
  if (!iso) return '-';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return iso;
  try {
    return new Intl.DateTimeFormat('id-ID', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    }).format(d);
  } catch {
    return iso;
  }
}

function getJakartaDateYMDFromIso(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return getLocalDateYMD(d);
}

export default function LogAktivitasPage({ user }: { user: User }) {
  const isAdmin = user.ROLE === 'admin';

  const [logs, setLogs] = useState<ActivityLog[]>([]);
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [filterModul, setFilterModul] = useState('Semua');
  const [filterDate, setFilterDate] = useState('');

  const [confirmClearOpen, setConfirmClearOpen] = useState(false);
  const [clearing, setClearing] = useState(false);

  const loadLogs = async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const res = await api.fetch('getActivityLogs');
      setLogs(Array.isArray(res) ? res : []);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal memuat riwayat log aktivitas sistem.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadLogs();
  }, []);

  const modules = useMemo(() => {
    const dynamic = logs.map((l) => String(l.MODUL || '').trim()).filter(Boolean);
    return Array.from(new Set([...DEFAULT_MODULES, ...dynamic]));
  }, [logs]);

  const filteredLogs = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return logs.filter((log) => {
      const matchSearch =
        !q ||
        String(log.DESKRIPSI || '').toLowerCase().includes(q) ||
        String(log.USER_NAMA || '').toLowerCase().includes(q) ||
        String(log.AKSI || '').toLowerCase().includes(q) ||
        String(log.MODUL || '').toLowerCase().includes(q);
      const matchModul = filterModul === 'Semua' || log.MODUL === filterModul;
      const matchDate = !filterDate || getJakartaDateYMDFromIso(log.WAKTU) === filterDate;
      return matchSearch && matchModul && matchDate;
    });
  }, [logs, searchTerm, filterModul, filterDate]);

  const stats = useMemo(() => {
    const today = getLocalDateYMD();
    const todayCount = logs.filter((l) => getJakartaDateYMDFromIso(l.WAKTU) === today).length;
    const failedCount = logs.filter((l) => l.STATUS === 'Gagal').length;
    const moduleCounts: Record<string, number> = {};
    for (const l of logs) {
      const m = l.MODUL || 'Lainnya';
      moduleCounts[m] = (moduleCounts[m] || 0) + 1;
    }
    const topModule =
      Object.entries(moduleCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || '-';
    return {
      total: logs.length,
      todayCount,
      failedCount,
      topModule,
    };
  }, [logs]);

  const handleClearLogs = async () => {
    if (!isAdmin) return;
    setClearing(true);
    try {
      const res = await api.fetch('clearActivityLogs');
      if (res?.success === false) {
        throw new Error(res?.message || 'Gagal membersihkan log aktivitas.');
      }
      setConfirmClearOpen(false);
      setFeedback({ type: 'success', text: 'Riwayat log aktivitas berhasil dibersihkan.' });
      await loadLogs();
    } catch (err: any) {
      setConfirmClearOpen(false);
      setFeedback({ type: 'error', text: err?.message || 'Gagal membersihkan log aktivitas.' });
    } finally {
      setClearing(false);
    }
  };

  const handleExportExcel = () => {
    if (filteredLogs.length === 0) return;
    const rows = filteredLogs.map((l, idx) => ({
      No: idx + 1,
      'Waktu (WIB)': formatJakartaTimestamp(l.WAKTU),
      Pengguna: l.USER_NAMA,
      Role: l.USER_ROLE,
      Modul: l.MODUL,
      Aksi: l.AKSI,
      Deskripsi: l.DESKRIPSI,
      Status: l.STATUS || 'Berhasil',
    }));
    const ws = XLSX.utils.json_to_sheet(sanitizeExcelRows(rows));
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Log Aktivitas');
    XLSX.writeFile(wb, `Log_Aktivitas_RT_${getLocalDateYMD()}.xlsx`);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900 tracking-tight">
            Log Aktivitas Sistem
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Rekam jejak autentikasi dan perubahan data lintas modul administrasi RT secara kronologis.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={loadLogs}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} />
            <span>Segarkan</span>
          </button>
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={filteredLogs.length === 0}
            className="px-3.5 py-2 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download size={14} />
            <span>Export Excel</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => setConfirmClearOpen(true)}
              disabled={logs.length === 0}
              className="px-3.5 py-2 rounded-lg border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 text-xs font-bold flex items-center gap-1.5 disabled:opacity-40 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Trash2 size={14} />
              <span>Bersihkan Log</span>
            </button>
          )}
        </div>
      </div>

      {/* Ringkasan */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Total Rekaman
          </p>
          <p className="text-2xl font-bold text-slate-900 mt-1 tabular-nums">{stats.total}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Aktivitas Hari Ini
          </p>
          <p className="text-2xl font-bold text-brand-primary mt-1 tabular-nums">
            {stats.todayCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Modul Teraktif
          </p>
          <p className="text-lg font-bold text-slate-900 mt-2 truncate">{stats.topModule}</p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-[11px] font-semibold uppercase tracking-wider text-slate-500">
            Status Gagal
          </p>
          <p className="text-2xl font-bold text-rose-700 mt-1 tabular-nums">
            {stats.failedCount}
          </p>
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

      {/* Filter Bar */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-col md:flex-row gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" size={16} />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari pengguna, aksi, atau deskripsi aktivitas..."
            className="w-full pl-9 pr-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs focus:outline-none focus:ring-2 focus:ring-brand-primary/20"
          />
        </div>
        <select
          value={filterModul}
          onChange={(e) => setFilterModul(e.target.value)}
          className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs font-medium text-slate-700"
        >
          <option value="Semua">Semua Modul</option>
          {modules.map((m) => (
            <option key={m} value={m}>
              {m}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-2">
          <input
            type="date"
            value={filterDate}
            onChange={(e) => setFilterDate(e.target.value)}
            className="px-3 py-2 bg-slate-50 border border-slate-200 rounded-lg text-xs text-slate-700"
          />
          {filterDate && (
            <button
              type="button"
              onClick={() => setFilterDate('')}
              className="p-2 rounded-lg border border-slate-200 text-slate-500 hover:bg-slate-50 cursor-pointer"
              title="Reset tanggal"
            >
              <X size={14} />
            </button>
          )}
        </div>
      </div>

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 flex flex-col items-center justify-center gap-3 text-slate-500">
          <Loader2 className="animate-spin text-brand-primary" size={24} />
          <span className="text-xs font-medium">Memuat riwayat log aktivitas...</span>
        </div>
      ) : errorMsg ? (
        <div className="bg-white border border-rose-200 rounded-xl p-8 text-center space-y-3">
          <AlertCircle className="mx-auto text-rose-500" size={28} />
          <p className="text-xs text-rose-700 font-medium">{errorMsg}</p>
          <button
            type="button"
            onClick={loadLogs}
            className="px-4 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold cursor-pointer"
          >
            Muat Ulang
          </button>
        </div>
      ) : filteredLogs.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-12 text-center space-y-2">
          <ClipboardList className="mx-auto text-slate-300" size={36} />
          <h3 className="text-sm font-bold text-slate-700">Belum Ada Catatan Aktivitas</h3>
          <p className="text-xs text-slate-500">
            {searchTerm || filterModul !== 'Semua' || filterDate
              ? 'Tidak ada log aktivitas yang sesuai dengan filter.'
              : 'Setiap perubahan data atau aktivitas login akan tercatat otomatis di sini.'}
          </p>
        </div>
      ) : (
        <>
          {/* Tabel Desktop */}
          <div className="hidden md:block bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-slate-50 border-b border-slate-200 text-[11px] font-bold uppercase tracking-wider text-slate-500">
                    <th className="py-3 px-4">Waktu (WIB)</th>
                    <th className="py-3 px-4">Pengguna</th>
                    <th className="py-3 px-4">Modul & Aksi</th>
                    <th className="py-3 px-4">Deskripsi Aktivitas</th>
                    <th className="py-3 px-4">Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredLogs.map((log) => (
                    <tr key={log.ID_LOG} className="hover:bg-slate-50/70 align-top">
                      <td className="py-3 px-4 font-mono text-[11px] text-slate-600 tabular-nums whitespace-nowrap">
                        {formatJakartaTimestamp(log.WAKTU)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-bold text-slate-900">{log.USER_NAMA || '-'}</p>
                        <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                          {log.USER_ROLE || '-'}
                        </p>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-semibold text-slate-900">{log.AKSI}</p>
                        <p className="text-[11px] text-slate-500">{log.MODUL}</p>
                      </td>
                      <td className="py-3 px-4 text-slate-700 leading-relaxed max-w-md">
                        {log.DESKRIPSI}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={cn(
                            'px-2 py-0.5 rounded border text-[11px] font-semibold',
                            log.STATUS === 'Gagal'
                              ? 'bg-rose-50 text-rose-700 border-rose-200'
                              : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          )}
                        >
                          {log.STATUS || 'Berhasil'}
                        </span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Kartu Mobile */}
          <div className="md:hidden space-y-3">
            {filteredLogs.map((log) => (
              <div
                key={log.ID_LOG}
                className="bg-white border border-slate-200 rounded-xl p-4 space-y-2 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-bold text-slate-900">
                      {log.MODUL} · {log.AKSI}
                    </p>
                    <p className="text-[11px] font-mono text-slate-500 tabular-nums">
                      {formatJakartaTimestamp(log.WAKTU)}
                    </p>
                  </div>
                  <span
                    className={cn(
                      'px-2 py-0.5 rounded border text-[10px] font-semibold shrink-0',
                      log.STATUS === 'Gagal'
                        ? 'bg-rose-50 text-rose-700 border-rose-200'
                        : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                    )}
                  >
                    {log.STATUS || 'Berhasil'}
                  </span>
                </div>
                <p className="text-slate-700 leading-relaxed">{log.DESKRIPSI}</p>
                <p className="text-[11px] text-slate-500 border-t border-slate-100 pt-2">
                  Oleh <strong className="text-slate-800">{log.USER_NAMA}</strong> ({log.USER_ROLE})
                </p>
              </div>
            ))}
          </div>
        </>
      )}

      {/* Modal Konfirmasi Bersihkan Log */}
      {confirmClearOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <h3 className="text-base font-bold text-slate-900">Bersihkan Riwayat Log Aktivitas?</h3>
            <p className="text-xs text-slate-600 leading-relaxed">
              Seluruh catatan riwayat aktivitas sebelumnya akan dihapus. Sebaiknya unduh salinan
              Excel terlebih dahulu jika diperlukan untuk arsip.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmClearOpen(false)}
                disabled={clearing}
                className="px-4 py-2 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold cursor-pointer"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={handleClearLogs}
                disabled={clearing}
                className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-bold flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
              >
                {clearing && <Loader2 size={14} className="animate-spin" />}
                <span>Ya, Bersihkan Log</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
