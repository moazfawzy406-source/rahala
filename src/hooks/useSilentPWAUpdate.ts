import { useEffect } from 'react';

const blockers = new Set<symbol>();

export function beginUpdateBlock() {
  const id = Symbol();
  blockers.add(id);
  return () => {
    blockers.delete(id);
  };
}

export function useUpdateBlocker(blocked: boolean) {
  useEffect(() => {
    const id = Symbol();
    if (blocked) blockers.add(id);
    return () => {
      blockers.delete(id);
    };
  }, [blocked]);
}

export function updateIsSafe(requireVisible = true) {
  if (blockers.size || (requireVisible && document.visibilityState !== 'visible')) {
    return false;
  }
  for (const el of document.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>(
    'textarea,input:not([type="hidden"]):not([type="checkbox"]):not([type="radio"]):not([type="file"])'
  )) {
    if (el.value.trim()) return false;
  }
  return true;
}

let started = false;

export function useSilentPWAUpdate() {
  useEffect(() => {
    if (started || !('serviceWorker' in navigator) || !import.meta.env.PROD) return;
    started = true;

    let registration: ServiceWorkerRegistration | undefined;
    let pendingReload = false;
    let reloading = false;
    let lastUpdate = 0;

    const triggerReload = () => {
      if (reloading) return;
      reloading = true;
      window.location.reload();
    };

    const attempt = () => {
      if (!updateIsSafe()) return;
      if (pendingReload) {
        triggerReload();
        return;
      }
      if (registration?.waiting) {
        registration.waiting.postMessage({ type: 'SKIP_WAITING' });
      }
    };

    const check = (force = false) => {
      if (
        navigator.onLine &&
        registration &&
        (force || Date.now() - lastUpdate > 15_000)
      ) {
        lastUpdate = Date.now();
        void registration.update().catch(() => {});
      }
      attempt();
    };

    const onControllerChange = () => {
      pendingReload = true;
      if (updateIsSafe()) {
        triggerReload();
      }
    };

    navigator.serviceWorker.addEventListener('controllerchange', onControllerChange);

    void navigator.serviceWorker
      .register('/sw.js', { scope: '/', updateViaCache: 'none' })
      .then((reg) => {
        registration = reg;
        // Force immediate check on every app launch so phones pick up new UI right away
        check(true);
        if (reg.waiting) {
          attempt();
        }
        reg.addEventListener('updatefound', () => {
          const worker = reg.installing;
          worker?.addEventListener('statechange', () => {
            if (worker.state === 'installed' && navigator.serviceWorker.controller) {
              attempt();
            }
          });
        });
      })
      .catch(() => {});

    const timer = window.setInterval(() => attempt(), 3000);
    const onFocusOrOnline = () => check(false);
    window.addEventListener('focus', onFocusOrOnline);
    window.addEventListener('online', onFocusOrOnline);
    document.addEventListener('visibilitychange', onFocusOrOnline);

    return () => {
      window.clearInterval(timer);
      navigator.serviceWorker.removeEventListener('controllerchange', onControllerChange);
      window.removeEventListener('focus', onFocusOrOnline);
      window.removeEventListener('online', onFocusOrOnline);
      document.removeEventListener('visibilitychange', onFocusOrOnline);
      started = false;
    };
  }, []);
}
