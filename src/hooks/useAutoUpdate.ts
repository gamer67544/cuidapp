import { useCallback, useEffect, useRef, useState } from 'react';

declare const __APP_BUILD_ID__: string;

const CHECK_INTERVAL_MS = 30_000;
const INITIAL_DELAY_MS = 1_500;
const DISMISSED_VERSION_KEY = 'cuidapp_dismissed_update_version_v1';

async function clearRuntimeCaches() {
  if (typeof window === 'undefined' || !('caches' in window)) return;
  try {
    const keys = await window.caches.keys();
    await Promise.all(keys.map((k) => window.caches.delete(k)));
  } catch {
    // Ignore cache clear failures
  }
}

export function useAutoUpdate(enabled = true) {
  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const detectedVersionRef = useRef<string | null>(null);
  const checkingRef = useRef(false);
  const baselineVersionRef = useRef<string | null>(
    import.meta.env.PROD && typeof __APP_BUILD_ID__ === 'string' && __APP_BUILD_ID__
      ? __APP_BUILD_ID__
      : null
  );

  // Prepare the update silently in background without reloading or restarting the app
  const stageUpdateSilently = useCallback(async (targetVersion: string) => {
    detectedVersionRef.current = targetVersion;

    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          await reg.update().catch(() => {});
        }
      }
    } catch {
      // Ignore SW refresh errors
    }

    // Clear only old CacheStorage entries so the next normal open uses fresh files;
    // never touch localStorage/IndexedDB so auth & user data stay intact.
    await clearRuntimeCaches();

    let alreadyDismissed = false;
    try {
      alreadyDismissed =
        window.sessionStorage.getItem(DISMISSED_VERSION_KEY) === targetVersion;
    } catch {
      alreadyDismissed = false;
    }

    setUpdateAvailable(true);
    setDismissed(alreadyDismissed);
  }, []);

  // Only reloads when the user explicitly taps the "Actualizar" button
  const applyUpdateNow = useCallback(async () => {
    if (isApplying) return;
    setIsApplying(true);
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg?.waiting) {
          reg.waiting.postMessage({ type: 'SKIP_WAITING' });
        }
      }
    } catch {
      // Ignore SW errors
    }
    await clearRuntimeCaches();
    window.location.reload();
  }, [isApplying]);

  const dismissUpdate = useCallback(() => {
    setDismissed(true);
    if (detectedVersionRef.current) {
      try {
        window.sessionStorage.setItem(DISMISSED_VERSION_KEY, detectedVersionRef.current);
      } catch {
        // Ignore storage errors
      }
    }
  }, []);

  const checkForUpdate = useCallback(async () => {
    if (!enabled || checkingRef.current) return;
    if (typeof navigator !== 'undefined' && navigator.onLine === false) return;

    checkingRef.current = true;
    try {
      if ('serviceWorker' in navigator) {
        const reg = await navigator.serviceWorker.getRegistration();
        if (reg) {
          if (reg.waiting) {
            reg.waiting.postMessage({ type: 'SKIP_WAITING' });
          }
          void reg.update().catch(() => {});
        }
      }

      const resp = await fetch(`/api/version?t=${Date.now()}`, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'Cache-Control': 'no-cache, no-store, must-revalidate',
          Pragma: 'no-cache',
        },
      });
      if (!resp.ok) return;

      const data = (await resp.json().catch(() => null)) as { version?: unknown } | null;
      const remoteVersion =
        data && typeof data.version === 'string' && data.version.trim()
          ? data.version.trim()
          : '';
      if (!remoteVersion) return;

      if (!baselineVersionRef.current) {
        baselineVersionRef.current = remoteVersion;
        return;
      }

      if (remoteVersion !== baselineVersionRef.current && detectedVersionRef.current !== remoteVersion) {
        await stageUpdateSilently(remoteVersion);
      }
    } catch {
      // Offline or transient network hiccup; retry next cycle
    } finally {
      checkingRef.current = false;
    }
  }, [enabled, stageUpdateSilently]);

  useEffect(() => {
    if (!enabled) {
      setUpdateAvailable(false);
      return;
    }

    const initialTimer = window.setTimeout(() => {
      void checkForUpdate();
    }, INITIAL_DELAY_MS);

    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    }, CHECK_INTERVAL_MS);

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void checkForUpdate();
      }
    };
    const handleFocus = () => void checkForUpdate();
    const handleOnline = () => void checkForUpdate();

    document.addEventListener('visibilitychange', handleVisibility);
    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleOnline);

    // Stage silently on SW controller change instead of force-reloading the active session
    const hadController =
      typeof navigator !== 'undefined' &&
      'serviceWorker' in navigator &&
      Boolean(navigator.serviceWorker.controller);

    const handleControllerChange = () => {
      if (!hadController) return;
      void checkForUpdate();
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('controllerchange', handleControllerChange);
    }

    return () => {
      window.clearTimeout(initialTimer);
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', handleVisibility);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleOnline);
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('controllerchange', handleControllerChange);
      }
    };
  }, [enabled, checkForUpdate]);

  return {
    showBanner: updateAvailable && !dismissed,
    isApplying,
    applyUpdateNow,
    dismissUpdate,
    checkForUpdate,
  };
}
