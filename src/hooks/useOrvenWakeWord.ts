import { useCallback, useEffect, useRef, useState } from 'react';

interface WakeSpeechAlternative {
  transcript?: string;
}

interface WakeSpeechResult {
  isFinal?: boolean;
  length: number;
  [index: number]: WakeSpeechAlternative;
}

interface WakeSpeechEvent {
  resultIndex?: number;
  results?: ArrayLike<WakeSpeechResult>;
}

interface WakeSpeechRecognition {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  start: () => void;
  stop: () => void;
  abort?: () => void;
  onresult: ((e: WakeSpeechEvent) => void) | null;
  onend: (() => void) | null;
  onerror: ((e: { error?: string }) => void) | null;
}

interface ScreenWakeLockSentinel {
  released: boolean;
  release: () => Promise<void>;
}

interface UseOrvenWakeWordOptions {
  enabled: boolean;
  paused: boolean;
  onWake: (command: string) => void;
  onPermissionDenied?: () => void;
  onUnsupported?: () => void;
}

// Match "Orven" or close Spanish STT variants ("Orben", "Horven", "Olven"), plus "oye orden"
const WAKE_WORD_REGEX =
  /\b(?:(?:oye|hola|hey|ok)\s+(?:orven|orben|horven|olven|orvem|orbe|orden)|orven|orben|horven|olven|orvem)\b/i;

function playWakeChime() {
  try {
    const Ctx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    const now = ctx.currentTime;

    const makeTone = (freq: number, start: number, dur: number, gainPeak: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + start);
      gain.gain.setValueAtTime(0.0001, now + start);
      gain.gain.exponentialRampToValueAtTime(gainPeak, now + start + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + start);
      osc.stop(now + start + dur + 0.02);
    };

    makeTone(659.25, 0, 0.14, 0.12); // E5
    makeTone(880, 0.09, 0.18, 0.11); // A5
    setTimeout(() => {
      void ctx.close().catch(() => undefined);
    }, 450);
  } catch {
    // ignore chime errors
  }
}

export function extractCommandAfterWake(transcript: string): { matched: boolean; command: string } {
  const match = WAKE_WORD_REGEX.exec(transcript);
  if (!match) return { matched: false, command: '' };
  const after = transcript
    .slice(match.index + match[0].length)
    .replace(/^[\s,.:;!?-]+/, '')
    .trim();
  return { matched: true, command: after };
}

export function useOrvenWakeWord({
  enabled,
  paused,
  onWake,
  onPermissionDenied,
  onUnsupported,
}: UseOrvenWakeWordOptions) {
  const [active, setActive] = useState(false);
  const [wakeLockActive, setWakeLockActive] = useState(false);

  const recRef = useRef<WakeSpeechRecognition | null>(null);
  const restartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const commandTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wakeLockRef = useRef<ScreenWakeLockSentinel | null>(null);
  const cooldownUntilRef = useRef(0);
  const pendingCommandRef = useRef('');
  const unmountedRef = useRef(false);

  const onWakeRef = useRef(onWake);
  const onDeniedRef = useRef(onPermissionDenied);
  const onUnsupportedRef = useRef(onUnsupported);
  const enabledRef = useRef(enabled);
  const pausedRef = useRef(paused);

  useEffect(() => {
    onWakeRef.current = onWake;
    onDeniedRef.current = onPermissionDenied;
    onUnsupportedRef.current = onUnsupported;
  }, [onWake, onPermissionDenied, onUnsupported]);

  useEffect(() => {
    enabledRef.current = enabled;
    pausedRef.current = paused;
  }, [enabled, paused]);

  const clearTimers = useCallback(() => {
    if (restartTimerRef.current) {
      clearTimeout(restartTimerRef.current);
      restartTimerRef.current = null;
    }
    if (commandTimerRef.current) {
      clearTimeout(commandTimerRef.current);
      commandTimerRef.current = null;
    }
  }, []);

  const stopRecognizer = useCallback(() => {
    clearTimers();
    const rec = recRef.current;
    recRef.current = null;
    if (rec) {
      rec.onresult = null;
      rec.onend = null;
      rec.onerror = null;
      try {
        if (rec.abort) rec.abort();
        else rec.stop();
      } catch {
        // ignore
      }
    }
    setActive(false);
  }, [clearTimers]);

  // Keep screen awake while "Oye Orven" is enabled (best a PWA can do on Android/iOS)
  useEffect(() => {
    let cancelled = false;

    const releaseWakeLock = async () => {
      const sentinel = wakeLockRef.current;
      wakeLockRef.current = null;
      if (sentinel && !sentinel.released) {
        try {
          await sentinel.release();
        } catch {
          // ignore
        }
      }
      if (!cancelled) setWakeLockActive(false);
    };

    const requestWakeLock = async () => {
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<ScreenWakeLockSentinel> };
      };
      if (!enabled || document.hidden || !nav.wakeLock) {
        await releaseWakeLock();
        return;
      }
      if (wakeLockRef.current && !wakeLockRef.current.released) return;
      try {
        const sentinel = await nav.wakeLock.request('screen');
        if (cancelled || !enabledRef.current) {
          await sentinel.release().catch(() => undefined);
          return;
        }
        wakeLockRef.current = sentinel;
        setWakeLockActive(true);
      } catch {
        if (!cancelled) setWakeLockActive(false);
      }
    };

    void requestWakeLock();

    const onVis = () => {
      if (document.hidden) {
        setWakeLockActive(false);
      } else if (enabledRef.current) {
        void requestWakeLock();
      }
    };
    document.addEventListener('visibilitychange', onVis);

    return () => {
      cancelled = true;
      document.removeEventListener('visibilitychange', onVis);
      void releaseWakeLock();
    };
  }, [enabled]);

  // Optional Media Session hook so headset/lock-screen media buttons can trigger Orven
  useEffect(() => {
    if (!enabled || typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    try {
      ms.metadata = new MediaMetadata({
        title: 'Orven IA · Escuchando',
        artist: 'Cuidapp Ahorro',
      });
      ms.setActionHandler('play', () => {
        playWakeChime();
        onWakeRef.current('');
      });
    } catch {
      // ignore unsupported handlers
    }
    return () => {
      try {
        ms.setActionHandler('play', null);
      } catch {
        // ignore
      }
    };
  }, [enabled]);

  // Continuous wake-word recognition loop
  useEffect(() => {
    unmountedRef.current = false;

    if (!enabled || paused) {
      stopRecognizer();
      return;
    }

    const win = window as unknown as {
      SpeechRecognition?: new () => WakeSpeechRecognition;
      webkitSpeechRecognition?: new () => WakeSpeechRecognition;
    };
    const SR = win.SpeechRecognition || win.webkitSpeechRecognition;
    if (!SR) {
      onUnsupportedRef.current?.();
      return;
    }

    const triggerWake = (command: string) => {
      const now = Date.now();
      if (now < cooldownUntilRef.current) return;
      cooldownUntilRef.current = now + 1800;
      pendingCommandRef.current = '';
      stopRecognizer();
      playWakeChime();
      onWakeRef.current(command.trim());
    };

    const startLoop = () => {
      if (
        unmountedRef.current ||
        !enabledRef.current ||
        pausedRef.current ||
        document.hidden ||
        recRef.current
      ) {
        return;
      }

      const rec = new SR();
      rec.lang = 'es-US';
      rec.interimResults = true;
      rec.continuous = true;
      recRef.current = rec;

      try {
        rec.onresult = (e) => {
          if (recRef.current !== rec || !enabledRef.current || pausedRef.current) return;
          if (Date.now() < cooldownUntilRef.current) return;
          const results = e.results;
          if (!results) return;
          const startIdx = Math.max(0, e.resultIndex ?? 0);

          for (let i = startIdx; i < results.length; i++) {
            const res = results[i];
            const transcript = String(res?.[0]?.transcript || '').trim();
            if (!transcript) continue;
            const parsed = extractCommandAfterWake(transcript);
            if (!parsed.matched) continue;

            if (res.isFinal) {
              if (commandTimerRef.current) {
                clearTimeout(commandTimerRef.current);
                commandTimerRef.current = null;
              }
              triggerWake(parsed.command || pendingCommandRef.current);
              return;
            }

            // Interim result matched "Orven" — wait briefly in case a command follows
            pendingCommandRef.current = parsed.command;
            if (commandTimerRef.current) clearTimeout(commandTimerRef.current);
            const waitMs = parsed.command ? 950 : 650;
            commandTimerRef.current = setTimeout(() => {
              if (recRef.current === rec && enabledRef.current && !pausedRef.current) {
                triggerWake(pendingCommandRef.current);
              }
            }, waitMs);
            return;
          }
        };

        rec.onerror = (e) => {
          if (recRef.current !== rec) return;
          const code = String(e?.error || '').toLowerCase();
          if (code === 'not-allowed' || code === 'service-not-allowed') {
            stopRecognizer();
            onDeniedRef.current?.();
            return;
          }
          // Transient errors ("no-speech", "aborted", "network") are handled gracefully by onend restart
        };

        rec.onend = () => {
          if (recRef.current !== rec) return;
          recRef.current = null;
          setActive(false);
          if (
            !unmountedRef.current &&
            enabledRef.current &&
            !pausedRef.current &&
            !document.hidden
          ) {
            restartTimerRef.current = setTimeout(startLoop, 380);
          }
        };

        rec.start();
        setActive(true);
      } catch {
        if (recRef.current === rec) {
          recRef.current = null;
        }
        setActive(false);
        if (
          !unmountedRef.current &&
          enabledRef.current &&
          !pausedRef.current &&
          !document.hidden
        ) {
          restartTimerRef.current = setTimeout(startLoop, 900);
        }
      }
    };

    const onVisibility = () => {
      if (document.hidden) {
        stopRecognizer();
      } else if (enabledRef.current && !pausedRef.current) {
        startLoop();
      }
    };
    document.addEventListener('visibilitychange', onVisibility);

    startLoop();

    return () => {
      unmountedRef.current = true;
      document.removeEventListener('visibilitychange', onVisibility);
      stopRecognizer();
    };
  }, [enabled, paused, stopRecognizer]);

  return {
    active,
    wakeLockActive,
  };
}
