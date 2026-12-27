import { useCallback, useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Mic,
  MicOff,
  Send,
  X,
  PictureInPicture2,
  Wifi,
  WifiOff,
  Volume2,
  VolumeX,
  Minimize2,
  Info,
} from 'lucide-react';
import type { ChatMessage } from '../types';

export type MascotMood = 'idle' | 'listening' | 'thinking' | 'speaking' | 'offline';

interface SpeechRecognitionMini {
  lang: string;
  interimResults?: boolean;
  continuous?: boolean;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((e: { results?: ArrayLike<ArrayLike<{ transcript?: string }>> }) => void) | null;
  onend: (() => void) | null;
  onerror?: (() => void) | null;
}

interface DocPipApi {
  requestWindow: (opts?: { width?: number; height?: number }) => Promise<Window>;
}

interface OrvenMascotProps {
  visible: boolean;
  messages: ChatMessage[];
  offlineMode: boolean;
  pendingSyncCount: number;
  onToggleOffline: () => void;
  onSendMessage: (text: string) => Promise<string>;
  onOpenFullChat: () => void;
  onToast: (msg: string) => void;
  aiModel?: 'march' | 'march_plus';
  onChangeAiModel?: (model: 'march' | 'march_plus') => void;
}

const POS_STORAGE_KEY = 'cuidapp_mascot_pos_v1';

function pickBestSpanishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  const es = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (!es.length) return null;
  return (
    es.find((v) => /google|microsoft|natural|paulina|monica|sabina|helena|diego|jorge/i.test(v.name)) ||
    es.find((v) => /es[-_](mx|us|419|co|ec|es)/i.test(v.lang)) ||
    es[0]
  );
}

function cleanSpeech(raw: string): string {
  return raw
    .split('\n')
    .filter((l) => !l.trim().startsWith('✓') && !l.trim().startsWith('⚠'))
    .join('. ')
    .replace(/[*_`#>-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 420);
}

function MascotAvatar({ mood, size = 'md' }: { mood: MascotMood; size?: 'sm' | 'md' | 'lg' }) {
  const dim = size === 'sm' ? 'w-9 h-9' : size === 'lg' ? 'w-16 h-16' : 'w-14 h-14';
  const antennaColor =
    mood === 'offline'
      ? '#fbbf24'
      : mood === 'thinking'
        ? '#38bdf8'
        : mood === 'listening'
          ? '#69f0ae'
          : '#00e676';
  const ringBorder =
    mood === 'offline'
      ? 'border-amber-400/70 shadow-[0_0_20px_rgba(245,158,11,0.4)]'
      : mood === 'thinking'
        ? 'border-cyan-300/80 shadow-[0_0_22px_rgba(56,189,248,0.45)]'
        : mood === 'listening' || mood === 'speaking'
          ? 'border-[#00ff88] shadow-[0_0_24px_rgba(0,255,136,0.6)]'
          : 'border-[#00e676]/60 shadow-[0_0_18px_rgba(0,200,83,0.42)]';

  return (
    <div
      className={`orven-mascot-float relative ${dim} rounded-2xl bg-gradient-to-br from-[#0f2918] via-[#0a1d11] to-[#050d08] border-2 ${ringBorder} grid place-items-center select-none transition-shadow`}
    >
      {/* Antenna */}
      <div className="absolute -top-2.5 left-1/2 -translate-x-1/2 flex flex-col items-center">
        <span
          className="orven-mascot-antenna w-2.5 h-2.5 rounded-full"
          style={{
            background: antennaColor,
            boxShadow: `0 0 8px ${antennaColor}`,
          }}
        />
        <span className="w-[2px] h-1.5 bg-[#00c853]/70" />
      </div>

      {/* Side ear pods */}
      <span className="absolute -left-1.5 top-1/2 -translate-y-1/2 w-1.5 h-4 rounded-l-full bg-[#00c853]/80" />
      <span className="absolute -right-1.5 top-1/2 -translate-y-1/2 w-1.5 h-4 rounded-r-full bg-[#00c853]/80" />

      {/* Face screen */}
      <div className="w-[80%] h-[70%] rounded-xl bg-[#041008] border border-[#00e676]/30 flex flex-col items-center justify-center gap-1 relative overflow-hidden">
        {/* Subtle visor gloss */}
        <span className="absolute top-0 left-0 right-0 h-1/2 bg-gradient-to-b from-white/10 to-transparent pointer-events-none" />

        {/* Eyes */}
        <div className="flex items-center justify-center gap-2">
          <span
            className="orven-mascot-eye block w-2 h-2.5 rounded-full"
            style={{
              background: antennaColor,
              boxShadow: `0 0 6px ${antennaColor}`,
            }}
          />
          <span
            className="orven-mascot-eye block w-2 h-2.5 rounded-full"
            style={{
              background: antennaColor,
              boxShadow: `0 0 6px ${antennaColor}`,
            }}
          />
        </div>

        {/* Mouth */}
        {mood === 'speaking' || mood === 'listening' ? (
          <div className="flex items-center justify-center gap-[2px] h-2.5">
            <span className="orven-mascot-mouth-bar w-[2.5px] h-2 rounded-full bg-[#69f0ae]" />
            <span className="orven-mascot-mouth-bar w-[2.5px] h-2.5 rounded-full bg-white" />
            <span className="orven-mascot-mouth-bar w-[2.5px] h-2 rounded-full bg-[#69f0ae]" />
          </div>
        ) : mood === 'thinking' ? (
          <div className="orven-thinking-dots flex items-center gap-1">
            <span style={{ width: 3.5, height: 3.5 }} />
            <span style={{ width: 3.5, height: 3.5 }} />
            <span style={{ width: 3.5, height: 3.5 }} />
          </div>
        ) : (
          <span
            className={`w-3.5 h-1 rounded-full ${
              mood === 'offline' ? 'bg-amber-300/80' : 'bg-[#00e676]/90'
            }`}
          />
        )}
      </div>

      {/* Offline tiny badge */}
      {mood === 'offline' && (
        <span className="absolute -bottom-1.5 -right-1.5 w-4 h-4 rounded-full bg-amber-500 border border-[#050806] grid place-items-center text-[#050806]">
          <WifiOff className="w-2.5 h-2.5" />
        </span>
      )}
    </div>
  );
}

export function OrvenMascot({
  visible,
  messages,
  offlineMode,
  pendingSyncCount,
  onToggleOffline,
  onSendMessage,
  onOpenFullChat,
  onToast,
  aiModel = 'march',
  onChangeAiModel,
}: OrvenMascotProps) {
  const [open, setOpen] = useState(false);
  const [hiddenMini, setHiddenMini] = useState(false);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [pipInfoOpen, setPipInfoOpen] = useState(false);
  const [pipWindow, setPipWindow] = useState<Window | null>(null);

  const [pos, setPos] = useState<{ right: number; bottom: number }>(() => {
    try {
      const saved = localStorage.getItem(POS_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as { right?: number; bottom?: number };
        if (typeof parsed.right === 'number' && typeof parsed.bottom === 'number') {
          return {
            right: Math.max(8, Math.min(260, parsed.right)),
            bottom: Math.max(76, Math.min(480, parsed.bottom)),
          };
        }
      }
    } catch {
      // ignore
    }
    return { right: 14, bottom: 82 };
  });

  const dragRef = useRef<{
    startX: number;
    startY: number;
    origRight: number;
    origBottom: number;
    moved: boolean;
  } | null>(null);
  const recRef = useRef<SpeechRecognitionMini | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const activeSrcRef = useRef<AudioBufferSourceNode[]>([]);
  const speakTokenRef = useRef(0);

  const recentMsgs = messages.slice(-6);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [recentMsgs.length, open, sending, pipWindow]);

  const stopVoice = useCallback(() => {
    speakTokenRef.current++;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    for (const s of activeSrcRef.current) {
      try {
        s.stop();
        s.disconnect();
      } catch {
        // ignore
      }
    }
    activeSrcRef.current = [];
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }, []);

  const speakFast = useCallback(
    async (raw: string) => {
      const clean = cleanSpeech(raw);
      if (!clean) return;
      stopVoice();
      const myToken = speakTokenRef.current;

      const speakLocal = () => {
        if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
        try {
          window.speechSynthesis.cancel();
          const u = new SpeechSynthesisUtterance(clean);
          const best = pickBestSpanishVoice();
          if (best) {
            u.voice = best;
            u.lang = best.lang;
          } else {
            u.lang = 'es-US';
          }
          u.rate = 1.08;
          u.onstart = () => {
            if (myToken === speakTokenRef.current) setSpeaking(true);
          };
          u.onend = () => {
            if (myToken === speakTokenRef.current) setSpeaking(false);
          };
          u.onerror = () => {
            if (myToken === speakTokenRef.current) setSpeaking(false);
          };
          setSpeaking(true);
          window.speechSynthesis.speak(u);
        } catch {
          if (myToken === speakTokenRef.current) setSpeaking(false);
        }
      };

      // Instant local voice when offline
      if (offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        speakLocal();
        return;
      }

      // Fast cloud voice with 5.5s first-byte fallback to local voice so mascot is never silent
      const ctrl = new AbortController();
      ttsAbortRef.current = ctrl;
      const firstByteTimer = setTimeout(() => ctrl.abort(), 5500);
      try {
        if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
          const Ctx =
            window.AudioContext ||
            (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
          audioCtxRef.current = new Ctx();
        }
        const ctx = audioCtxRef.current;
        if (ctx.state === 'suspended') {
          void ctx.resume().catch(() => undefined);
        }

        const res = await fetch('/api/orven/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean, voice: 'Kore', stream: true }),
          signal: ctrl.signal,
        });
        clearTimeout(firstByteTimer);
        if (!res.ok || !res.body) {
          speakLocal();
          return;
        }
        const reader = res.body.getReader();
        let nextTime = ctx.currentTime + 0.04;
        let leftover: Uint8Array | null = null;
        let started = false;
        let pending = 0;
        let doneStream = false;

        while (true) {
          const { done, value } = await reader.read();
          if (myToken !== speakTokenRef.current) {
            await reader.cancel().catch(() => undefined);
            return;
          }
          if (done) break;
          if (!value?.length) continue;
          let buf: Uint8Array;
          if (leftover?.length) {
            buf = new Uint8Array(leftover.length + value.length);
            buf.set(leftover, 0);
            buf.set(value, leftover.length);
            leftover = null;
          } else {
            buf = value;
          }
          const even = buf.length - (buf.length % 2);
          if (buf.length % 2 === 1) leftover = buf.slice(even);
          if (even <= 0) continue;
          const samples = even / 2;
          const f32 = new Float32Array(samples);
          const dv = new DataView(buf.buffer, buf.byteOffset, even);
          for (let i = 0; i < samples; i++) f32[i] = dv.getInt16(i * 2, true) / 32768;
          const ab = ctx.createBuffer(1, samples, 24000);
          ab.getChannelData(0).set(f32);
          const src = ctx.createBufferSource();
          src.buffer = ab;
          src.connect(ctx.destination);
          if (nextTime < ctx.currentTime + 0.02) nextTime = ctx.currentTime + 0.02;
          pending++;
          src.onended = () => {
            activeSrcRef.current = activeSrcRef.current.filter((x) => x !== src);
            pending = Math.max(0, pending - 1);
            if (doneStream && pending === 0 && myToken === speakTokenRef.current) {
              setSpeaking(false);
            }
          };
          src.start(nextTime);
          nextTime += ab.duration;
          activeSrcRef.current.push(src);
          if (!started) {
            started = true;
            setSpeaking(true);
          }
        }
        doneStream = true;
        if (!started && myToken === speakTokenRef.current) {
          speakLocal();
        } else if (pending === 0 && myToken === speakTokenRef.current) {
          setSpeaking(false);
        }
      } catch {
        clearTimeout(firstByteTimer);
        if (myToken === speakTokenRef.current) {
          speakLocal();
        }
      }
    },
    [offlineMode, stopVoice]
  );

  const handleSend = useCallback(
    async (forced?: string, forceVoice = false) => {
      const text = (forced ?? input).trim();
      if (!text || sending) return;
      if (!forced) setInput('');
      stopVoice();
      setSending(true);
      try {
        const reply = await onSendMessage(text);
        if (reply && (autoSpeak || forceVoice)) {
          void speakFast(reply);
        }
      } catch (err) {
        onToast(err instanceof Error ? err.message : 'No pude responder ahora.');
      } finally {
        setSending(false);
      }
    },
    [input, sending, autoSpeak, onSendMessage, stopVoice, speakFast, onToast]
  );

  const toggleMic = useCallback(() => {
    if (listening) {
      recRef.current?.abort?.();
      recRef.current = null;
      setListening(false);
      return;
    }
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionMini;
      webkitSpeechRecognition?: new () => SpeechRecognitionMini;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onToast('Usa el micrófono del teclado para hablarle a la mascota.');
      return;
    }
    stopVoice();
    const rec = new SR();
    rec.lang = 'es-ES';
    rec.interimResults = false;
    rec.continuous = false;
    recRef.current = rec;
    setListening(true);
    rec.onresult = (e) => {
      const transcript = (e.results?.[0]?.[0]?.transcript || '').trim();
      recRef.current = null;
      setListening(false);
      if (transcript) void handleSend(transcript, true);
    };
    rec.onerror = () => {
      recRef.current = null;
      setListening(false);
    };
    rec.onend = () => {
      recRef.current = null;
      setListening(false);
    };
    try {
      rec.start();
    } catch {
      recRef.current = null;
      setListening(false);
    }
  }, [listening, stopVoice, handleSend, onToast]);

  // Pop-out floating window outside the app (Document Picture-in-Picture API)
  const handlePopOutOutside = useCallback(async () => {
    if (pipWindow && !pipWindow.closed) {
      pipWindow.close();
      setPipWindow(null);
      return;
    }

    const docPip = (window as unknown as { documentPictureInPicture?: DocPipApi })
      .documentPictureInPicture;
    if (!docPip?.requestWindow) {
      setPipInfoOpen(true);
      return;
    }

    try {
      const win = await docPip.requestWindow({ width: 320, height: 420 });
      // Mirror app stylesheets into PiP window so Tailwind & mascot animations work identically
      for (const sheet of Array.from(document.styleSheets)) {
        try {
          if (sheet.href) {
            const link = win.document.createElement('link');
            link.rel = 'stylesheet';
            link.href = sheet.href;
            win.document.head.appendChild(link);
          } else {
            const style = win.document.createElement('style');
            style.textContent = Array.from(sheet.cssRules)
              .map((r) => r.cssText)
              .join('\n');
            win.document.head.appendChild(style);
          }
        } catch {
          // skip cross-origin stylesheet restrictions
        }
      }
      win.document.title = 'Mascota Orven IA';
      win.document.body.style.margin = '0';
      win.document.body.style.background = '#050806';
      win.document.body.style.color = '#f8fafc';
      win.document.body.style.overflow = 'hidden';

      win.addEventListener('pagehide', () => {
        setPipWindow(null);
      });
      setPipWindow(win);
      setOpen(false);
      onToast('Mascota Orven abierta en ventana flotante.');
    } catch {
      setPipInfoOpen(true);
    }
  }, [pipWindow, onToast]);

  useEffect(() => {
    return () => {
      stopVoice();
      recRef.current?.abort?.();
      if (pipWindow && !pipWindow.closed) {
        pipWindow.close();
      }
    };
  }, [pipWindow, stopVoice]);

  const onPointerDown = (e: React.PointerEvent) => {
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origRight: pos.right,
      origBottom: pos.bottom,
      moved: false,
    };
    (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: React.PointerEvent) => {
    const d = dragRef.current;
    if (!d) return;
    const dx = e.clientX - d.startX;
    const dy = e.clientY - d.startY;
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      d.moved = true;
    }
    if (d.moved) {
      const nextRight = Math.max(8, Math.min(window.innerWidth - 72, d.origRight - dx));
      const nextBottom = Math.max(70, Math.min(window.innerHeight - 90, d.origBottom - dy));
      setPos({ right: nextRight, bottom: nextBottom });
    }
  };

  const onPointerUp = () => {
    const d = dragRef.current;
    dragRef.current = null;
    if (!d) return;
    if (d.moved) {
      try {
        localStorage.setItem(POS_STORAGE_KEY, JSON.stringify(pos));
      } catch {
        // ignore
      }
    } else {
      setOpen((v) => !v);
    }
  };

  if (!visible) return null;

  const mood: MascotMood = sending
    ? 'thinking'
    : speaking
      ? 'speaking'
      : listening
        ? 'listening'
        : offlineMode
          ? 'offline'
          : 'idle';

  const renderPanelContent = (isPip: boolean) => (
    <div
      className={`${
        isPip
          ? 'h-screen w-screen p-3 flex flex-col bg-[radial-gradient(circle_at_top,#0f2416_0%,#050806_70%)]'
          : 'w-[304px] sm:w-[330px] max-h-[430px] rounded-[22px] border border-[#00c853]/40 bg-[#07100b]/96 backdrop-blur-xl shadow-[0_18px_50px_rgba(0,0,0,0.75)] p-3 flex flex-col'
      }`}
    >
      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-2 mb-2 border-b border-[#1f3328]">
        <div className="flex items-center gap-2 min-w-0">
          <MascotAvatar mood={mood} size="sm" />
          <div className="min-w-0">
            <div className="text-xs font-black text-white truncate">Mascota Orven</div>
            <div className="text-[10px] font-bold text-[#00e676] truncate">
              {sending
                ? 'Pensando...'
                : speaking
                  ? 'Hablando...'
                  : listening
                    ? 'Te escucho...'
                    : offlineMode
                      ? `Sin internet${pendingSyncCount > 0 ? ` · ${pendingSyncCount} pend.` : ''}`
                      : 'Lista para ayudarte'}
            </div>
          </div>
        </div>
        <div className="flex items-center gap-1 shrink-0">
          <button
            type="button"
            onClick={onToggleOffline}
            title={offlineMode ? 'Volver a modo en línea' : 'Activar modo sin internet'}
            className={`w-7 h-7 rounded-lg border grid place-items-center cursor-pointer ${
              offlineMode
                ? 'border-amber-400/60 bg-amber-500/20 text-amber-200'
                : 'border-[#1f3328] bg-white/5 text-[#00e676] hover:bg-white/10'
            }`}
          >
            {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
          </button>
          <button
            type="button"
            onClick={() => {
              if (speaking) stopVoice();
              setAutoSpeak((v) => !v);
            }}
            title={autoSpeak ? 'Silenciar voz de la mascota' : 'Activar voz de la mascota'}
            className={`w-7 h-7 rounded-lg border grid place-items-center cursor-pointer ${
              autoSpeak
                ? 'border-[#00c853]/50 bg-[#00c853]/15 text-[#00e676]'
                : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
            }`}
          >
            {autoSpeak ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
          </button>
          {!isPip && (
            <button
              type="button"
              onClick={() => void handlePopOutOutside()}
              title="Sacar mascota fuera de la app (ventana flotante siempre encima)"
              className="w-7 h-7 rounded-lg border border-[#00c853]/45 bg-[#00c853]/15 hover:bg-[#00c853]/25 text-[#00e676] grid place-items-center cursor-pointer"
            >
              <PictureInPicture2 className="w-3.5 h-3.5" />
            </button>
          )}
          <button
            type="button"
            onClick={() => {
              if (isPip && pipWindow) {
                pipWindow.close();
                setPipWindow(null);
              } else {
                setOpen(false);
              }
            }}
            className="w-7 h-7 rounded-lg border border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white grid place-items-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>

      {/* Quick chips */}
      <div className="flex flex-wrap gap-1 mb-2">
        {[
          { label: 'Mi saldo', text: '¿Cómo está mi presupuesto?' },
          { label: 'Me falta', text: '¿Qué me falta comprar?' },
          { label: 'Carrito', text: '¿Qué hay en el carrito?' },
        ].map((chip) => (
          <button
            key={chip.label}
            type="button"
            onClick={() => void handleSend(chip.text)}
            className="px-2 py-1 rounded-lg border border-[#1f3328] bg-white/5 hover:bg-[#00c853]/15 text-[10px] font-bold text-slate-200 cursor-pointer"
          >
            {chip.label}
          </button>
        ))}
        {onChangeAiModel && (
          <button
            type="button"
            onClick={() => onChangeAiModel(aiModel === 'march_plus' ? 'march' : 'march_plus')}
            className={`px-2 py-1 rounded-lg border text-[10px] font-extrabold cursor-pointer transition ${
              aiModel === 'march_plus'
                ? 'border-cyan-400/70 bg-cyan-500/20 text-cyan-200'
                : 'border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white'
            }`}
            title="Cambiar entre March-0.01 y March-0.01 Plus"
          >
            {aiModel === 'march_plus' ? 'Plus ✦' : '0.01'}
          </button>
        )}
        {!isPip && (
          <button
            type="button"
            onClick={() => {
              setOpen(false);
              onOpenFullChat();
            }}
            className="px-2 py-1 rounded-lg border border-[#00c853]/35 bg-[#00c853]/10 text-[10px] font-bold text-[#00e676] cursor-pointer ml-auto"
          >
            Abrir chat
          </button>
        )}
      </div>

      {/* Messages */}
      <div
        ref={scrollRef}
        className={`flex-1 overflow-y-auto space-y-1.5 pr-1 mb-2 ${
          isPip ? 'min-h-0' : 'max-h-[210px] min-h-[120px]'
        }`}
      >
        {recentMsgs.length === 0 ? (
          <div className="text-[11px] text-[#9eb0a6] text-center py-6 px-2">
            ¡Hola! Pregúntame tu saldo, lista o dime «compré 2 panes por 1».
          </div>
        ) : (
          recentMsgs.map((m) => (
            <div
              key={m.id}
              className={`orven-msg-in px-2.5 py-1.5 rounded-xl text-[11px] leading-snug whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-[#00c853] text-white ml-auto max-w-[85%]'
                  : 'bg-[#101a14] border border-[#1f3328] text-slate-100 mr-auto max-w-[94%]'
              }`}
            >
              {m.text}
            </div>
          ))
        )}
        {sending && (
          <div className="orven-msg-in bg-[#101a14] border border-[#00c853]/30 rounded-xl px-2.5 py-1.5 text-[11px] text-[#00e676] inline-flex items-center gap-2">
            <span className="orven-thinking-dots inline-flex items-center gap-0.5">
              <span />
              <span />
              <span />
            </span>
            Pensando...
          </div>
        )}
      </div>

      {/* Input row */}
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={toggleMic}
          className={`w-9 h-9 rounded-xl border grid place-items-center shrink-0 cursor-pointer ${
            listening
              ? 'border-[#00ff88] bg-[#00c853] text-white'
              : 'border-[#1f3328] bg-white/5 text-[#00e676] hover:bg-white/10'
          }`}
          title="Hablar"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          maxLength={600}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSend();
          }}
          placeholder="Pregúntale a Orven..."
          className="flex-1 min-w-0 h-9 rounded-xl border border-[#00c853]/60 bg-white px-2.5 text-xs font-semibold text-black placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={() => void handleSend()}
          disabled={sending}
          className="w-9 h-9 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white grid place-items-center shrink-0 cursor-pointer disabled:opacity-60"
        >
          <Send className="w-3.5 h-3.5" />
        </button>
      </div>
    </div>
  );

  return (
    <>
      {/* In-app floating draggable mascot */}
      <div
        className="fixed z-40 no-print flex flex-col items-end gap-2"
        style={{ right: `${pos.right}px`, bottom: `${pos.bottom}px` }}
      >
        {open && !pipWindow && renderPanelContent(false)}

        {hiddenMini ? (
          <button
            type="button"
            onClick={() => setHiddenMini(false)}
            className="px-2.5 py-1.5 rounded-full border border-[#00c853]/50 bg-[#07140c]/95 text-[#00e676] text-[10px] font-extrabold shadow-lg cursor-pointer"
          >
            Mostrar Orven
          </button>
        ) : (
          <div className="flex items-end gap-1.5">
            {!open && (
              <button
                type="button"
                onClick={() => setHiddenMini(true)}
                title="Ocultar mascota"
                className="w-5 h-5 rounded-full border border-[#1f3328] bg-[#07100b]/90 text-[#9eb0a6] hover:text-white grid place-items-center cursor-pointer"
              >
                <Minimize2 className="w-2.5 h-2.5" />
              </button>
            )}
            <div
              onPointerDown={onPointerDown}
              onPointerMove={onPointerMove}
              onPointerUp={onPointerUp}
              onPointerCancel={onPointerUp}
              className="touch-none cursor-grab active:cursor-grabbing"
              title="Arrastra para mover · Toca para preguntar a Mascota Orven"
            >
              <MascotAvatar mood={mood} />
            </div>
          </div>
        )}
      </div>

      {/* Outside-app always-on-top Picture-in-Picture window */}
      {pipWindow && !pipWindow.closed && createPortal(renderPanelContent(true), pipWindow.document.body)}

      {/* Honest helper modal if browser lacks Document PiP */}
      {pipInfoOpen && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/80 p-4 no-print"
          onClick={(e) => {
            if (e.target === e.currentTarget) setPipInfoOpen(false);
          }}
        >
          <div className="w-full max-w-sm rounded-[22px] border border-[#00c853]/40 bg-[#0c1510] p-5 space-y-3 shadow-2xl">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-[#00e676] font-black text-sm">
                <Info className="w-4 h-4" />
                Mascota flotante fuera de la app
              </div>
              <button
                type="button"
                onClick={() => setPipInfoOpen(false)}
                className="p-1 rounded-lg border border-[#1f3328] text-[#9eb0a6] hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-200 leading-relaxed">
              En computadoras con <strong>Chrome o Edge</strong>, el botón{' '}
              <strong>Sacar fuera</strong> abre a Orven como una ventana flotante siempre encima de
              otras aplicaciones.
            </p>
            <p className="text-xs text-[#9eb0a6] leading-relaxed">
              En celulares (Android/iOS), los navegadores web no permiten dibujar burbujas sobre
              otras apps del sistema por seguridad. Aquí puedes usar la{' '}
              <strong>Mascota Orven arrastrable</strong> en cualquier sección, e instalar la app en
              tu pantalla de inicio para abrirla en un toque (incluso sin internet).
            </p>
            <button
              type="button"
              onClick={() => setPipInfoOpen(false)}
              className="w-full min-h-[40px] rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-extrabold cursor-pointer"
            >
              Entendido
            </button>
          </div>
        </div>
      )}
    </>
  );
}
