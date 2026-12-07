/**
 * Web Demo Companion device utilities (haptics, browser notifications, Web Share API).
 * Note: The Android Seeker APK in `apps/mobile/android/` is 100% Native Kotlin + Jetpack Compose
 * using official `mobile-wallet-adapter-clientlib-ktx:2.0.8` and `androidx.work.WorkManager`.
 */

export interface WatchlistEntry {
  mint: string;
  symbol: string;
  name: string;
  imageUrl: string | null;
  addedAt: string;
  lastSurvivalScore: number | null;
  lastRoundTripLossPct: number | null;
  lastWashScore: number | null;
  lastPriceUsd: number | null;
  lastScannedAt: string | null;
}

export interface SentinelThresholds {
  minSurvivalScore: number;
  maxRoundTripLossPct: number;
  maxWashScore: number;
  notificationsEnabled: boolean;
}

const WATCHLIST_KEY = 'sonde_seeker_watchlist_v1';
const THRESHOLDS_KEY = 'sonde_seeker_thresholds_v1';

export const DEFAULT_THRESHOLDS: SentinelThresholds = {
  minSurvivalScore: 55,
  maxRoundTripLossPct: 5.0,
  maxWashScore: 65,
  notificationsEnabled: true,
};

export function isNativeSeekerEnv(): boolean {
  return false;
}

export async function initSeekerStatusBar(): Promise<void> {
  // Handled natively via Material3 dark OLED theme in `apps/mobile/android/`.
}

export async function triggerHaptic(
  kind: 'light' | 'medium' | 'heavy' | 'warning' | 'success'
): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      const pattern =
        kind === 'warning'
          ? [30, 40, 60]
          : kind === 'heavy'
            ? 45
            : kind === 'medium'
              ? 20
              : 10;
      navigator.vibrate(pattern);
    }
  } catch {
    // haptics optional
  }
}

export async function sendSeekerAlert(title: string, body: string): Promise<boolean> {
  try {
    if (typeof window !== 'undefined' && 'Notification' in window) {
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm === 'granted') {
        new Notification(title, { body });
        return true;
      }
    }
  } catch {
    // notification optional
  }
  return false;
}

export async function shareMriReport(title: string, text: string): Promise<void> {
  try {
    if (typeof navigator !== 'undefined' && navigator.share) {
      await navigator.share({ title, text });
      return;
    }
    if (typeof navigator !== 'undefined' && navigator.clipboard) {
      await navigator.clipboard.writeText(text);
    }
  } catch {
    // user cancelled share
  }
}

export function loadWatchlist(): WatchlistEntry[] {
  try {
    const raw = localStorage.getItem(WATCHLIST_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as WatchlistEntry[];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWatchlist(entries: WatchlistEntry[]): void {
  try {
    localStorage.setItem(WATCHLIST_KEY, JSON.stringify(entries));
  } catch {
    // ignore storage quota errors
  }
}

export function loadThresholds(): SentinelThresholds {
  try {
    const raw = localStorage.getItem(THRESHOLDS_KEY);
    if (!raw) return DEFAULT_THRESHOLDS;
    return { ...DEFAULT_THRESHOLDS, ...(JSON.parse(raw) as Partial<SentinelThresholds>) };
  } catch {
    return DEFAULT_THRESHOLDS;
  }
}

export function saveThresholds(t: SentinelThresholds): void {
  try {
    localStorage.setItem(THRESHOLDS_KEY, JSON.stringify(t));
  } catch {
    // ignore
  }
}
