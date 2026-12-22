/// <reference types="vite/client" />
/**
 * Lightweight, fault-tolerant Firebase Analytics (GA4) wrapper for Wàn Shòu Gǔ.
 * - Dynamically imports `firebase/app` and `firebase/analytics` so initial load stays fast.
 * - Silently no-ops if `measurementId` is empty, blocked by an ad-blocker, or offline.
 * - Never collects PII or accounts — only anonymous gameplay metrics.
 */
import type { Analytics } from 'firebase/analytics';

const FIREBASE_CONFIG = {
  apiKey: 'AIzaSyB_HUNQ4vOcyoEflXQhYdNXlONts5JU-Wo',
  authDomain: 'wan-shou-gu.firebaseapp.com',
  projectId: 'wan-shou-gu',
  storageBucket: 'wan-shou-gu.firebasestorage.app',
  messagingSenderId: '421902596274',
  appId: '1:421902596274:web:eb1d3c3796112463a8f1ab',
  measurementId: import.meta.env.VITE_FIREBASE_MEASUREMENT_ID || 'G-11R7PXTCCD',
};

let analyticsPromise: Promise<Analytics | null> | null = null;
let logEventFn: ((a: Analytics, name: string, params?: Record<string, unknown>) => void) | null = null;

function ensureAnalytics(): Promise<Analytics | null> {
  if (analyticsPromise) return analyticsPromise;
  if (typeof window === 'undefined' || !FIREBASE_CONFIG.measurementId) {
    analyticsPromise = Promise.resolve(null);
    return analyticsPromise;
  }

  analyticsPromise = (async () => {
    try {
      const [{ initializeApp, getApps }, analyticsMod] = await Promise.all([
        import('firebase/app'),
        import('firebase/analytics'),
      ]);
      const supported = await analyticsMod.isSupported();
      if (!supported) return null;
      const app = getApps().length > 0 ? getApps()[0] : initializeApp(FIREBASE_CONFIG);
      logEventFn = analyticsMod.logEvent as (
        a: Analytics,
        name: string,
        params?: Record<string, unknown>
      ) => void;
      return analyticsMod.getAnalytics(app);
    } catch {
      return null;
    }
  })();

  return analyticsPromise;
}

export function initAnalytics(): void {
  void ensureAnalytics().then((a) => {
    if (!a || !logEventFn) return;
    try {
      const isMobile = typeof window !== 'undefined' && window.innerWidth <= 820;
      logEventFn(a, 'game_open', { device: isMobile ? 'mobile' : 'desktop' });
    } catch {
      // ignore
    }
  });
}

export function trackEvent(name: string, params?: Record<string, string | number | boolean>): void {
  void ensureAnalytics().then((a) => {
    if (!a || !logEventFn) return;
    try {
      logEventFn(a, name, params);
    } catch {
      // ignore
    }
  });
}
