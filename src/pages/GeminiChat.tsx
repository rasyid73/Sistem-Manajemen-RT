import React, { useState, useEffect, useRef } from 'react';
import {
  Bot,
  Send,
  Sparkles,
  Copy,
  Check,
  MessageSquare,
  Zap,
  BookOpen,
  Scale,
  Loader2,
  Trash2,
  ArrowRight
} from 'lucide-react';
import { motion } from 'motion/react';
import { useNavigate } from 'react-router-dom';
import { User, Setting } from '../types';
import { api } from '../services/api';
import { cn } from '../lib/utils';

interface ChatMessage {
  id: string;
  role: 'user' | 'model';
  text: string;
  timestamp: string;
  modelUsed?: string;
  roleName?: string;
  isWelcome?: boolean;
  isError?: boolean;
}

const CHAT_ROLES = [
  {
    id: 'administrasi',
    name: 'Asisten Administrasi & Warga',
    icon: BookOpen,
    desc: 'Bantuan surat, syarat KTP/KK, iuran kas, dan layanan umum warga',
    defaultModel: 'gemini-3.8-flash',
    badge: 'Umum & Pintar',
    color: 'border-blue-500 text-blue-700 bg-blue-50',
  },
  {
    id: 'penyusun-surat',
    name: 'Penyusun Draf Surat & Broadcast WA',
    icon: MessageSquare,
    desc: 'Menulis draf surat keterangan resmi & pesan siaran WhatsApp siap kirim',
    defaultModel: 'gemini-3.8-flash',
    badge: 'Tugas Umum',
    color: 'border-emerald-500 text-emerald-700 bg-emerald-50',
  },
  {
    id: 'konsultan-regulasi',
    name: 'Konsultan Regulasi & Problem Solver',
    icon: Scale,
    desc: 'Musyawarah mufakat, solusi konflik bertetangga & kebijakan RT/RW',
    defaultModel: 'gemini-4-hydrogen',
    badge: 'Tugas Kompleks',
    color: 'border-purple-500 text-purple-700 bg-purple-50',
  },
  {
    id: 'cepat',
    name: 'Tanya Jawab Kilat (Cepat)',
    icon: Zap,
    desc: 'Pertanyaan singkat to the point dengan latensi minimal',
    defaultModel: 'gemini-3.1-flash-lite',
    badge: 'Respons Cepat',
    color: 'border-amber-500 text-amber-700 bg-amber-50',
  },
];

const AVAILABLE_MODELS = [
  { id: 'gemini-3.8-flash', label: 'gemini-3.8-flash (Standar Pintar)', type: 'Flagship & Basic Text' },
  { id: 'gemini-4-hydrogen', label: 'gemini-4-hydrogen (Complex Reasoning)', type: 'Penalaran Mendalam' },
  { id: 'gemini-3.1-flash-lite', label: 'gemini-3.1-flash-lite (Fast)', type: 'Kecepatan Tinggi' },
];

const SUGGESTED_PROMPTS = [
  {
    roleId: 'penyusun-surat',
    title: 'Draf Pesan WA Kerja Bakti',
    prompt:
      'Buatkan draf pesan broadcast WhatsApp untuk mengundang seluruh warga kerja bakti bersih saluran drainase hari Minggu besok. Sisipkan tag {nama}, {tanggal}, {kegiatan}.',
  },
  {
    roleId: 'penyusun-surat',
    title: 'Pengingat Iuran yang Ramah',
    prompt:
      'Buatkan pesan WhatsApp pengingat iuran kas RT bulanan yang sopan dan ramah untuk warga yang belum bayar, gunakan variabel {nama}, {bulan}, {nominal}.',
  },
  {
    roleId: 'administrasi',
    title: 'Syarat Surat Pengantar KTP',
    prompt:
      'Apa saja berkas persyaratan yang harus disiapkan warga jika ingin mengurus Surat Pengantar KTP / KK baru di kantor kelurahan?',
  },
  {
    roleId: 'konsultan-regulasi',
    title: 'Solusi Parkir Mobil di Jalan Sempit',
    prompt:
      'Bagaimana cara terbaik dan musyawarah yang bijak untuk pengurus RT menangani warga yang parkir mobil sembarangan di jalan gang sempit sehingga mengganggu tetangga?',
  },
];

const STORAGE_KEY_PREFIX = 'rt_gemini_chat_history_v1_';

export default function GeminiChatPage({ user }: { user: User }) {
  const navigate = useNavigate();
  const [rtSettings, setRtSettings] = useState<Partial<Setting>>({ RT: '004', RW: '003' });
  const [confirmClear, setConfirmClear] = useState(false);
  const storageKey = `${STORAGE_KEY_PREFIX}${user.ID_USER || user.USERNAME || 'anon'}`;

  const createWelcomeMsg = (): ChatMessage => ({
    id: 'welcome',
    role: 'model',
    isWelcome: true,
    text: `Halo Bapak/Ibu **${user.NAMA}**! 👋\n\nSaya adalah **Gemini AI Assistant** untuk Sistem Administrasi RT. Saya siap membantu Anda dalam:\n- 📝 Menyusun draf pesan WhatsApp broadcast & surat pengantar resmi\n- 📋 Memberikan informasi persyaratan berkas & administrasi kependudukan\n- ⚖️ Konsultasi regulasi RT/RW, penanganan konflik warga & problem solving\n- ⚡ Tanya jawab kilat seputar tata kelola lingkungan.\n\nSilakan pilih peran atau model di atas, lalu ajukan pertanyaan Anda!`,
    timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    modelUsed: 'gemini-3.8-flash',
    roleName: 'Asisten Administrasi & Layanan Warga',
  });

  const [messages, setMessages] = useState<ChatMessage[]>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch {}
    return [createWelcomeMsg()];
  });

  useEffect(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed) && parsed.length > 0) {
          setMessages(parsed);
          return;
        }
      }
    } catch {}
    setMessages([createWelcomeMsg()]);
  }, [storageKey]);

  const [inputPrompt, setInputPrompt] = useState('');
  const [selectedRoleId, setSelectedRoleId] = useState('administrasi');
  const [selectedModel, setSelectedModel] = useState('gemini-3.8-flash');
  const [loading, setLoading] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const messagesEndRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeRole = CHAT_ROLES.find((r) => r.id === selectedRoleId) || CHAT_ROLES[0];
  const canBroadcast = ['admin', 'ketua', 'sekretaris'].includes(user.ROLE);

  useEffect(() => {
    api
      .fetch('getSettings')
      .then((res) => {
        if (Array.isArray(res) && res[0]) setRtSettings(res[0]);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(messages));
    } catch {}
  }, [messages, storageKey]);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, loading]);

  const handleRoleChange = (roleId: string) => {
    setSelectedRoleId(roleId);
    const roleObj = CHAT_ROLES.find((r) => r.id === roleId);
    if (roleObj) {
      setSelectedModel(roleObj.defaultModel);
    }
  };

  const handleSendMessage = async (textToSend?: string) => {
    const query = (textToSend || inputPrompt).trim();
    if (!query || loading) return;

    const userMsg: ChatMessage = {
      id: 'user-' + Date.now(),
      role: 'user',
      text: query,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
    };

    const newHistory = [...messages, userMsg];
    setMessages(newHistory);
    setInputPrompt('');
    setLoading(true);

    try {
      // Strip synthetic welcome and error banners so conversation stays strictly valid multi-turn turns
      const payloadMessages = newHistory
        .filter((m) => !m.isWelcome && !m.isError)
        .map((m) => ({
          role: m.role,
          text: m.text,
        }));

      const res = await api.sendGeminiChat({
        messages: payloadMessages,
        roleId: selectedRoleId,
        model: selectedModel,
      });

      if (res.success && res.text) {
        const modelMsg: ChatMessage = {
          id: 'model-' + Date.now(),
          role: 'model',
          text: res.text,
          timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          modelUsed: res.model || selectedModel,
          roleName: res.roleName || activeRole.name,
        };
        setMessages((prev) => [...prev, modelMsg]);
      } else {
        const errorMsg: ChatMessage = {
          id: 'err-' + Date.now(),
          role: 'model',
          isError: true,
          text: `⚠️ Maaf, gagal memproses permintaan: ${res.message || 'Terjadi gangguan koneksi ke layanan AI.'}`,
          timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
          modelUsed: selectedModel,
          roleName: activeRole.name,
        };
        setMessages((prev) => [...prev, errorMsg]);
      }
    } catch (err: any) {
      const errorMsg: ChatMessage = {
        id: 'err-' + Date.now(),
        role: 'model',
        isError: true,
        text: `⚠️ Terjadi kesalahan: ${err.message || 'Koneksi gagal'}`,
        timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      };
      setMessages((prev) => [...prev, errorMsg]);
    } finally {
      setLoading(false);
      setTimeout(() => textareaRef.current?.focus(), 50);
    }
  };

  const handleCopyText = (id: string, text: string) => {
    navigator.clipboard?.writeText(text).catch(() => {});
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const executeClearChat = () => {
    const initialWelcome: ChatMessage = {
      id: 'welcome-' + Date.now(),
      role: 'model',
      isWelcome: true,
      text: `Percakapan telah direset. Ada hal yang bisa saya bantu sekarang, Bapak/Ibu **${user.NAMA}**?`,
      timestamp: new Date().toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' }),
      modelUsed: selectedModel,
      roleName: activeRole.name,
    };
    setMessages([initialWelcome]);
    localStorage.removeItem(storageKey);
    setConfirmClear(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSendMessage();
    }
  };

  return (
    <div className="space-y-6 max-w-6xl mx-auto pb-12">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-6 rounded-2xl border border-slate-200 shadow-xs">
        <div className="flex items-center gap-3.5">
          <div className="w-12 h-12 rounded-2xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shadow-md shadow-indigo-600/20">
            <Sparkles size={24} />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-black text-slate-800 tracking-tight">
                Gemini Chatbot Asisten RT
              </h2>
              <span className="px-2.5 py-0.5 rounded-full bg-purple-100 text-purple-800 text-[10px] font-black uppercase tracking-wider">
                Multi-Turn AI
              </span>
            </div>
            <p className="text-xs text-slate-500 font-medium mt-0.5">
              Asisten kecerdasan buatan terintegrasi untuk pengurus dan warga RT {rtSettings.RT || '004'} / RW {rtSettings.RW || '003'}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          <div className="flex items-center gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-1.5">
            <Bot size={15} className="text-indigo-600" />
            <span className="text-[10px] font-bold text-slate-400 uppercase tracking-wider">
              Model:
            </span>
            <select
              value={selectedModel}
              onChange={(e) => setSelectedModel(e.target.value)}
              className="text-xs font-bold text-slate-800 bg-transparent outline-none cursor-pointer"
            >
              {AVAILABLE_MODELS.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.id} ({m.type})
                </option>
              ))}
            </select>
          </div>

          {!confirmClear ? (
            <button
              type="button"
              onClick={() => setConfirmClear(true)}
              className="flex items-center gap-1.5 px-3 py-2 bg-slate-100 hover:bg-rose-50 hover:text-rose-600 text-slate-600 rounded-xl text-xs font-bold transition-colors cursor-pointer"
              title="Bersihkan riwayat percakapan"
            >
              <Trash2 size={14} />
              <span className="hidden sm:inline">Reset Chat</span>
            </button>
          ) : (
            <div className="flex items-center gap-1.5 bg-rose-50 border border-rose-200 px-2.5 py-1.5 rounded-xl">
              <span className="text-[11px] font-bold text-rose-800">Hapus riwayat?</span>
              <button
                type="button"
                onClick={executeClearChat}
                className="px-2 py-0.5 bg-rose-600 text-white rounded text-[10px] font-bold cursor-pointer"
              >
                Ya
              </button>
              <button
                type="button"
                onClick={() => setConfirmClear(false)}
                className="px-2 py-0.5 bg-white text-slate-600 border border-slate-200 rounded text-[10px] font-bold cursor-pointer"
              >
                Batal
              </button>
            </div>
          )}
        </div>
      </div>

      <div>
        <label className="block text-[10px] font-black uppercase tracking-wider text-slate-400 mb-2">
          Pilih Peran & Spesialisasi Asisten:
        </label>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {CHAT_ROLES.map((role) => {
            const isSelected = selectedRoleId === role.id;
            const Icon = role.icon;
            return (
              <button
                key={role.id}
                type="button"
                onClick={() => handleRoleChange(role.id)}
                className={cn(
                  'p-3.5 rounded-xl border-2 text-left transition-all cursor-pointer relative flex flex-col justify-between h-full shadow-2xs',
                  isSelected
                    ? 'bg-white border-indigo-600 shadow-md shadow-indigo-600/10 ring-2 ring-indigo-600/20'
                    : 'bg-white border-slate-200 hover:border-slate-300 opacity-80 hover:opacity-100'
                )}
              >
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <div
                      className={cn(
                        'w-8 h-8 rounded-lg flex items-center justify-center',
                        isSelected ? 'bg-indigo-600 text-white' : 'bg-slate-100 text-slate-600'
                      )}
                    >
                      <Icon size={16} />
                    </div>
                    <span
                      className={cn(
                        'text-[9px] font-black uppercase px-2 py-0.5 rounded-full tracking-wider',
                        role.color
                      )}
                    >
                      {role.badge}
                    </span>
                  </div>
                  <h4 className="text-xs font-bold text-slate-800 leading-snug">{role.name}</h4>
                  <p className="text-[11px] text-slate-500 mt-1 line-clamp-2 leading-relaxed">
                    {role.desc}
                  </p>
                </div>
                <div className="mt-3 pt-2 border-t border-slate-100 flex items-center justify-between text-[10px] text-slate-400 font-mono">
                  <span>Model:</span>
                  <span className="font-bold text-indigo-600">{role.defaultModel}</span>
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="flex items-center gap-1.5 mb-2">
          <Sparkles size={13} className="text-amber-500" />
          <span className="text-[10px] font-black uppercase tracking-wider text-slate-400">
            Inspirasi Pertanyaan Cepat:
          </span>
        </div>
        <div className="flex flex-wrap gap-2">
          {SUGGESTED_PROMPTS.map((item, idx) => (
            <button
              key={idx}
              type="button"
              onClick={() => {
                handleRoleChange(item.roleId);
                handleSendMessage(item.prompt);
              }}
              className="text-left px-3 py-1.5 bg-white hover:bg-indigo-50/70 border border-slate-200 hover:border-indigo-300 rounded-lg text-xs font-semibold text-slate-700 transition-all flex items-center gap-1.5 shadow-2xs group cursor-pointer"
            >
              <span>{item.title}</span>
              <ArrowRight
                size={11}
                className="text-slate-400 group-hover:text-indigo-600 transition-colors"
              />
            </button>
          ))}
        </div>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden flex flex-col h-[580px]">
        <div className="px-6 py-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-pulse"></span>
            <span className="text-xs font-bold text-slate-800">
              Sesi Obrolan Aktif: <span className="text-indigo-600">{activeRole.name}</span>
            </span>
          </div>
          <span className="text-[10px] font-mono text-slate-400 bg-white border border-slate-200 px-2 py-0.5 rounded">
            {selectedModel}
          </span>
        </div>

        <div className="flex-1 overflow-y-auto p-6 space-y-5 bg-slate-50/40">
          {messages.map((msg) => {
            const isUser = msg.role === 'user';
            return (
              <motion.div
                key={msg.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.18 }}
                className={cn(
                  'flex items-start gap-3 max-w-[85%]',
                  isUser ? 'ml-auto flex-row-reverse' : 'mr-auto'
                )}
              >
                <div
                  className={cn(
                    'w-8 h-8 rounded-xl flex items-center justify-center text-xs font-black shrink-0 shadow-xs',
                    isUser
                      ? 'bg-slate-800 text-white'
                      : 'bg-gradient-to-tr from-purple-600 to-indigo-600 text-white'
                  )}
                >
                  {isUser ? user.NAMA.charAt(0).toUpperCase() : <Sparkles size={14} />}
                </div>

                <div
                  className={cn(
                    'rounded-2xl p-4 text-xs leading-relaxed space-y-2 shadow-xs relative group',
                    isUser
                      ? 'bg-slate-900 text-white rounded-tr-xs'
                      : msg.isError
                      ? 'bg-rose-50 text-rose-900 border border-rose-200 rounded-tl-xs'
                      : 'bg-white text-slate-800 border border-slate-200 rounded-tl-xs'
                  )}
                >
                  <div
                    className={cn(
                      'flex items-center gap-2 text-[10px] pb-1 border-b font-medium',
                      isUser
                        ? 'border-slate-800 text-slate-400 justify-end'
                        : 'border-slate-100 text-slate-400 justify-between'
                    )}
                  >
                    {!isUser && (
                      <span className="font-bold text-indigo-700 bg-indigo-50 px-1.5 py-0.5 rounded">
                        {msg.roleName || activeRole.name}
                      </span>
                    )}
                    <span className="font-mono">{msg.timestamp}</span>
                  </div>

                  <div className="whitespace-pre-wrap font-sans text-xs select-text leading-relaxed">
                    {msg.text}
                  </div>

                  {!isUser && !msg.isError && (
                    <div className="pt-2 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleCopyText(msg.id, msg.text)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                          title="Salin teks ke clipboard"
                        >
                          {copiedId === msg.id ? (
                            <>
                              <Check size={11} className="text-emerald-600" />
                              <span className="text-emerald-700">Tersalin!</span>
                            </>
                          ) : (
                            <>
                              <Copy size={11} />
                              <span>Salin Jawaban</span>
                            </>
                          )}
                        </button>

                        {canBroadcast &&
                        (msg.text.includes('*') ||
                          msg.text.includes('{nama') ||
                          msg.text.toLowerCase().includes('warga')) ? (
                          <button
                            type="button"
                            onClick={() => {
                              navigate('/whatsapp?tab=broadcast', {
                                state: { draftMessage: msg.text },
                              });
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 bg-emerald-50 hover:bg-emerald-100 text-emerald-800 border border-emerald-200 rounded-lg text-[10px] font-bold transition-colors cursor-pointer"
                            title="Buka menu WhatsApp Broadcast dengan teks ini"
                          >
                            <MessageSquare size={11} className="text-emerald-600" />
                            <span>Kirim via Broadcast WA</span>
                          </button>
                        ) : null}
                      </div>

                      {msg.modelUsed && (
                        <span className="text-[9px] font-mono text-slate-400">
                          {msg.modelUsed}
                        </span>
                      )}
                    </div>
                  )}
                </div>
              </motion.div>
            );
          })}

          {loading && (
            <motion.div
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              className="flex items-start gap-3 max-w-[85%] mr-auto"
            >
              <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-purple-600 to-indigo-600 text-white flex items-center justify-center shrink-0">
                <Sparkles size={14} className="animate-spin" />
              </div>
              <div className="rounded-2xl rounded-tl-xs p-4 bg-white border border-slate-200 text-xs text-slate-500 shadow-xs flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-indigo-600" />
                <span>Gemini sedang berpikir dan merumuskan jawaban...</span>
              </div>
            </motion.div>
          )}

          <div ref={messagesEndRef} />
        </div>

        <div className="p-4 bg-white border-t border-slate-200">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendMessage();
            }}
            className="flex items-end gap-3"
          >
            <div className="flex-1 relative">
              <textarea
                ref={textareaRef}
                rows={2}
                value={inputPrompt}
                onChange={(e) => setInputPrompt(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={`Tanyakan pada Gemini (${activeRole.name}). Tekan Enter untuk mengirim...`}
                className="w-full p-3 pr-10 bg-slate-50 border border-slate-200 rounded-xl text-xs text-slate-800 focus:outline-none focus:ring-2 focus:ring-indigo-500/20 focus:border-indigo-600 resize-none font-sans"
              />
              <span className="absolute right-3 bottom-3 text-[10px] text-slate-400 font-medium">
                Enter ↵
              </span>
            </div>

            <button
              type="submit"
              disabled={loading || !inputPrompt.trim()}
              className="px-5 py-3.5 bg-gradient-to-r from-purple-600 to-indigo-600 hover:from-purple-700 hover:to-indigo-700 disabled:opacity-50 text-white text-xs font-bold uppercase tracking-wider rounded-xl transition-all shadow-md shadow-indigo-600/20 flex items-center gap-2 cursor-pointer shrink-0"
            >
              {loading ? (
                <Loader2 size={16} className="animate-spin" />
              ) : (
                <>
                  <Send size={15} />
                  <span className="hidden sm:inline">Kirim</span>
                </>
              )}
            </button>
          </form>
        </div>
      </div>
    </div>
  );
}
