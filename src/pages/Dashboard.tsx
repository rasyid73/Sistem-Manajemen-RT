import { useState, useEffect } from 'react';
import {
  Users,
  Wallet,
  MessageSquare,
  FileText,
  TrendingUp,
  UsersRound,
  CreditCard,
  ShieldCheck,
  AlertTriangle,
  UserMinus,
  Info
} from 'lucide-react';
import {
  Bar,
  Line,
  ComposedChart,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell
} from 'recharts';
import { Link } from 'react-router-dom';
import { User, Pengaduan, Surat } from '../types';
import { api } from '../services/api';
import { formatCurrency, cn } from '../lib/utils';

const COLORS = ['#10b981', '#3b82f6', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899'];

export default function Dashboard({ user }: { user: User }) {
  const isOfficer = ['admin', 'ketua', 'sekretaris', 'bendahara'].includes(user.ROLE);

  const [stats, setStats] = useState({
    warga: 0,
    kk: 0,
    laki: 0,
    perempuan: 0,
    kasTunai: 0,
    kasBank: 0,
    pengaduan: 0,
    surat: 0,
    missingBirthDateCount: 0
  });
  const [statusWargaStats, setStatusWargaStats] = useState({
    total: 0,
    tetap: 0,
    tetapPersen: '0',
    pendatang: 0,
    pendatangPersen: '0'
  });
  const [ageDistribution, setAgeDistribution] = useState<any[]>([]);
  const [religionDistribution, setReligionDistribution] = useState<any[]>([]);
  const [recentPengaduan, setRecentPengaduan] = useState<Pengaduan[]>([]);
  const [waFailedAlerts, setWaFailedAlerts] = useState(0);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function loadData() {
      setLoadError(null);
      try {
        const [dashRes, pengaduanResult, suratResult, waQueueRes] = await Promise.all([
          api.fetch('getDashboardStats'),
          api.fetch('getPengaduan').catch(() => []),
          api.fetch('getSurat').catch(() => []),
          isOfficer ? api.getWhatsAppQueue().catch(() => null) : Promise.resolve(null)
        ]);

        const s = dashRes?.stats;
        const pengaduan: Pengaduan[] = Array.isArray(pengaduanResult) ? pengaduanResult : [];
        const surat: Surat[] = Array.isArray(suratResult) ? suratResult : [];

        if (s) {
          const totalActive = Number(s.totalWarga || 0);
          const statusMap = new Map<string, number>();
          if (Array.isArray(s.statusStats)) {
            s.statusStats.forEach((st: any) => {
              statusMap.set(String(st.name || ''), Number(st.value || 0));
            });
          }
          const pendatangCount = statusMap.get('Pendatang') || 0;
          const tetapCount = Math.max(0, totalActive - pendatangCount);
          const tetapPersen = totalActive > 0 ? ((tetapCount / totalActive) * 100).toFixed(1) : '0';
          const pendatangPersen = totalActive > 0 ? ((pendatangCount / totalActive) * 100).toFixed(1) : '0';

          setStatusWargaStats({
            total: totalActive,
            tetap: tetapCount,
            tetapPersen,
            pendatang: pendatangCount,
            pendatangPersen
          });

          const dist = Array.isArray(s.usiaStats)
            ? s.usiaStats.map((g: any) => ({
                name: `${g.name} (${g.range})`,
                laki: Number(g.laki || 0),
                perempuan: Number(g.perempuan || 0),
                jumlah: Number(g.jumlah || 0),
                value: Number(g.jumlah || 0)
              }))
            : [];

          setAgeDistribution(dist);
          setReligionDistribution(Array.isArray(s.agamaStats) ? s.agamaStats : []);
          setStats({
            warga: totalActive,
            kk: Number(s.totalKK || 0),
            laki: Number(s.laki || 0),
            perempuan: Number(s.perempuan || 0),
            kasTunai: Number(s.keuangan?.saldoKasTunai || 0),
            kasBank: Number(s.keuangan?.saldoBank || 0),
            pengaduan: pengaduan.filter((p) => p.STATUS !== 'Selesai' && p.STATUS !== 'Ditolak').length,
            surat: surat.filter((sr) => sr.STATUS === 'Pending' || sr.STATUS === 'Proses').length,
            missingBirthDateCount: Number(s.missingBirthDateCount || 0)
          });
        } else {
          setLoadError('Gagal memuat ringkasan statistik dashboard.');
        }

        setRecentPengaduan(pengaduan.slice(0, 5));
        if (isOfficer && waQueueRes?.stats?.alertsCount) {
          setWaFailedAlerts(Number(waQueueRes.stats.alertsCount || 0));
        }
      } catch (err: any) {
        console.error(err);
        setLoadError(err.message || 'Gagal memuat data dashboard.');
      } finally {
        setLoading(false);
      }
    }
    loadData();
  }, [isOfficer]);

  if (loading) {
    return (
      <div className="flex items-center justify-center h-full min-h-[400px]">
        <div className="animate-spin rounded-full h-12 w-12 border-t-2 border-b-2 border-brand-primary"></div>
      </div>
    );
  }

  return (
    <div className="space-y-8 max-w-7xl mx-auto">
      {loadError && (
        <div className="p-4 bg-rose-50 border border-rose-200 text-rose-700 rounded-xl text-xs font-bold flex items-center gap-2">
          <AlertTriangle size={16} className="shrink-0" />
          <span>{loadError}</span>
        </div>
      )}

      {isOfficer && waFailedAlerts > 0 && (
        <div className="p-4 bg-amber-50 border border-amber-200 text-amber-900 rounded-xl text-xs font-bold flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            <AlertTriangle size={16} className="text-amber-600 shrink-0" />
            <span>Terdapat {waFailedAlerts} pesan WhatsApp yang gagal terkirim dan perlu ditinjau.</span>
          </div>
          <Link
            to="/whatsapp?tab=queue"
            className="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-[11px] uppercase tracking-wider transition-colors"
          >
            Lihat Antrean WA
          </Link>
        </div>
      )}

      {/* STATS GRID */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-6">
        <StatCard
          label="Total Warga"
          value={stats.warga.toString()}
          subValue={`${stats.laki} L / ${stats.perempuan} P • ${statusWargaStats.tetapPersen}% Tetap`}
          icon={Users}
          color="text-brand-primary"
        />
        <StatCard
          label="Kepala Keluarga"
          value={stats.kk.toString()}
          subValue={`Rasio: ${(stats.warga / (stats.kk || 1)).toFixed(1)}/KK`}
          icon={UsersRound}
          color="text-blue-600"
        />
        <StatCard
          label="Saldo Kas Tunai"
          value={formatCurrency(stats.kasTunai)}
          subValue="Dana Di Bendahara"
          icon={Wallet}
          color="text-amber-600"
        />
        <StatCard
          label="Saldo Bank"
          value={formatCurrency(stats.kasBank)}
          subValue="Tersimpan Di Bank"
          icon={CreditCard}
          color="text-indigo-600"
        />
      </div>

      {/* STATUS WARGA & KEPENDUDUKAN SEJAJAR DENGAN GRAFIK SEBARAN AGAMA (3 KOLOM) */}
      <div className="space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
          {/* Kolom 1: Warga Bertempat Tinggal Tetap */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between hover:-translate-y-1 transition-all">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-emerald-800 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-100">
                    Status Kependudukan
                  </span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 mt-2">
                    Warga Bertempat Tinggal Tetap
                  </h4>
                </div>
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-100 text-emerald-600">
                  <ShieldCheck size={20} />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-3xl font-black text-slate-900 tracking-tighter">{statusWargaStats.tetap}</span>
                <span className="text-xs font-bold text-emerald-700 uppercase tracking-wider">Jiwa</span>
              </div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">
                {statusWargaStats.tetapPersen}% dari total • Domisili Tetap
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100">
              <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1.5">
                <span>Rasio Warga Tetap</span>
                <span className="text-emerald-700 font-black">{statusWargaStats.tetapPersen}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-emerald-500 rounded-full transition-all duration-500"
                  style={{ width: `${statusWargaStats.tetapPersen}%` }}
                />
              </div>
            </div>
          </div>

          {/* Kolom 2: Warga Pendatang */}
          <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between hover:-translate-y-1 transition-all">
            <div>
              <div className="flex justify-between items-start mb-4">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-widest text-blue-800 bg-blue-50 px-2 py-0.5 rounded border border-blue-100">
                    Status Kependudukan
                  </span>
                  <h4 className="text-xs font-black uppercase tracking-wider text-slate-700 mt-2">
                    Warga Pendatang
                  </h4>
                </div>
                <div className="p-2.5 rounded-lg bg-blue-50 border border-blue-100 text-blue-600">
                  <UserMinus size={20} />
                </div>
              </div>
              <div className="flex items-baseline gap-2 mb-1">
                <span className="text-3xl font-black text-slate-900 tracking-tighter">{statusWargaStats.pendatang}</span>
                <span className="text-xs font-bold text-blue-700 uppercase tracking-wider">Jiwa</span>
              </div>
              <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">
                {statusWargaStats.pendatangPersen}% dari total • Kontrak / Sewa / Kos
              </p>
            </div>

            <div className="mt-5 pt-3 border-t border-slate-100">
              <div className="flex justify-between text-[10px] font-bold text-slate-500 mb-1.5">
                <span>Rasio Warga Pendatang</span>
                <span className="text-blue-700 font-black">{statusWargaStats.pendatangPersen}%</span>
              </div>
              <div className="h-2 w-full bg-slate-100 rounded-full overflow-hidden">
                <div
                  className="h-full bg-blue-500 rounded-full transition-all duration-500"
                  style={{ width: `${statusWargaStats.pendatangPersen}%` }}
                />
              </div>
            </div>
          </div>

          {/* Kolom 3: Grafik Sebaran Agama (Sejajar dengan Status Warga) */}
          <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-sm flex flex-col justify-between hover:-translate-y-1 transition-all overflow-hidden">
            <div>
              <div className="flex justify-between items-center mb-2 pb-2 border-b border-slate-100">
                <h4 className="text-xs font-black uppercase tracking-widest text-slate-500 italic flex items-center gap-2">
                  <Users size={16} className="text-emerald-500" />
                  Sebaran Agama
                </h4>
                <span className="text-[10px] font-bold text-slate-400 font-mono">
                  {religionDistribution.reduce((acc, cur) => acc + (cur.value || 0), 0)} Jiwa
                </span>
              </div>

              <div className="flex items-center gap-2 py-1">
                <div className="w-[115px] h-[115px] shrink-0">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={religionDistribution}
                        cx="50%"
                        cy="50%"
                        innerRadius={30}
                        outerRadius={50}
                        paddingAngle={3}
                        dataKey="value"
                      >
                        {religionDistribution.map((_, index) => (
                          <Cell key={`cell-rel-${index}`} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip
                        contentStyle={{ borderRadius: '8px', border: 'none', boxShadow: '0 4px 6px -1px rgb(0 0 0 / 0.1)', fontSize: '11px', fontWeight: 'bold' }}
                      />
                    </PieChart>
                  </ResponsiveContainer>
                </div>

                <div className="flex-1 max-h-[115px] overflow-y-auto pr-1 space-y-1">
                  {religionDistribution.map((item, index) => (
                    <div key={item.name} className="flex items-center justify-between text-[11px] py-0.5 border-b border-slate-50 last:border-0">
                      <div className="flex items-center gap-1.5 truncate">
                        <span className="w-2 h-2 rounded-full shrink-0" style={{ backgroundColor: COLORS[index % COLORS.length] }}></span>
                        <span className="font-semibold text-slate-700 truncate">{item.name}</span>
                      </div>
                      <span className="font-bold text-slate-900 ml-1.5 font-mono shrink-0">{item.value}</span>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            <div className="pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              <span>{religionDistribution.length} Aliran / Agama</span>
              <span className="text-brand-primary">Grafik Sebaran</span>
            </div>
          </div>
        </div>
      </div>

      {/* SEBARAN KELOMPOK UMUR (BAR LAKI-LAKI, PEREMPUAN & GARIS JUMLAH) */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
        <div className="p-5 border-b border-slate-100 bg-slate-50/50 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 italic flex items-center gap-2">
              <TrendingUp size={16} className="text-brand-primary" />
              Sebaran Kelompok Umur
            </h3>
            <p className="text-[10px] font-bold text-slate-400 uppercase tracking-wider mt-0.5">
              Demografi Usia Penduduk (Laki-laki, Perempuan, dan Jumlah Total)
            </p>
            {stats.missingBirthDateCount > 0 && (
              <p className="inline-flex items-center gap-1.5 text-[11px] font-medium text-amber-700 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg mt-2">
                <Info size={13} className="shrink-0" />
                <span>{stats.missingBirthDateCount} warga belum memiliki data tanggal lahir sehingga tidak dihitung pada grafik usia.</span>
              </p>
            )}
          </div>

          {/* Legenda Grafik */}
          <div className="flex flex-wrap items-center gap-3 text-xs font-bold">
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-blue-50 border border-blue-200 rounded-lg text-blue-700">
              <span className="w-3 h-3 rounded-xs bg-blue-600 inline-block"></span>
              <span>Laki-laki ({ageDistribution.reduce((acc, cur) => acc + (cur.laki || 0), 0)})</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-pink-50 border border-pink-200 rounded-lg text-pink-700">
              <span className="w-3 h-3 rounded-xs bg-pink-500 inline-block"></span>
              <span>Perempuan ({ageDistribution.reduce((acc, cur) => acc + (cur.perempuan || 0), 0)})</span>
            </div>
            <div className="flex items-center gap-1.5 px-2.5 py-1 bg-emerald-50 border border-emerald-200 rounded-lg text-emerald-800">
              <span className="w-3 h-1 bg-emerald-600 rounded-full inline-block"></span>
              <span>Jumlah Total ({ageDistribution.reduce((acc, cur) => acc + (cur.jumlah || 0), 0)})</span>
            </div>
          </div>
        </div>

        <div className="p-4 h-[320px]">
          <ResponsiveContainer width="100%" height="100%">
            <ComposedChart data={ageDistribution} margin={{ top: 20, right: 25, bottom: 25, left: -10 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="#f1f5f9" />
              <XAxis
                dataKey="name"
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 11, fontWeight: 700, fill: '#475569' }}
                interval={0}
              />
              <YAxis
                axisLine={false}
                tickLine={false}
                tick={{ fontSize: 10, fontWeight: 700, fill: '#64748b' }}
                allowDecimals={false}
              />
              <Tooltip
                cursor={{ fill: '#f8fafc' }}
                content={({ active, payload, label }) => {
                  if (active && payload && payload.length) {
                    const dataObj = payload[0].payload;
                    return (
                      <div className="bg-white p-3 rounded-xl border border-slate-200 shadow-xl text-xs space-y-1.5 min-w-[170px]">
                        <p className="font-black text-slate-900 border-b border-slate-100 pb-1 uppercase tracking-wider text-[11px]">
                          {label}
                        </p>
                        <div className="flex justify-between items-center text-blue-600 font-bold">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-blue-600"></span>
                            Laki-laki:
                          </span>
                          <span className="font-mono">{dataObj.laki || 0} jiwa</span>
                        </div>
                        <div className="flex justify-between items-center text-pink-600 font-bold">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-pink-500"></span>
                            Perempuan:
                          </span>
                          <span className="font-mono">{dataObj.perempuan || 0} jiwa</span>
                        </div>
                        <div className="flex justify-between items-center text-emerald-700 font-black pt-1 border-t border-slate-100">
                          <span className="flex items-center gap-1.5">
                            <span className="w-2 h-2 rounded-full bg-emerald-600"></span>
                            Jumlah Total:
                          </span>
                          <span className="font-mono">{dataObj.jumlah || 0} jiwa</span>
                        </div>
                      </div>
                    );
                  }
                  return null;
                }}
              />
              <Bar
                dataKey="laki"
                name="Laki-laki"
                fill="#2563eb"
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
              />
              <Bar
                dataKey="perempuan"
                name="Perempuan"
                fill="#ec4899"
                radius={[4, 4, 0, 0]}
                maxBarSize={36}
              />
              <Line
                type="monotone"
                dataKey="jumlah"
                name="Jumlah"
                stroke="#059669"
                strokeWidth={3}
                dot={{ r: 4, strokeWidth: 2, fill: '#ffffff', stroke: '#059669' }}
                activeDot={{ r: 6, stroke: '#059669', strokeWidth: 2 }}
              />
            </ComposedChart>
          </ResponsiveContainer>
        </div>

        {/* Breakdown Kartu untuk 6 Kelompok Usia */}
        <div className="p-4 bg-slate-50/70 border-t border-slate-100 grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
          {ageDistribution.map((item) => (
            <div key={item.name} className="bg-white p-3 rounded-xl border border-slate-200/80 shadow-2xs text-center flex flex-col justify-between">
              <span className="text-[10px] font-black uppercase tracking-wider text-slate-500 truncate block">
                {item.name}
              </span>
              <p className="text-xl font-black text-slate-900 my-1 font-mono tracking-tight">
                {item.jumlah} <span className="text-[10px] font-bold text-slate-400">Jiwa</span>
              </p>
              <div className="flex justify-center items-center gap-2 text-[10px] font-bold text-slate-500 pt-1 border-t border-slate-100 font-mono">
                <span className="text-blue-600">{item.laki} L</span>
                <span>•</span>
                <span className="text-pink-600">{item.perempuan} P</span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* RECENT ACTIVITY TABLE */}
      <div className="bg-white rounded-xl border border-slate-200 shadow-sm flex flex-col overflow-hidden">
        <div className="p-5 border-b border-slate-100 flex justify-between items-center bg-slate-50/50">
          <h3 className="text-xs font-black uppercase tracking-widest text-slate-500 italic flex items-center gap-2">
            <MessageSquare size={16} className="text-emerald-600" />
            {isOfficer ? 'Pengaduan & Aspirasi Masuk' : 'Pengaduan & Aspirasi Saya'}
          </h3>
          <span className="text-[10px] font-bold text-slate-400">STATUS TERKINI</span>
        </div>
        <div className="flex-1 overflow-x-auto">
          <table className="w-full text-left">
            <thead>
              <tr className="text-[10px] uppercase text-slate-400 font-black border-b border-slate-100 bg-slate-50/30">
                <th className="px-6 py-4 tracking-widest">Tanggal</th>
                <th className="px-6 py-4 tracking-widest">Kategori</th>
                <th className="px-6 py-4 tracking-widest">Status</th>
              </tr>
            </thead>
            <tbody className="text-xs divide-y divide-slate-100">
              {recentPengaduan.length === 0 ? (
                <tr>
                  <td colSpan={3} className="px-6 py-12 text-center text-slate-400 font-bold uppercase tracking-widest">Belum ada pengaduan.</td>
                </tr>
              ) : (
                recentPengaduan.map((p) => (
                  <tr key={p.ID_PENGADUAN} className="hover:bg-slate-50/50 transition-colors group">
                    <td className="px-6 py-4 text-slate-500 font-mono italic">{p.TANGGAL}</td>
                    <td className="px-6 py-4 font-bold text-slate-700 uppercase tracking-tight">{p.KATEGORI}</td>
                    <td className="px-6 py-4">
                      <span className={cn(
                        "px-2 py-0.5 rounded text-[10px] font-black uppercase tracking-widest border",
                        p.STATUS === 'Selesai' ? "bg-emerald-50 text-emerald-700 border-emerald-100" :
                        p.STATUS === 'Diproses' ? "bg-blue-50 text-blue-700 border-blue-100" :
                        p.STATUS === 'Ditolak' ? "bg-slate-100 text-slate-600 border-slate-200" :
                        "bg-rose-50 text-rose-700 border-rose-100"
                      )}>
                        {p.STATUS}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* QUICK STATS - TASKS */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
        <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-emerald-200 transition-all">
          <div className="relative z-10">
            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-6 flex items-center gap-2">
              <FileText size={14} className="text-emerald-500" />
              Persuratan Aktif
            </h4>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black text-slate-900 tracking-tighter">{stats.surat}</span>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest italic">Dokumen Diproses</span>
            </div>
          </div>
          <FileText size={120} className="absolute -right-8 -bottom-8 text-slate-50 group-hover:text-emerald-50 transition-colors" />
        </div>

        <div className="bg-white p-8 rounded-xl border border-slate-200 shadow-sm relative overflow-hidden group hover:border-orange-200 transition-all">
          <div className="relative z-10">
            <h4 className="text-[10px] font-black uppercase tracking-[0.2em] text-slate-400 mb-6 flex items-center gap-2">
              <MessageSquare size={14} className="text-orange-500" />
              Aspirasi Pending
            </h4>
            <div className="flex items-baseline gap-2">
              <span className="text-4xl font-black text-slate-900 tracking-tighter">{stats.pengaduan}</span>
              <span className="text-xs font-bold text-slate-400 uppercase tracking-widest italic">Laporan Terbuka</span>
            </div>
          </div>
          <MessageSquare size={120} className="absolute -right-8 -bottom-8 text-slate-50 group-hover:text-orange-50 transition-colors" />
        </div>
      </div>
    </div>
  );
}

function StatCard({ label, value, subValue, icon: Icon, color }: any) {
  return (
    <div className="bg-white p-6 rounded-xl border border-slate-200 shadow-sm hover:-translate-y-1 transition-all">
      <div className="flex justify-between items-start mb-4">
        <p className="text-slate-500 text-[10px] font-black uppercase tracking-widest">{label}</p>
        <div className={cn("p-2 rounded-lg bg-slate-50 border border-slate-100", color)}>
          <Icon size={18} />
        </div>
      </div>
      <p className="text-3xl font-black text-slate-900 tracking-tighter mb-1">{value}</p>
      <p className="text-[10px] font-bold text-slate-400 uppercase tracking-widest italic">{subValue}</p>
    </div>
  );
}
