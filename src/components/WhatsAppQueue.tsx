import React, { useState, useEffect, useCallback, useMemo, useDeferredValue } from 'react';
import { 
  Clock, 
  RotateCw, 
  AlertTriangle, 
  CheckCircle2, 
  XCircle, 
  Send, 
  Trash2, 
  RefreshCw, 
  Info, 
  Smartphone, 
  Search, 
  Eye, 
  Zap, 
  Loader2,
  ShieldAlert,
  Bell
} from 'lucide-react';
import { motion, AnimatePresence } from 'motion/react';
import { WhatsAppQueueItem, WhatsAppQueueStats, User } from '../types';
import { api } from '../services/api';
import { cn } from '../lib/utils';

export type WhatsAppQueueFilter =
  | 'all'
  | 'sent'
  | 'failed'
  | 'queued'
  | 'pending'
  | 'sending'
  | 'retrying';

export function filterWhatsAppQueueItems(
  items: WhatsAppQueueItem[],
  statusFilter: string,
  searchQuery: string
): WhatsAppQueueItem[] {
  const q = searchQuery.trim().toLowerCase();
  return (Array.isArray(items) ? items : []).filter((item) => {
    if (!item) return false;
    if (statusFilter === 'queued') {
      if (item.status !== 'pending' && item.status !== 'sending' && item.status !== 'retrying') {
        return false;
      }
    } else if (statusFilter !== 'all' && item.status !== statusFilter) {
      return false;
    }

    if (q) {
      const name = String(item.recipientName ?? '').toLowerCase();
      const target = String(item.target ?? '').toLowerCase();
      const msg = String(item.message ?? '').toLowerCase();
      const type = String(item.type ?? '').toLowerCase();
      const errText = String(item.error ?? '').toLowerCase();
      if (!name.includes(q) && !target.includes(q) && !msg.includes(q) && !type.includes(q) && !errText.includes(q)) {
        return false;
      }
    }
    return true;
  });
}

interface WhatsAppQueueProps {
  user: User;
  onStatsChange?: (stats: WhatsAppQueueStats) => void;
}

function safeFormatDateTime(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      day: '2-digit',
      month: 'short'
    }).format(d);
  } catch {
    return '-';
  }
}

function safeFormatTime(dateStr?: string): string {
  if (!dateStr) return '-';
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return '-';
    return new Intl.DateTimeFormat('id-ID', {
      hour: '2-digit',
      minute: '2-digit'
    }).format(d);
  } catch {
    return '-';
  }
}

export default function WhatsAppQueue({ user, onStatsChange }: WhatsAppQueueProps) {
  const [items, setItems] = useState<WhatsAppQueueItem[]>([]);
  const [stats, setStats] = useState<WhatsAppQueueStats>({
    total: 0,
    pending: 0,
    sending: 0,
    sent: 0,
    retrying: 0,
    failed: 0,
    alertsCount: 0
  });
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [statusFilter, setStatusFilter] = useState<WhatsAppQueueFilter>('all');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [selectedMessage, setSelectedMessage] = useState<WhatsAppQueueItem | null>(null);
  const [actionMessage, setActionMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [queueFetchError, setQueueFetchError] = useState<string | null>(null);
  const [showConfirmClearModal, setShowConfirmClearModal] = useState(false);
  const [totalStored, setTotalStored] = useState(0);
  const [isTruncated, setIsTruncated] = useState(false);

  const isItemStuckSending = (item?: WhatsAppQueueItem | null) => {
    if (!item || item.status !== 'sending') return false;
    const refTime = new Date(item.lastAttempt || item.createdAt || 0).getTime();
    return Number.isFinite(refTime) && Date.now() - refTime > 120000;
  };

  // Fetch queue data
  const fetchQueue = useCallback(async (isSilent = false) => {
    if (!isSilent) setRefreshing(true);
    try {
      const res: any = await api.getWhatsAppQueue();
      if (res.success) {
        setQueueFetchError(null);
        const list = res.items || [];
        setItems(list);
        setTotalStored(Number(res.totalStored ?? list.length));
        setIsTruncated(Boolean(res.truncated));
        if (res.stats) {
          setStats(res.stats);
          onStatsChange?.(res.stats);
        }
      } else {
        setQueueFetchError(res.error || res.message || 'Gagal memuat status antrean WhatsApp dari server.');
      }
    } catch (e: any) {
      setQueueFetchError(e?.message || 'Koneksi ke server antrean WhatsApp terputus.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [onStatsChange]);

  // Initial load and visibility-aware periodic polling (every 4 seconds)
  useEffect(() => {
    fetchQueue(false);
    const interval = setInterval(() => {
      if (typeof document === 'undefined' || !document.hidden) {
        fetchQueue(true);
      }
    }, 4000);
    const handleVisibility = () => {
      if (!document.hidden) {
        fetchQueue(true);
      }
    };
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [fetchQueue]);

  // Handle retry single item or all failed items
  const handleRetry = async (id?: string) => {
    try {
      const res = await api.retryWhatsAppQueue(id);
      if (res.success) {
        setActionMessage({
          type: 'success',
          text: res.message || 'Pesan berhasil dijadwalkan ulang untuk dicoba kirim.'
        });
        fetchQueue(true);
      }
    } catch (e: any) {
      setActionMessage({
        type: 'error',
        text: e.message || 'Gagal menjadwalkan ulang pesan.'
      });
    }
  };

  // Handle clearing queue
  const handleClear = async (filter: 'completed' | 'all') => {
    if (filter === 'all') {
      setShowConfirmClearModal(true);
      return;
    }
    executeClear('completed');
  };

  const executeClear = async (filter: 'completed' | 'all') => {
    setShowConfirmClearModal(false);
    try {
      const res = await api.clearWhatsAppQueue(filter);
      if (res.success) {
        setActionMessage({
          type: 'success',
          text: res.message || 'Antrean berhasil dibersihkan.'
        });
        fetchQueue(true);
      }
    } catch (e: any) {
      setActionMessage({
        type: 'error',
        text: e.message || 'Gagal membersihkan antrean.'
      });
    }
  };

  // Handle deleting single queue item
  const handleDeleteItem = async (id: string) => {
    try {
      const res = await api.deleteWhatsAppQueueItem(id);
      if (res.success) {
        setActionMessage({
          type: 'success',
          text: res.message || 'Pesan berhasil dihapus dari antrean.'
        });
        fetchQueue(true);
      }
    } catch (e: any) {
      setActionMessage({
        type: 'error',
        text: e.message || 'Gagal menghapus pesan.'
      });
    }
  };

  // Handle simulating a failure
  const handleSimulateFailure = async () => {
    try {
      const res = await api.simulateWhatsAppFailure();
      if (res.success) {
        setActionMessage({
          type: 'success',
          text: 'Simulasi pesan gagal berhasil dibuat. Notifikasi peringatan (Alert) kini aktif di Dashboard admin!'
        });
        fetchQueue(true);
      }
    } catch (e: any) {
      setActionMessage({
        type: 'error',
        text: e.message || 'Gagal membuat simulasi.'
      });
    }
  };

  const queuedCount = useMemo(
    () => Number(stats.pending || 0) + Number(stats.sending || 0) + Number(stats.retrying || 0),
    [stats.pending, stats.sending, stats.retrying]
  );

  // Filtered items list
  const filteredItems = useMemo(
    () => filterWhatsAppQueueItems(items, statusFilter, deferredSearch),
    [items, statusFilter, deferredSearch]
  );

  const activeFilterLabel = useMemo(() => {
    switch (statusFilter) {
      case 'sent':
        return 'Terkirim';
      case 'failed':
        return 'Gagal';
      case 'queued':
        return 'Antrean';
      case 'pending':
        return 'Menunggu';
      case 'sending':
        return 'Memproses';
      case 'retrying':
        return 'Auto-Retry';
      default:
        return 'Semua';
    }
  }, [statusFilter]);

  return (
    <div className="space-y-6">
      {queueFetchError && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 flex items-center justify-between gap-3 text-xs">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span className="font-medium">{queueFetchError}</span>
          </div>
          <button
            type="button"
            onClick={() => fetchQueue(false)}
            className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-bold cursor-pointer shrink-0"
          >
            Muat Ulang
          </button>
        </div>
      )}

      {/* ACTION MESSAGE TOAST */}
      <AnimatePresence>
        {actionMessage && (
          <motion.div
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -10 }}
            className={cn(
              "p-4 rounded-xl border flex items-center justify-between gap-3 text-xs shadow-xs",
              actionMessage.type === 'success' 
                ? "bg-emerald-50 border-emerald-200 text-emerald-800"
                : "bg-rose-50 border-rose-200 text-rose-800"
            )}
          >
            <div className="flex items-center gap-2">
              {actionMessage.type === 'success' ? (
                <CheckCircle2 size={18} className="text-emerald-600 shrink-0" />
              ) : (
                <AlertTriangle size={18} className="text-rose-600 shrink-0" />
              )}
              <span className="font-semibold">{actionMessage.text}</span>
            </div>
            <button
              onClick={() => setActionMessage(null)}
              className="text-xs font-bold underline opacity-80 hover:opacity-100"
            >
              Tutup
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* DASHBOARD ALERT NOTICE (IF FAILED MESSAGES EXCEEDED RETRY) */}
      {stats.alertsCount > 0 && (
        <div className="p-4 rounded-xl bg-rose-50 border-2 border-rose-300 text-rose-900 shadow-sm flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-10 h-10 rounded-xl bg-rose-600 text-white flex items-center justify-center shrink-0 shadow-sm animate-pulse">
              <ShieldAlert size={22} />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h4 className="text-xs font-black uppercase tracking-wider text-rose-900">
                  Peringatan Sistem: {stats.alertsCount} Pesan Melebihi Batas Auto-Retry!
                </h4>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-black uppercase bg-rose-200 text-rose-800">
                  Alert Aktif
                </span>
              </div>
              <p className="text-[11px] text-rose-700/90 mt-0.5">
                Pesan telah diulang sebanyak 3 kali namun tetap gagal. Harap periksa koneksi Fonnte atau nomor telepon penerima.
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              onClick={() => handleRetry()}
              className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold shadow-xs flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw size={13} />
              <span>Coba Ulang Semua Gagal</span>
            </button>
          </div>
        </div>
      )}

      {/* METRIC CARDS */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        {/* Total */}
        <div 
          onClick={() => setStatusFilter('all')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'all' ? "bg-slate-800 text-white border-slate-800 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Total Antrean</span>
            <Clock size={14} className="opacity-70" />
          </div>
          <p className="text-xl font-black">{stats.total}</p>
        </div>

        {/* Pending */}
        <div 
          onClick={() => setStatusFilter('pending')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'pending' ? "bg-amber-500 text-white border-amber-500 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Menunggu</span>
            <Clock size={14} className={statusFilter === 'pending' ? 'text-white' : 'text-amber-500'} />
          </div>
          <p className="text-xl font-black">{stats.pending}</p>
        </div>

        {/* Sending */}
        <div 
          onClick={() => setStatusFilter('sending')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'sending' ? "bg-blue-600 text-white border-blue-600 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Memproses</span>
            <RotateCw size={14} className={cn("animate-spin", statusFilter === 'sending' ? 'text-white' : 'text-blue-500')} />
          </div>
          <p className="text-xl font-black">{stats.sending}</p>
        </div>

        {/* Retrying (Auto-Retry) */}
        <div 
          onClick={() => setStatusFilter('retrying')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'retrying' ? "bg-orange-500 text-white border-orange-500 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Auto-Retry</span>
            <RotateCw size={14} className={statusFilter === 'retrying' ? 'text-white' : 'text-orange-500'} />
          </div>
          <p className="text-xl font-black">{stats.retrying}</p>
        </div>

        {/* Sent */}
        <div 
          onClick={() => setStatusFilter('sent')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'sent' ? "bg-emerald-600 text-white border-emerald-600 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Terkirim</span>
            <CheckCircle2 size={14} className={statusFilter === 'sent' ? 'text-white' : 'text-emerald-500'} />
          </div>
          <p className="text-xl font-black">{stats.sent}</p>
        </div>

        {/* Failed (Alert) */}
        <div 
          onClick={() => setStatusFilter('failed')}
          className={cn(
            "p-3.5 rounded-xl border transition-all cursor-pointer",
            statusFilter === 'failed' ? "bg-rose-600 text-white border-rose-600 shadow-sm" : "bg-white text-slate-800 border-slate-200 hover:bg-slate-50",
            stats.failed > 0 && statusFilter !== 'failed' && "border-rose-300 bg-rose-50/50"
          )}
        >
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-bold uppercase tracking-wider opacity-70">Gagal (Alert)</span>
            <AlertTriangle size={14} className={statusFilter === 'failed' ? 'text-white' : 'text-rose-500'} />
          </div>
          <p className={cn("text-xl font-black", stats.failed > 0 && statusFilter !== 'failed' && "text-rose-600")}>
            {stats.failed}
          </p>
        </div>
      </div>

      {/* AUTO-RETRY ENGINE SYSTEM INFO BANNER */}
      <div className="p-4 bg-slate-900 text-white rounded-xl shadow-xs space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-emerald-500/20 text-emerald-400 flex items-center justify-center">
              <Zap size={15} />
            </div>
            <h4 className="text-xs font-bold tracking-wide uppercase">
              Mekanisme Background Auto-Retry WhatsApp
            </h4>
          </div>
          <span className="text-[10px] font-mono px-2 py-0.5 bg-white/10 rounded text-slate-300">
            Node.js Queue Worker Active
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs text-slate-300">
          <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
            <p className="font-bold text-white text-[11px] mb-0.5">1. Rate-Limit Safety</p>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Pesan diproses bertahap (batch 2 pesan / 4 detik) untuk menjaga keamanan nomor WhatsApp dan mematuhi batas Fonnte.
            </p>
          </div>
          <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
            <p className="font-bold text-white text-[11px] mb-0.5">2. Exponential Backoff</p>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Jika terjadi kegagalan jaringan atau nomor sibuk, sistem otomatis mencoba ulang 3x dengan interval jeda 10 detik, 25 detik, dan 45 detik.
            </p>
          </div>
          <div className="bg-white/5 p-2.5 rounded-lg border border-white/10">
            <p className="font-bold text-white text-[11px] mb-0.5">3. Notifikasi Alert Admin</p>
            <p className="text-[10.5px] leading-relaxed text-slate-400">
              Jika 3x percobaan terlampaui dan masih gagal, sistem mengaktifkan peringatan prioritas tinggi di Dashboard admin.
            </p>
          </div>
        </div>
      </div>

      {/* CONTROLS & TABLE WORKBENCH */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
        {/* Table Top Bar */}
        <div className="p-4 border-b border-slate-100 bg-slate-50/50 flex flex-col md:flex-row items-stretch md:items-center justify-between gap-3">
          <div className="flex items-center gap-2 flex-wrap">
            <div className="relative">
              <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Cari penerima / nomor HP..."
                className="pl-8 pr-3 py-1.5 bg-white border border-slate-200 rounded-lg text-xs placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-brand-primary/20 w-48 sm:w-60"
              />
            </div>

            <div className="flex items-center gap-1 bg-white border border-slate-200 p-1 rounded-lg text-[11px] font-semibold flex-wrap">
              <button
                type="button"
                onClick={() => setStatusFilter('all')}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer",
                  statusFilter === 'all' ? "bg-slate-800 text-white shadow-2xs" : "text-slate-600 hover:bg-slate-100"
                )}
              >
                Semua ({stats.total || items.length})
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('sent')}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer inline-flex items-center gap-1",
                  statusFilter === 'sent' ? "bg-emerald-600 text-white shadow-2xs" : "text-slate-600 hover:bg-emerald-50 hover:text-emerald-700"
                )}
              >
                <CheckCircle2 size={12} />
                <span>Terkirim ({stats.sent})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('failed')}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer inline-flex items-center gap-1",
                  statusFilter === 'failed' ? "bg-rose-600 text-white shadow-2xs" : "text-slate-600 hover:bg-rose-50 hover:text-rose-700"
                )}
              >
                <AlertTriangle size={12} />
                <span>Gagal ({stats.failed})</span>
              </button>
              <button
                type="button"
                onClick={() => setStatusFilter('queued')}
                className={cn(
                  "px-2.5 py-1 rounded-md transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer inline-flex items-center gap-1",
                  statusFilter === 'queued' || statusFilter === 'pending' || statusFilter === 'sending' || statusFilter === 'retrying'
                    ? "bg-amber-600 text-white shadow-2xs"
                    : "text-slate-600 hover:bg-amber-50 hover:text-amber-700"
                )}
              >
                <Clock size={12} />
                <span>Antrean ({queuedCount})</span>
              </button>
            </div>
          </div>

          {/* Quick Actions */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              onClick={() => fetchQueue(false)}
              disabled={refreshing}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
              title="Perbarui daftar antrean"
            >
              <RefreshCw size={13} className={cn(refreshing && "animate-spin text-brand-primary")} />
              <span>{refreshing ? 'Memperbarui...' : 'Refresh'}</span>
            </button>

            {stats.failed > 0 && (
              <button
                onClick={() => handleRetry()}
                className="px-3 py-1.5 bg-rose-600 hover:bg-rose-700 text-white rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
                title="Coba kirim ulang semua pesan gagal"
              >
                <RotateCw size={13} />
                <span>Coba Ulang Gagal ({stats.failed})</span>
              </button>
            )}

            <button
              onClick={handleSimulateFailure}
              className="px-2.5 py-1.5 bg-purple-50 border border-purple-200 hover:bg-purple-100 text-purple-700 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors"
              title="Simulasikan 1 pesan gagal batas terlampaui untuk menguji peringatan Dashboard"
            >
              <Zap size={13} />
              <span>Uji Alert (Simulasi)</span>
            </button>

            <button
              id="btn-clear-completed-queue"
              onClick={() => handleClear('completed')}
              className="px-2.5 py-1.5 bg-white border border-slate-200 hover:bg-rose-50 hover:border-rose-200 hover:text-rose-600 text-slate-600 rounded-lg text-xs font-bold flex items-center gap-1.5 shadow-2xs transition-colors cursor-pointer"
              title="Bersihkan pesan yang berstatus 'Terkirim' maupun 'Gagal Terkirim' dari antrean"
            >
              <Trash2 size={13} />
              <span>Bersihkan Selesai</span>
            </button>
          </div>
        </div>

        {isTruncated && (
          <div className="px-4 py-2 bg-sky-50 border-b border-sky-200 text-sky-800 text-[11px] font-medium flex items-center justify-between gap-2">
            <span className="flex items-center gap-1.5">
              <Info size={13} className="text-sky-600 shrink-0" />
              <span>
                Menampilkan <strong>{items.length}</strong> antrean terbaru dari total <strong>{totalStored}</strong> pesan tersimpan di server. Gunakan tombol &quot;Bersihkan Selesai&quot; secara berkala agar daftar tetap ringan.
              </span>
            </span>
          </div>
        )}

        {/* Table Content */}
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-100 bg-slate-50/70 text-[10px] font-black uppercase tracking-wider text-slate-400">
                <th className="p-3">Waktu & Tipe</th>
                <th className="p-3">Penerima & Nomor WA</th>
                <th className="p-3">Pratinjau Pesan</th>
                <th className="p-3">Status Antrean</th>
                <th className="p-3">Auto-Retry</th>
                <th className="p-3 text-right">Aksi</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Loader2 size={24} className="animate-spin text-brand-primary mx-auto mb-2" />
                    <p className="text-xs">Memuat data antrean WhatsApp...</p>
                  </td>
                </tr>
              ) : filteredItems.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-12 text-center text-slate-400">
                    <Clock size={32} className="mx-auto mb-2 opacity-40" />
                    <p className="text-xs font-bold text-slate-600">
                      {statusFilter !== 'all' || searchQuery.trim()
                        ? `Tidak ada pesan dengan filter "${activeFilterLabel}"${searchQuery.trim() ? ` untuk "${searchQuery.trim()}"` : ''}`
                        : 'Tidak ada antrean pesan saat ini'}
                    </p>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      {statusFilter !== 'all' || searchQuery.trim()
                        ? 'Ubah filter status atau hapus kata kunci pencarian untuk melihat pesan lainnya.'
                        : 'Pesan baru dari menu Broadcast atau notifikasi otomatis akan muncul di sini.'}
                    </p>
                    {(statusFilter !== 'all' || searchQuery.trim()) && (
                      <button
                        type="button"
                        onClick={() => {
                          setStatusFilter('all');
                          setSearchQuery('');
                        }}
                        className="mt-3 px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-[11px] font-semibold cursor-pointer"
                      >
                        Tampilkan Semua Pesan
                      </button>
                    )}
                  </td>
                </tr>
              ) : (
                filteredItems.map((item) => {
                  const isFailed = item.status === 'failed';
                  const isRetrying = item.status === 'retrying';
                  const isSent = item.status === 'sent';
                  const isPending = item.status === 'pending';
                  const isSending = item.status === 'sending';
                  const isStuckSending = isItemStuckSending(item);

                  return (
                    <tr 
                      key={item.id} 
                      className={cn(
                        "hover:bg-slate-50/70 transition-colors",
                        isFailed && "bg-rose-50/40"
                      )}
                    >
                      {/* Waktu & Tipe */}
                      <td className="p-3 whitespace-nowrap">
                        <div className="font-mono text-[10px] text-slate-400">
                          {safeFormatDateTime(item.createdAt)}
                        </div>
                        <span className="inline-block mt-0.5 px-1.5 py-0.5 rounded text-[9px] font-black uppercase tracking-wider bg-slate-100 text-slate-600">
                          {item.type || 'Pesan'}
                        </span>
                      </td>

                      {/* Penerima */}
                      <td className="p-3">
                        <p className="font-bold text-slate-800 text-xs truncate max-w-[160px]">
                          {item.recipientName || 'Warga RT'}
                        </p>
                        <div className="flex items-center gap-1 text-[11px] text-slate-500 font-mono mt-0.5">
                          <Smartphone size={12} className="text-emerald-500" />
                          <span>+{item.target}</span>
                        </div>
                      </td>

                      {/* Isi Pesan Preview */}
                      <td className="p-3 max-w-xs">
                        <p className="text-slate-600 text-[11px] line-clamp-2">
                          {item.message}
                        </p>
                        <button
                          type="button"
                          onClick={() => setSelectedMessage(item)}
                          className="text-[10px] font-bold text-brand-primary hover:underline mt-0.5 flex items-center gap-1"
                        >
                          <Eye size={11} />
                          <span>Lihat Selengkapnya</span>
                        </button>
                      </td>

                      {/* Status */}
                      <td className="p-3 whitespace-nowrap">
                        {isPending && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-amber-50 text-amber-700 border border-amber-200">
                            <Clock size={12} />
                            <span>Menunggu</span>
                          </span>
                        )}
                        {isSending && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-blue-50 text-blue-700 border border-blue-200 animate-pulse">
                            <RotateCw size={12} className="animate-spin" />
                            <span>Mengirim...</span>
                          </span>
                        )}
                        {isRetrying && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-orange-50 text-orange-700 border border-orange-200">
                            <RotateCw size={12} className="animate-spin" />
                            <span>Ulang {item.retryCount}/{item.maxRetries}</span>
                          </span>
                        )}
                        {isSent && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-bold bg-emerald-50 text-emerald-700 border border-emerald-200">
                            <CheckCircle2 size={12} />
                            <span>Terkirim</span>
                          </span>
                        )}
                        {isFailed && (
                          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[10px] font-black uppercase bg-rose-100 text-rose-800 border border-rose-200">
                            <AlertTriangle size={12} />
                            <span>Batas Terlampaui</span>
                          </span>
                        )}

                        {item.error && (
                          <p className="text-[10px] text-rose-600 mt-1 truncate max-w-[180px]" title={item.error}>
                            {item.error}
                          </p>
                        )}
                      </td>

                      {/* Auto-Retry Details */}
                      <td className="p-3 whitespace-nowrap">
                        <div className="flex items-center gap-1 text-[11px] font-bold text-slate-700">
                          <span>Percobaan:</span>
                          <span className={cn(
                            "font-mono px-1.5 py-0.2 rounded",
                            isFailed ? "bg-rose-100 text-rose-700" : isRetrying ? "bg-orange-100 text-orange-700" : "bg-slate-100 text-slate-700"
                          )}>
                            {item.retryCount} / {item.maxRetries}
                          </span>
                        </div>
                        {isRetrying && (
                          <p className="text-[10px] text-orange-600 font-medium mt-0.5">
                            Jeda backoff aktif...
                          </p>
                        )}
                        {isFailed && (
                          <p className="text-[10px] text-rose-700 font-bold mt-0.5">
                            Memicu Alert Dashboard
                          </p>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="p-3 whitespace-nowrap text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          {(isFailed || isRetrying || isStuckSending) && (
                            <button
                              onClick={() => handleRetry(item.id)}
                              className="px-2 py-1 bg-brand-primary hover:bg-brand-hover text-white rounded text-[11px] font-bold flex items-center gap-1 shadow-2xs transition-colors cursor-pointer"
                              title={isStuckSending ? 'Pengiriman tertahan > 2 menit, klik untuk menjadwalkan ulang' : 'Coba kirim ulang sekarang'}
                            >
                              <RotateCw size={11} />
                              <span>Kirim Ulang</span>
                            </button>
                          )}
                          {isSent && (
                            <span className="text-[10px] text-slate-400 font-mono">
                              Selesai
                            </span>
                          )}
                          {!isFailed && !isRetrying && !isSent && !isStuckSending && (
                            <span className="text-[10px] text-slate-400">
                              Otomatis
                            </span>
                          )}
                          <button
                            onClick={() => handleDeleteItem(item.id)}
                            className="p-1 text-slate-400 hover:text-rose-600 hover:bg-rose-50 rounded transition-colors cursor-pointer"
                            title="Hapus pesan ini dari antrean"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* FULL MESSAGE PREVIEW MODAL */}
      <AnimatePresence>
        {selectedMessage && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
            <motion.div
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              onClick={() => setSelectedMessage(null)}
              className="absolute inset-0 bg-slate-900/60 backdrop-blur-xs"
            />
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-md bg-white rounded-2xl shadow-2xl p-5 space-y-4 border border-slate-200 z-10"
            >
              <div className="flex items-center justify-between border-b border-slate-100 pb-3">
                <div className="flex items-center gap-2">
                  <Smartphone size={18} className="text-emerald-600" />
                  <div>
                    <h3 className="text-xs font-bold text-slate-800">
                      Rincian Pesan WhatsApp
                    </h3>
                    <p className="text-[10px] text-slate-400 font-mono">
                      ID: {selectedMessage.id}
                    </p>
                  </div>
                </div>
                <button
                  onClick={() => setSelectedMessage(null)}
                  className="w-7 h-7 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 flex items-center justify-center text-xs font-bold"
                >
                  ✕
                </button>
              </div>

              {/* Recipient Details */}
              <div className="bg-slate-50 p-3 rounded-xl border border-slate-200 text-xs space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Penerima:</span>
                  <span className="font-bold text-slate-800">{selectedMessage.recipientName}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Nomor WhatsApp:</span>
                  <span className="font-mono font-bold text-slate-800">+{selectedMessage.target}</span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Percobaan Ulang:</span>
                  <span className="font-bold text-slate-800">{selectedMessage.retryCount} dari {selectedMessage.maxRetries} kali</span>
                </div>
                {selectedMessage.error && (
                  <div className="pt-2 border-t border-slate-200 mt-2 text-rose-700">
                    <span className="font-bold">Error Terakhir:</span>
                    <p className="text-[11px] mt-0.5 font-mono">{selectedMessage.error}</p>
                  </div>
                )}
              </div>

              {/* Full Message Preview Bubble */}
              <div className="bg-[#e5ddd5] p-3.5 rounded-xl">
                <div className="bg-white p-3 rounded-lg shadow-xs text-xs text-slate-800 whitespace-pre-wrap font-sans leading-relaxed">
                  {selectedMessage.message}
                  <div className="flex items-center justify-end gap-1 text-[9px] text-slate-400 mt-2">
                    <span>{safeFormatTime(selectedMessage.createdAt)}</span>
                    <span className="text-blue-500 font-bold">✓✓</span>
                  </div>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setSelectedMessage(null)}
                  className="px-4 py-2 border border-slate-200 text-slate-600 rounded-lg text-xs font-bold hover:bg-slate-50"
                >
                  Tutup
                </button>
                {(selectedMessage.status === 'failed' || selectedMessage.status === 'retrying' || isItemStuckSending(selectedMessage)) && (
                  <button
                    type="button"
                    onClick={() => {
                      handleRetry(selectedMessage.id);
                      setSelectedMessage(null);
                    }}
                    className="px-4 py-2 bg-brand-primary text-white rounded-lg text-xs font-bold hover:bg-brand-hover flex items-center gap-1.5"
                  >
                    <RotateCw size={13} />
                    <span>Coba Kirim Ulang Sekarang</span>
                  </button>
                )}
              </div>
            </motion.div>
          </div>
        )}

        {/* Modal Konfirmasi Hapus Semua Antrean */}
        {showConfirmClearModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/50 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.95 }}
              className="bg-white rounded-2xl max-w-sm w-full p-6 shadow-xl border border-slate-100 space-y-4"
            >
              <div className="flex items-center gap-3">
                <div className="w-10 h-10 rounded-full bg-rose-50 text-rose-600 flex items-center justify-center shrink-0">
                  <Trash2 size={20} />
                </div>
                <div>
                  <h3 className="font-bold text-slate-800 text-sm">Hapus Semua Riwayat?</h3>
                  <p className="text-xs text-slate-500 mt-0.5">Tindakan ini akan mengosongkan seluruh riwayat antrean pesan.</p>
                </div>
              </div>
              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setShowConfirmClearModal(false)}
                  className="px-3.5 py-2 text-xs font-semibold text-slate-600 hover:bg-slate-100 rounded-lg transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={() => executeClear('all')}
                  className="px-4 py-2 text-xs font-bold text-white bg-rose-600 hover:bg-rose-700 rounded-lg transition-colors shadow-xs"
                >
                  Ya, Hapus Semua
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>
    </div>
  );
}
