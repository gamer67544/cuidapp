import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Mic,
  MicOff,
  Volume2,
  VolumeX,
  Send,
  Sparkles,
  Loader2,
  Play,
  Square,
  Hand,
  Radio,
  Ear,
  Lock,
  Upload,
  FileImage,
  CheckCircle2,
  Clock,
  Wifi,
  WifiOff,
} from 'lucide-react';
import type { ChatMessage } from '../../types';
import { compressReceiptImage } from '../../utils/format';
import { OrvenOrb, type OrvenOrbState, type OrvenOrbStyle } from '../OrvenOrb';

interface SpeechRecognitionInstance {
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

const VOICE_OPTIONS = [
  { id: 'Kore', label: 'Kore · Ultra realista' },
  { id: 'Zephyr', label: 'Zephyr · Suave' },
  { id: 'Puck', label: 'Puck · Alegre' },
  { id: 'Charon', label: 'Charon · Profunda' },
  { id: 'Fenrir', label: 'Fenrir · Firme' },
  { id: 'device', label: 'Básica del dispositivo' },
] as const;

const VOICE_KEY = 'cuidapp_orven_voice_v3';
const AUTOVOICE_KEY = 'cuidapp_orven_autovoice_v1';
const HANDSFREE_KEY = 'cuidapp_orven_handsfree_v1';
const ANIM_STYLE_KEY = 'cuidapp_orven_anim_style_v1';

const ANIM_OPTIONS: Array<{ id: OrvenOrbStyle; label: string }> = [
  { id: 'galaxia', label: 'Galaxia' },
  { id: 'onda', label: 'Onda' },
  { id: 'orbe', label: 'Orbe' },
];

function cleanForSpeech(raw: string): string {
  return raw
    .split('\n')
    .filter((line) => !line.trim().startsWith('✓') && !line.trim().startsWith('⚠'))
    .join('. ')
    .replace(/[*_`#>-]+/g, ' ')
    .replace(/[✓⚠•]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function pickBestSpanishVoice(): SpeechSynthesisVoice | null {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const esVoices = voices.filter((v) => v.lang.toLowerCase().startsWith('es'));
  if (!esVoices.length) return null;
  const preferred =
    esVoices.find((v) => /google|microsoft|natural|paulina|monica|sabina|helena|diego|jorge/i.test(v.name)) ||
    esVoices.find((v) => /es[-_](mx|us|419|co|ec|es)/i.test(v.lang)) ||
    esVoices[0];
  return preferred;
}

interface OrvenIASectionProps {
  messages: ChatMessage[];
  onSendMessage: (text: string, signal?: AbortSignal) => Promise<string>;
  onToast: (msg: string) => void;
  wakeWordEnabled: boolean;
  wakeWordActive: boolean;
  wakeLockActive: boolean;
  onToggleWakeWord: () => void;
  wakeTrigger: { id: number; command: string } | null;
  onWakeTriggerHandled: () => void;
  onVoiceBusyChange: (busy: boolean) => void;
  aiLocked?: boolean;
  aiLockReason?: string;
  aiUpgradeNeeded?: boolean;
  aiPendingReview?: boolean;
  aiPriceLabel?: string;
  paymentNote?: string;
  onSubmitAiReceipt?: (input: {
    fileName: string;
    mimeType: string;
    receiptData: string;
    note: string;
  }) => Promise<void>;
  customWelcome?: string;
  offlineMode?: boolean;
  onToggleOffline?: () => void;
  pendingSyncCount?: number;
  aiModel?: 'march' | 'march_plus';
  onChangeAiModel?: (model: 'march' | 'march_plus') => void;
}

export function OrvenIASection({
  messages,
  onSendMessage,
  onToast,
  wakeWordEnabled,
  wakeWordActive,
  wakeLockActive,
  onToggleWakeWord,
  wakeTrigger,
  onWakeTriggerHandled,
  onVoiceBusyChange,
  aiLocked = false,
  aiLockReason,
  aiUpgradeNeeded = false,
  aiPendingReview = false,
  aiPriceLabel,
  paymentNote,
  onSubmitAiReceipt,
  customWelcome,
  offlineMode = false,
  onToggleOffline,
  pendingSyncCount = 0,
  aiModel = 'march',
  onChangeAiModel,
}: OrvenIASectionProps) {
  const [input, setInput] = useState('');
  const [listening, setListening] = useState(false);
  const [sending, setSending] = useState(false);
  const [voice, setVoice] = useState<string>(() => {
    try {
      const saved = localStorage.getItem(VOICE_KEY);
      if (saved && VOICE_OPTIONS.some((v) => v.id === saved)) return saved;
    } catch {
      // ignore
    }
    return 'Kore';
  });
  const [autoVoice, setAutoVoice] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(AUTOVOICE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [handsFree, setHandsFree] = useState<boolean>(() => {
    try {
      const saved = localStorage.getItem(HANDSFREE_KEY);
      return saved === null ? true : saved === 'true';
    } catch {
      return true;
    }
  });
  const [speakingId, setSpeakingId] = useState<string | null>(null);
  const [loadingVoiceId, setLoadingVoiceId] = useState<string | null>(null);
  const [errorNotice, setErrorNotice] = useState<string | null>(null);
  const [orbStyle, setOrbStyle] = useState<OrvenOrbStyle>(() => {
    try {
      const saved = localStorage.getItem(ANIM_STYLE_KEY);
      if (saved === 'orbe' || saved === 'galaxia' || saved === 'onda') return saved;
    } catch {
      // ignore
    }
    return 'galaxia';
  });
  const aiFileRef = useRef<HTMLInputElement>(null);
  const [aiNote, setAiNote] = useState('');
  const [aiFileName, setAiFileName] = useState('');
  const [aiMimeType, setAiMimeType] = useState('');
  const [aiReceiptData, setAiReceiptData] = useState('');
  const [aiSubmitting, setAiSubmitting] = useState(false);
  const [aiSubmitError, setAiSubmitError] = useState<string | null>(null);
  const [aiSentOk, setAiSentOk] = useState(false);

  const boxRef = useRef<HTMLDivElement>(null);
  const recRef = useRef<SpeechRecognitionInstance | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  const activeSourcesRef = useRef<AudioBufferSourceNode[]>([]);
  const ttsAbortRef = useRef<AbortController | null>(null);
  const chatAbortRef = useRef<AbortController | null>(null);
  const playIdRef = useRef(0);
  const requestIdRef = useRef(0);
  const handsFreeRef = useRef(handsFree);
  const lastWasVoiceRef = useRef(false);
  const unmountedRef = useRef(false);
  const resumeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);

  useEffect(() => {
    if (boxRef.current) {
      boxRef.current.scrollTop = boxRef.current.scrollHeight;
    }
  }, [messages, sending]);

  const clearResumeTimer = useCallback(() => {
    if (resumeTimerRef.current) {
      clearTimeout(resumeTimerRef.current);
      resumeTimerRef.current = null;
    }
  }, []);

  const stopAudio = useCallback(() => {
    clearResumeTimer();
    playIdRef.current++;
    if (ttsAbortRef.current) {
      ttsAbortRef.current.abort();
      ttsAbortRef.current = null;
    }
    for (const src of activeSourcesRef.current) {
      try {
        src.onended = null;
        src.stop();
        src.disconnect();
      } catch {
        // already stopped
      }
    }
    activeSourcesRef.current = [];
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeakingId(null);
    setLoadingVoiceId(null);
  }, [clearResumeTimer]);

  const stopMic = useCallback(() => {
    clearResumeTimer();
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onerror = null;
      rec.onend = null;
      try {
        if (rec.abort) rec.abort();
        else rec.stop();
      } catch {
        // ignore
      }
    }
    setListening(false);
  }, [clearResumeTimer]);

  useEffect(() => {
    unmountedRef.current = false;
    // Preload browser speech voices immediately so first reply speaks in <0.15s
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.getVoices();
      const onVoices = () => window.speechSynthesis.getVoices();
      window.speechSynthesis.addEventListener?.('voiceschanged', onVoices);
      return () => {
        window.speechSynthesis.removeEventListener?.('voiceschanged', onVoices);
        unmountedRef.current = true;
        clearResumeTimer();
        stopAudio();
        stopMic();
        if (audioCtxRef.current) {
          void audioCtxRef.current.close().catch(() => undefined);
        }
      };
    }
    return () => {
      unmountedRef.current = true;
      clearResumeTimer();
      stopAudio();
      stopMic();
      if (audioCtxRef.current) {
        void audioCtxRef.current.close().catch(() => undefined);
      }
    };
  }, [clearResumeTimer, stopAudio, stopMic]);

  const getAudioContext = useCallback((forceFresh = false): AudioContext => {
    if (forceFresh && audioCtxRef.current && audioCtxRef.current.state !== 'closed') {
      try {
        void audioCtxRef.current.close().catch(() => undefined);
      } catch {
        // ignore
      }
      audioCtxRef.current = null;
    }
    if (!audioCtxRef.current || audioCtxRef.current.state === 'closed') {
      const Ctx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      // Use device native sample rate to avoid Android audio-route lockups after mic use
      audioCtxRef.current = new Ctx();
    }
    if (audioCtxRef.current.state === 'suspended') {
      void audioCtxRef.current.resume().catch(() => undefined);
    }
    return audioCtxRef.current;
  }, []);

  const ensureRunningAudioContext = useCallback(async (): Promise<AudioContext> => {
    let ctx = getAudioContext();
    if (ctx.state === 'suspended') {
      await Promise.race([
        ctx.resume().catch(() => undefined),
        new Promise((r) => setTimeout(r, 600)),
      ]);
    }
    if (ctx.state !== 'running') {
      ctx = getAudioContext(true);
      await Promise.race([
        ctx.resume().catch(() => undefined),
        new Promise((r) => setTimeout(r, 600)),
      ]);
    }
    return ctx;
  }, [getAudioContext]);

  const startMicRef = useRef<() => void>(() => undefined);

  const playInstantVoice = useCallback(
    (rawText: string, targetId: string, autoResumeMicAfter: boolean, myPlayId: number) => {
      const clean = cleanForSpeech(rawText);
      if (!clean) {
        setSpeakingId(null);
        setLoadingVoiceId(null);
        return;
      }
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        setSpeakingId(null);
        setLoadingVoiceId(null);
        onToast('Tu navegador no admite voz instantánea.');
        return;
      }

      const scheduleAutoMic = () => {
        if (
          autoResumeMicAfter &&
          handsFreeRef.current &&
          !unmountedRef.current &&
          !document.hidden
        ) {
          clearResumeTimer();
          resumeTimerRef.current = setTimeout(() => {
            resumeTimerRef.current = null;
            if (
              myPlayId === playIdRef.current &&
              handsFreeRef.current &&
              !unmountedRef.current &&
              !document.hidden
            ) {
              startMicRef.current();
            }
          }, 320);
        }
      };

      try {
        window.speechSynthesis.cancel();
        window.speechSynthesis.resume();
        const utter = new SpeechSynthesisUtterance(clean.slice(0, 600));
        utter.lang = 'es-US';
        utter.rate = 1.08;
        utter.pitch = 1.0;
        const bestVoice = pickBestSpanishVoice();
        if (bestVoice) {
          utter.voice = bestVoice;
          utter.lang = bestVoice.lang;
        }

        utter.onstart = () => {
          if (myPlayId !== playIdRef.current) return;
          setLoadingVoiceId(null);
          setSpeakingId(targetId);
        };
        utter.onend = () => {
          if (myPlayId !== playIdRef.current) return;
          setSpeakingId(null);
          setLoadingVoiceId(null);
          scheduleAutoMic();
        };
        utter.onerror = () => {
          if (myPlayId !== playIdRef.current) return;
          setSpeakingId(null);
          setLoadingVoiceId(null);
        };

        setLoadingVoiceId(null);
        setSpeakingId(targetId);
        window.speechSynthesis.speak(utter);
      } catch {
        if (myPlayId === playIdRef.current) {
          setSpeakingId(null);
          setLoadingVoiceId(null);
        }
      }
    },
    [clearResumeTimer, onToast]
  );

  // Ultra-realistic streaming PCM voice by default (~0.5s first audio!); device voice only if user explicitly selects it
  const playGeminiVoice = useCallback(
    async (text: string, targetId = 'latest', autoResumeMicAfter = false) => {
      const clean = cleanForSpeech(text);
      if (!clean) return;
      stopAudio();
      setErrorNotice(null);

      const myPlayId = playIdRef.current;

      if (voice === 'device' || offlineMode || (typeof navigator !== 'undefined' && !navigator.onLine)) {
        playInstantVoice(clean, targetId, autoResumeMicAfter, myPlayId);
        return;
      }

      setLoadingVoiceId(targetId);
      const controller = new AbortController();
      ttsAbortRef.current = controller;
      let timedOut = false;
      let idleTimer: ReturnType<typeof setTimeout> | null = null;
      let safetyEndTimer: ReturnType<typeof setTimeout> | null = null;

      const resetIdleTimer = (ms = 6500) => {
        if (idleTimer) clearTimeout(idleTimer);
        idleTimer = setTimeout(() => {
          if (ttsAbortRef.current === controller) {
            timedOut = true;
            controller.abort();
          }
        }, ms);
      };
      const clearAllTtsTimers = () => {
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
        if (safetyEndTimer) {
          clearTimeout(safetyEndTimer);
          safetyEndTimer = null;
        }
      };

      resetIdleTimer(6500);

      const scheduleAutoMic = () => {
        if (
          autoResumeMicAfter &&
          handsFreeRef.current &&
          !unmountedRef.current &&
          !document.hidden
        ) {
          clearResumeTimer();
          resumeTimerRef.current = setTimeout(() => {
            resumeTimerRef.current = null;
            if (
              myPlayId === playIdRef.current &&
              handsFreeRef.current &&
              !unmountedRef.current &&
              !document.hidden
            ) {
              startMicRef.current();
            }
          }, 420);
        }
      };

      const fetchAndStream = async (): Promise<boolean> => {
        // Warm up AudioContext BEFORE awaiting fetch so audio starts on the very first byte
        const ctxPromise = ensureRunningAudioContext();
        const res = await fetch('/api/orven/tts', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ text: clean.slice(0, 560), voice, stream: true }),
          signal: controller.signal,
        });

        resetIdleTimer(10000);

        if (!res.ok) {
          const data = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(data.error || 'No se pudo generar la voz realista.');
        }

        const contentType = (res.headers.get('Content-Type') || '').toLowerCase();
        const ctx = await ctxPromise;

        const finishPlayback = () => {
          clearAllTtsTimers();
          if (myPlayId !== playIdRef.current) return;
          setSpeakingId(null);
          setLoadingVoiceId(null);
          ttsAbortRef.current = null;
          scheduleAutoMic();
        };

        // Handle non-stream audio fallback (WAV/MP3/OGG) from server seamlessly
        if (contentType.startsWith('audio/')) {
          const arrayBuf = await res.arrayBuffer();
          clearAllTtsTimers();
          if (myPlayId !== playIdRef.current || arrayBuf.byteLength === 0) return false;
          const decoded = await ctx.decodeAudioData(arrayBuf.slice(0));
          const source = ctx.createBufferSource();
          source.buffer = decoded;
          source.connect(ctx.destination);
          activeSourcesRef.current.push(source);
          source.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
            finishPlayback();
          };
          safetyEndTimer = setTimeout(finishPlayback, Math.max(2500, decoded.duration * 1000 + 2000));
          setLoadingVoiceId(null);
          setSpeakingId(targetId);
          source.start(0);
          return true;
        }

        if (!res.body) return false;

        const sampleRate = Number(res.headers.get('X-Audio-Format')?.split('-')[2]) || 24000;
        const reader = res.body.getReader();

        let nextStartTime = ctx.currentTime + 0.06;
        let leftover: Uint8Array | null = null;
        let startedSpeaking = false;
        let pendingSources = 0;
        let streamDone = false;
        let totalDurationSec = 0;

        while (true) {
          const { done, value } = await reader.read();
          resetIdleTimer(18000);
          if (myPlayId !== playIdRef.current) {
            await reader.cancel().catch(() => undefined);
            clearAllTtsTimers();
            return false;
          }
          if (done) break;
          if (!value || value.length === 0) continue;

          let combined: Uint8Array;
          if (leftover && leftover.length > 0) {
            combined = new Uint8Array(leftover.length + value.length);
            combined.set(leftover, 0);
            combined.set(value, leftover.length);
            leftover = null;
          } else {
            combined = value;
          }

          const evenLen = combined.length - (combined.length % 2);
          if (combined.length % 2 === 1) {
            leftover = combined.slice(evenLen);
          }
          if (evenLen <= 0) continue;

          const sampleCount = evenLen / 2;
          const floatData = new Float32Array(sampleCount);
          const view = new DataView(combined.buffer, combined.byteOffset, evenLen);
          for (let i = 0; i < sampleCount; i++) {
            floatData[i] = view.getInt16(i * 2, true) / 32768;
          }

          const audioBuffer = ctx.createBuffer(1, sampleCount, sampleRate);
          audioBuffer.getChannelData(0).set(floatData);

          const source = ctx.createBufferSource();
          source.buffer = audioBuffer;
          source.connect(ctx.destination);

          if (nextStartTime < ctx.currentTime + 0.03) {
            nextStartTime = ctx.currentTime + 0.03;
          }
          pendingSources++;
          totalDurationSec += audioBuffer.duration;
          source.onended = () => {
            activeSourcesRef.current = activeSourcesRef.current.filter((s) => s !== source);
            pendingSources = Math.max(0, pendingSources - 1);
            if (streamDone && pendingSources === 0) {
              finishPlayback();
            }
          };

          source.start(nextStartTime);
          nextStartTime += audioBuffer.duration;
          activeSourcesRef.current.push(source);

          if (!startedSpeaking) {
            startedSpeaking = true;
            setLoadingVoiceId(null);
            setSpeakingId(targetId);
          }
        }

        if (myPlayId !== playIdRef.current) {
          clearAllTtsTimers();
          return false;
        }

        streamDone = true;
        if (!startedSpeaking) {
          clearAllTtsTimers();
          return false;
        }
        const remainingMs = Math.max(800, (nextStartTime - ctx.currentTime) * 1000 + 1800);
        if (idleTimer) {
          clearTimeout(idleTimer);
          idleTimer = null;
        }
        if (pendingSources === 0) {
          finishPlayback();
        } else {
          // Safety guarantee: never leave speakingId stuck if a mobile browser drops onended
          safetyEndTimer = setTimeout(
            finishPlayback,
            Math.max(remainingMs, Math.min(60000, totalDurationSec * 1000 + 2500))
          );
        }
        return true;
      };

      try {
        const played = await fetchAndStream();
        if (!played && myPlayId === playIdRef.current) {
          clearAllTtsTimers();
          // Seamless instant local voice fallback so Orven NEVER stays silent
          playInstantVoice(clean, targetId, autoResumeMicAfter, myPlayId);
        }
      } catch (err) {
        clearAllTtsTimers();
        if (myPlayId !== playIdRef.current && !timedOut) return;
        if ((err as { name?: string })?.name === 'AbortError' && !timedOut) {
          return;
        }
        // Instant fallback to device Spanish voice instead of stalling on retries
        if (myPlayId === playIdRef.current) {
          playInstantVoice(clean, targetId, autoResumeMicAfter, myPlayId);
        }
      }
    },
    [voice, offlineMode, stopAudio, clearResumeTimer, ensureRunningAudioContext, playInstantVoice]
  );

  const handleSend = useCallback(
    async (forced?: string, forceSpeak = false, fromVoice = false) => {
      const txt = (forced ?? input).trim();
      if (!txt) return;

      // Always allow interrupting an in-flight response/voice!
      stopAudio();
      if (chatAbortRef.current) {
        chatAbortRef.current.abort();
        chatAbortRef.current = null;
      }

      const myReqId = ++requestIdRef.current;
      const chatController = new AbortController();
      chatAbortRef.current = chatController;

      if (!forced) setInput('');
      setErrorNotice(null);
      lastWasVoiceRef.current = fromVoice;
      setSending(true);

      try {
        // Warm up AudioContext inside user gesture for instant mobile playback
        if (autoVoice || forceSpeak || fromVoice) {
          if (voice === 'device' && typeof window !== 'undefined' && 'speechSynthesis' in window) {
            try {
              window.speechSynthesis.resume();
              const silent = new SpeechSynthesisUtterance('');
              silent.volume = 0;
              window.speechSynthesis.speak(silent);
            } catch {
              // ignore
            }
          } else {
            getAudioContext();
          }
        }
        const reply = await onSendMessage(txt, chatController.signal);
        if (myReqId !== requestIdRef.current || chatController.signal.aborted) return;
        if (reply && (autoVoice || forceSpeak || fromVoice)) {
          void playGeminiVoice(reply, 'latest', fromVoice);
        }
      } catch (err) {
        if (
          (err as { name?: string })?.name === 'AbortError' ||
          myReqId !== requestIdRef.current
        ) {
          return;
        }
        const msg = err instanceof Error ? err.message : 'No se pudo obtener respuesta de March-0.01.';
        setErrorNotice(msg);
        onToast(msg);
      } finally {
        if (myReqId === requestIdRef.current) {
          chatAbortRef.current = null;
          setSending(false);
        }
      }
    },
    [input, voice, autoVoice, onSendMessage, onToast, stopAudio, getAudioContext, playGeminiVoice]
  );

  const startMic = useCallback(() => {
    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onToast('Usa el micrófono del teclado para dictar.');
      return;
    }

    // Barge-in: immediately silence Orven IA and cancel in-flight reply when user starts speaking
    requestIdRef.current++;
    if (chatAbortRef.current) {
      chatAbortRef.current.abort();
      chatAbortRef.current = null;
    }
    setSending(false);
    stopAudio();
    const hadActiveMic = Boolean(recRef.current);
    stopMic();
    getAudioContext();

    const bootRec = () => {
      if (unmountedRef.current) return;
      const rec = new SR();
      let handled = false;
      rec.lang = 'es-ES';
      rec.interimResults = false;
      rec.continuous = false;
      recRef.current = rec;
      setListening(true);

      const detachAndStop = () => {
        if (recRef.current === rec) {
          recRef.current = null;
        }
        rec.onresult = null;
        rec.onerror = null;
        rec.onend = null;
        setListening(false);
        try {
          rec.stop();
        } catch {
          // already stopped
        }
      };

      rec.onresult = (e) => {
        if (handled || recRef.current !== rec) return;
        handled = true;
        const transcript = (e.results?.[0]?.[0]?.transcript || '').trim();
        detachAndStop();
        if (transcript) {
          setInput('');
          void handleSend(transcript, true, true);
        }
      };
      rec.onerror = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        setListening(false);
      };
      rec.onend = () => {
        if (recRef.current !== rec) return;
        recRef.current = null;
        setListening(false);
      };

      try {
        rec.start();
      } catch {
        if (recRef.current === rec) {
          recRef.current = null;
        }
        setListening(false);
      }
    };

    if (hadActiveMic) {
      clearResumeTimer();
      resumeTimerRef.current = setTimeout(bootRec, 80);
    } else {
      bootRec();
    }
  }, [stopAudio, stopMic, clearResumeTimer, getAudioContext, handleSend, onToast]);

  useEffect(() => {
    startMicRef.current = startMic;
  }, [startMic]);

  const handleToggleMic = () => {
    if (listening) {
      stopMic();
      return;
    }
    startMic();
  };

  const handleInterruptAndTalk = () => {
    startMic();
  };

  // Report busy state so the global "Oye Orven" listener pauses while Orven owns mic/speaker
  useEffect(() => {
    onVoiceBusyChange(Boolean(listening || sending || speakingId || loadingVoiceId));
  }, [listening, sending, speakingId, loadingVoiceId, onVoiceBusyChange]);

  useEffect(() => {
    return () => {
      onVoiceBusyChange(false);
    };
  }, [onVoiceBusyChange]);

  // Stop audio & mic automatically if AI access becomes locked
  useEffect(() => {
    if (!aiLocked) return;
    stopAudio();
    if (recRef.current) {
      try {
        recRef.current.abort?.();
        recRef.current.stop();
      } catch {
        // ignore
      }
      recRef.current = null;
      setListening(false);
    }
  }, [aiLocked, stopAudio]);

  // Execute command or open mic immediately when "Orven" wake word triggers (never cancel an active send!)
  const lastHandledWakeIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (aiLocked) return;
    if (!wakeTrigger || wakeTrigger.id === lastHandledWakeIdRef.current) return;
    lastHandledWakeIdRef.current = wakeTrigger.id;
    const cmd = wakeTrigger.command.trim();
    onWakeTriggerHandled();
    if (sending && !cmd) return;
    if (cmd) {
      void handleSend(cmd, true, true);
    } else {
      startMic();
    }
  }, [aiLocked, sending, wakeTrigger, onWakeTriggerHandled, handleSend, startMic]);

  const handleVoiceChange = (nextVoice: string) => {
    setVoice(nextVoice);
    try {
      localStorage.setItem(VOICE_KEY, nextVoice);
    } catch {
      // ignore
    }
  };

  const handleToggleAutoVoice = () => {
    setAutoVoice((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(AUTOVOICE_KEY, String(next));
      } catch {
        // ignore
      }
      if (!next) stopAudio();
      return next;
    });
  };

  const handleToggleHandsFree = () => {
    setHandsFree((prev) => {
      const next = !prev;
      try {
        localStorage.setItem(HANDSFREE_KEY, String(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const handleAiFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    setAiSubmitError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const compressed = await compressReceiptImage(file);
      setAiReceiptData(compressed.dataUrl);
      setAiFileName(compressed.fileName);
      setAiMimeType(compressed.mimeType);
    } catch (err) {
      setAiSubmitError(err instanceof Error ? err.message : 'No se pudo cargar el comprobante.');
      setAiReceiptData('');
      setAiFileName('');
      setAiMimeType('');
    }
  };

  const handleAiReceiptSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!onSubmitAiReceipt) return;
    setAiSubmitError(null);
    if (!aiReceiptData) {
      setAiSubmitError('Adjunta la imagen de tu comprobante de pago de Orven IA.');
      return;
    }
    setAiSubmitting(true);
    try {
      await onSubmitAiReceipt({
        fileName: aiFileName || 'comprobante-ia.jpg',
        mimeType: aiMimeType || 'image/jpeg',
        receiptData: aiReceiptData,
        note: aiNote.trim(),
      });
      setAiSentOk(true);
      setAiNote('');
    } catch {
      setAiSubmitError('No se pudo enviar el comprobante de IA. Inténtalo de nuevo.');
    } finally {
      setAiSubmitting(false);
    }
  };

  const isAudioActive = Boolean(speakingId || loadingVoiceId);
  const orbState: OrvenOrbState = sending
    ? 'thinking'
    : loadingVoiceId
      ? 'loading_voice'
      : speakingId
        ? 'speaking'
        : listening
          ? 'listening'
          : 'idle';

  if (aiLocked) {
    const waiting = aiPendingReview || aiSentOk;
    return (
      <div className="rounded-[22px] border border-amber-500/35 bg-gradient-to-b from-[#16140c]/95 to-[#0b110d]/95 p-5 shadow-xl space-y-4">
        <div className="flex items-center gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-amber-500/20 border border-amber-500/40 text-amber-300 grid place-items-center shrink-0">
            <Lock className="w-5 h-5" />
          </div>
          <div>
            <h2 className="text-lg font-extrabold text-white">
              {aiUpgradeNeeded ? 'Orven IA · Disponible en Plus y Ultra' : 'Orven IA · Acceso de Pago'}
            </h2>
            <p className="text-xs text-amber-200/80">
              {aiLockReason || 'Activa tu suscripción mensual de Orven IA para usar la voz y el asistente automático.'}
            </p>
          </div>
        </div>

        {aiPriceLabel && (
          <div className="rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-2">
            <span className="text-xs font-bold text-amber-100">
              {aiUpgradeNeeded ? 'Sube a Plus o Ultra' : 'Plan mensual Orven IA'}
            </span>
            <span className="text-lg font-black text-amber-300">{aiPriceLabel}</span>
          </div>
        )}

        {paymentNote && (
          <div className="rounded-xl border border-[#1f3328] bg-[#070c09] px-3.5 py-2.5 text-xs text-slate-200 whitespace-pre-line">
            {paymentNote}
          </div>
        )}

        {waiting ? (
          <div className="rounded-xl border border-amber-500/45 bg-amber-500/10 p-3.5 text-xs text-amber-100 flex items-start gap-2">
            <Clock className="w-4 h-4 text-amber-300 shrink-0 mt-0.5" />
            <div>
              <strong className="block text-amber-200 mb-0.5">Comprobante de IA en revisión</strong>
              Cuando el administrador apruebe tu pago, Orven IA se desbloqueará automáticamente.
            </div>
          </div>
        ) : null}

        {onSubmitAiReceipt && (
          <form onSubmit={(e) => void handleAiReceiptSubmit(e)} className="space-y-3">
            <div>
              <input
                ref={aiFileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={(e) => void handleAiFileChange(e)}
              />
              <button
                type="button"
                onClick={() => aiFileRef.current?.click()}
                className="w-full min-h-[46px] rounded-xl border border-dashed border-amber-500/55 bg-[#0a100c] text-xs font-bold text-amber-200 flex items-center justify-center gap-2 hover:bg-amber-500/10 cursor-pointer"
              >
                {aiReceiptData ? <FileImage className="w-4 h-4" /> : <Upload className="w-4 h-4" />}
                {aiFileName || 'Adjuntar comprobante de pago de Orven IA'}
              </button>
              {aiReceiptData && (
                <div className="mt-2 rounded-xl overflow-hidden border border-[#1f3328] bg-black/40 p-1">
                  <img
                    src={aiReceiptData}
                    alt="Vista previa comprobante IA"
                    className="max-h-40 w-full object-contain rounded-lg"
                  />
                </div>
              )}
            </div>

            <textarea
              rows={2}
              maxLength={300}
              value={aiNote}
              onChange={(e) => setAiNote(e.target.value)}
              placeholder="Referencia o nota del pago de Orven IA (opcional)"
              className="w-full rounded-xl border border-[#263d30] bg-[#0a100c] px-3 py-2 text-xs text-white resize-none"
            />

            {aiSubmitError && (
              <div className="rounded-xl border border-red-800 bg-red-500/15 px-3 py-2 text-xs font-bold text-red-300">
                {aiSubmitError}
              </div>
            )}

            {aiSentOk && (
              <div className="rounded-xl border border-green-800 bg-green-500/15 px-3 py-2 text-xs font-bold text-green-300 flex items-center gap-1.5">
                <CheckCircle2 className="w-4 h-4 shrink-0" />
                Comprobante de IA enviado al administrador.
              </div>
            )}

            <button
              type="submit"
              disabled={aiSubmitting}
              className="w-full min-h-[44px] rounded-xl bg-amber-500 hover:bg-amber-600 text-black font-extrabold text-xs uppercase tracking-wider cursor-pointer disabled:opacity-60"
            >
              {aiSubmitting
                ? 'Enviando...'
                : waiting
                  ? 'Actualizar comprobante de IA'
                  : 'Enviar comprobante de IA'}
            </button>
          </form>
        )}
      </div>
    );
  }

  return (
    <div className="rounded-[22px] border border-green-500/20 bg-gradient-to-b from-[#101a14]/95 to-[#0b110d]/95 p-5 shadow-xl">
      <div className="flex flex-wrap items-center justify-between gap-2 mb-1">
        <h2 className="text-lg font-extrabold text-white flex items-center gap-2">
          <Sparkles className="w-5 h-5 text-[#00e676]" />
          Orven IA · Voz Rápida
        </h2>
        <div className="flex flex-wrap items-center gap-1.5">
          <select
            aria-label="Seleccionar voz de Orven IA"
            value={voice}
            onChange={(e) => handleVoiceChange(e.target.value)}
            className="min-h-[34px] rounded-lg border border-[#1f3328] bg-[#070c09] px-2 text-xs font-bold text-slate-200 cursor-pointer"
          >
            {VOICE_OPTIONS.map((v) => (
              <option key={v.id} value={v.id}>
                {v.label}
              </option>
            ))}
          </select>
          <button
            type="button"
            onClick={handleToggleAutoVoice}
            className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
              autoVoice
                ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
                : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
            }`}
          >
            {autoVoice ? <Volume2 className="w-3.5 h-3.5" /> : <VolumeX className="w-3.5 h-3.5" />}
            Auto-voz
          </button>
          <button
            type="button"
            onClick={handleToggleHandsFree}
            className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
              handsFree
                ? 'border-[#00c853] bg-[#00c853]/20 text-[#00e676]'
                : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
            }`}
            title="Reactiva el micrófono automáticamente cuando Orven IA termina de hablar"
          >
            <Radio className={`w-3.5 h-3.5 ${handsFree && listening ? 'animate-pulse' : ''}`} />
            Manos libres
          </button>
          <button
            type="button"
            onClick={onToggleWakeWord}
            className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
              wakeWordEnabled
                ? 'border-[#00e676] bg-[#00c853]/25 text-[#00e676]'
                : 'border-[#1f3328] bg-white/5 text-[#9eb0a6]'
            }`}
            title="Activa Orven diciendo «Orven» mientras la app está abierta"
          >
            <Ear className={`w-3.5 h-3.5 ${wakeWordActive ? 'animate-pulse' : ''}`} />
            Oye Orven
          </button>
          {onToggleOffline && (
            <button
              type="button"
              onClick={onToggleOffline}
              className={`min-h-[34px] px-2.5 rounded-lg border text-xs font-bold inline-flex items-center gap-1 cursor-pointer transition ${
                offlineMode
                  ? 'border-amber-400 bg-amber-500/20 text-amber-200'
                  : 'border-[#1f3328] bg-white/5 text-[#9eb0a6] hover:text-white'
              }`}
              title="Activa o desactiva el modo sin internet"
            >
              {offlineMode ? <WifiOff className="w-3.5 h-3.5" /> : <Wifi className="w-3.5 h-3.5" />}
              {offlineMode ? 'Sin internet' : 'En línea'}
            </button>
          )}
        </div>
      </div>
      {offlineMode && (
        <div className="mb-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-100">
          <strong>Modo sin internet activo:</strong> Orven responde al instante con tus datos guardados
          y voz rápida del dispositivo.
          {pendingSyncCount > 0
            ? ` Hay ${pendingSyncCount} registro(s) listos para sincronizarse cuando vuelvas en línea.`
            : ' Todo lo que anotes se subirá automáticamente al reconectar.'}
        </div>
      )}
      <p className="text-xs sm:text-sm text-[#9eb0a6] mb-3">
        Habla y responde con <strong>voz ultra realista</strong>. Ej:{' '}
        <em>&quot;compré 3 panes por 1.50&quot;</em>,{' '}
        <em>&quot;agrega 2 libras de arroz al carrito&quot;</em> o <em>&quot;cobra todo&quot;</em>.
      </p>
      {wakeWordEnabled && (
        <div className="mb-3 rounded-xl border border-[#00c853]/35 bg-[#00c853]/10 px-3 py-2 text-[11px] text-[#c7f9db]">
          <strong>
            {wakeWordActive ? 'Escuchando «Orven»...' : '«Oye Orven» en pausa mientras hablas'}
          </strong>
          {wakeLockActive ? ' · Pantalla activa para oírte sin bloquearse.' : ''} Di{' '}
          <em>&quot;Orven&quot;</em> o <em>&quot;Orven agrega pan al carrito&quot;</em>. Nota: por
          límites de Android/iOS, una app web no puede despertar el teléfono si está completamente
          apagado o bloqueado.
        </div>
      )}

      {/* Signature Animated Orven Hero Stage */}
      <div className="mb-4 rounded-2xl border border-[#00c853]/25 bg-[radial-gradient(ellipse_at_center,rgba(0,200,83,0.12)_0%,rgba(7,12,9,0.92)_68%)] px-4 py-4 flex flex-col items-center text-center gap-3">
        {/* Compact AI Model Selector (March-0.01 vs March-0.01 Plus) */}
        {onChangeAiModel && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 w-full">
            <div className="inline-flex items-center rounded-xl border border-[#1f3328] bg-[#060b08]/90 p-1 gap-1">
              <button
                type="button"
                onClick={() => onChangeAiModel('march')}
                className={`min-h-[30px] px-3 rounded-lg text-[11px] font-extrabold transition cursor-pointer ${
                  aiModel === 'march'
                    ? 'bg-[#00c853] text-white shadow-[0_0_12px_rgba(0,200,83,0.45)]'
                    : 'text-[#9eb0a6] hover:text-white'
                }`}
              >
                March-0.01
              </button>
              <button
                type="button"
                onClick={() => onChangeAiModel('march_plus')}
                className={`min-h-[30px] px-3 rounded-lg text-[11px] font-extrabold transition cursor-pointer inline-flex items-center gap-1 ${
                  aiModel === 'march_plus'
                    ? 'bg-gradient-to-r from-cyan-500 to-emerald-500 text-black shadow-[0_0_14px_rgba(56,189,248,0.45)]'
                    : 'text-[#9eb0a6] hover:text-white'
                }`}
              >
                <Sparkles className="w-3 h-3" />
                March-0.01 Plus
              </button>
            </div>
          </div>
        )}

        <OrvenOrb
          state={orbState}
          styleVariant={orbStyle}
          modelBadge={aiModel === 'march_plus' ? 'March-0.01 Plus' : 'March-0.01'}
          onClick={() => (isAudioActive || sending ? handleInterruptAndTalk() : handleToggleMic())}
        />

        {/* Animation Style Switcher */}
        <div className="inline-flex items-center gap-1 rounded-full border border-[#1f3328] bg-[#070c09]/90 px-1.5 py-1">
          {ANIM_OPTIONS.map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => {
                setOrbStyle(opt.id);
                try {
                  localStorage.setItem(ANIM_STYLE_KEY, opt.id);
                } catch {
                  // ignore
                }
              }}
              className={`px-2.5 py-0.5 rounded-full text-[10px] font-extrabold transition cursor-pointer ${
                orbStyle === opt.id
                  ? 'bg-[#00c853]/25 border border-[#00e676]/55 text-[#c7f9db]'
                  : 'border border-transparent text-[#9eb0a6] hover:text-white'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>

        {customWelcome && customWelcome.trim() ? (
          <p className="max-w-md text-xs sm:text-sm font-medium text-emerald-100/90 leading-relaxed">
            {customWelcome.trim()}
          </p>
        ) : (
          <p className="text-[11px] text-[#9eb0a6]">
            {isAudioActive || sending
              ? 'Toca la animación para interrumpir y hablar'
              : listening
                ? 'Habla ahora · toca para detener'
                : aiModel === 'march_plus'
                  ? 'Modo Plus activo · respuestas más completas y análisis de ahorro'
                  : 'Modo rápido activo · toca para hablar al instante'}
          </p>
        )}
      </div>

      <div className="flex flex-wrap gap-2 mb-3">
        <button
          type="button"
          onClick={() => void handleSend('¿Cómo está mi presupuesto hoy?', true, true)}
          className="min-h-[36px] px-3 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white text-xs font-bold flex items-center gap-1.5 cursor-pointer"
        >
          <Volume2 className="w-3.5 h-3.5" />
          Leer resumen
        </button>
        <button
          type="button"
          onClick={() => void handleSend('¿Cómo está mi presupuesto hoy?')}
          className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold hover:bg-white/10 cursor-pointer"
        >
          Saldo
        </button>
        <button
          type="button"
          onClick={() => void handleSend('¿Qué me falta comprar en la tienda?')}
          className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold hover:bg-white/10 cursor-pointer"
        >
          Me falta
        </button>
        <button
          type="button"
          onClick={() => void handleSend('cobra todo')}
          className="min-h-[36px] px-3 rounded-xl border border-[#1f3328] bg-white/5 text-white text-xs font-bold hover:bg-white/10 cursor-pointer"
        >
          Cobrar carrito
        </button>
        {(isAudioActive || sending) && (
          <button
            type="button"
            onClick={handleInterruptAndTalk}
            className="min-h-[36px] px-3 rounded-xl bg-amber-500 hover:bg-amber-600 text-black text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-lg"
          >
            <Hand className="w-3.5 h-3.5" />
            Interrumpir y hablar
          </button>
        )}
      </div>

      {errorNotice && (
        <div className="mb-3 rounded-xl border border-amber-600/50 bg-amber-500/15 px-3.5 py-2.5 text-xs font-bold text-amber-200 flex items-center justify-between gap-2">
          <span>{errorNotice}</span>
          <button
            type="button"
            onClick={() => setErrorNotice(null)}
            className="text-amber-300 hover:text-white text-[11px] font-extrabold shrink-0 cursor-pointer"
          >
            Ocultar
          </button>
        </div>
      )}

      <div
        ref={boxRef}
        className="flex flex-col gap-2.5 max-h-[340px] overflow-y-auto p-3 border border-[#1f3328] rounded-xl mb-3 bg-[#070c09]"
      >
        {messages.map((m) => {
          const isSpeakingThis = speakingId === m.id;
          const isLoadingThis = loadingVoiceId === m.id;
          return (
            <div
              key={m.id}
              className={`orven-msg-in px-3.5 py-2.5 rounded-2xl text-sm whitespace-pre-line ${
                m.role === 'user'
                  ? 'bg-[#00c853] text-white self-end max-w-[85%]'
                  : 'bg-[#101a14] border border-[#1f3328] text-slate-100 self-start max-w-[95%]'
              }`}
            >
              <div>{m.text}</div>
              {m.role === 'ai' && (
                <div className="mt-2 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      isSpeakingThis || isLoadingThis
                        ? stopAudio()
                        : void playGeminiVoice(m.text, m.id, false)
                    }
                    className="inline-flex items-center gap-1 rounded-lg border border-[#00c853]/35 bg-[#00c853]/10 hover:bg-[#00c853]/20 px-2 py-1 text-[11px] font-bold text-[#00e676] cursor-pointer"
                  >
                    {isLoadingThis ? (
                      <>
                        <Loader2 className="w-3 h-3 animate-spin" />
                        Conectando voz...
                      </>
                    ) : isSpeakingThis ? (
                      <>
                        <Square className="w-3 h-3 fill-current" />
                        Detener
                      </>
                    ) : (
                      <>
                        <Play className="w-3 h-3 fill-current" />
                        Escuchar
                      </>
                    )}
                  </button>
                </div>
              )}
            </div>
          );
        })}
        {sending && (
          <div className="orven-msg-in self-start px-3.5 py-2.5 rounded-2xl bg-[#101a14] border border-[#00c853]/30 text-xs font-bold text-[#00e676] inline-flex items-center gap-2.5">
            <span className="orven-thinking-dots inline-flex items-center gap-1" aria-hidden="true">
              <span />
              <span />
              <span />
            </span>
            Orven IA está pensando...
          </div>
        )}
        {listening && (
          <div className="orven-msg-in self-end px-3.5 py-2 rounded-2xl bg-[#00c853]/20 border border-[#00c853] text-xs font-extrabold text-[#00e676] inline-flex items-center gap-2">
            <Mic className="w-3.5 h-3.5 animate-pulse" />
            Te estoy escuchando...
          </div>
        )}
      </div>

      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={handleToggleMic}
          className={`min-h-[44px] px-3 rounded-xl border text-white flex items-center justify-center cursor-pointer transition ${
            listening
              ? 'border-[#00e676] bg-[#00c853] text-white shadow-[0_0_16px_rgba(0,200,83,0.45)]'
              : 'border-[#1f3328] bg-white/5 hover:bg-white/10'
          }`}
          title={listening ? 'Detener micrófono' : 'Hablar (interrumpe si está hablando)'}
          aria-label="Dictar por voz"
        >
          {listening ? <MicOff className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
        </button>
        <input
          type="text"
          maxLength={1500}
          value={input}
          onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') void handleSend();
          }}
          placeholder="Habla o pide agregar un producto..."
          className="flex-1 min-h-[44px] rounded-xl border-2 border-[#00c853] bg-white px-3 text-sm font-semibold text-black placeholder:text-slate-500"
        />
        <button
          type="button"
          onClick={() => void handleSend()}
          className="min-h-[44px] px-4 rounded-xl bg-[#00c853] hover:bg-[#009624] text-white font-bold text-sm flex items-center gap-1.5 cursor-pointer"
        >
          {sending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
          <span className="hidden sm:inline">Enviar</span>
        </button>
        {isAudioActive && (
          <button
            type="button"
            onClick={stopAudio}
            className="min-h-[44px] px-3 rounded-xl border border-[#00c853]/50 bg-[#00c853]/15 text-[#00e676] hover:bg-[#00c853]/25 cursor-pointer"
            title="Detener voz"
            aria-label="Detener voz"
          >
            <VolumeX className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
