import { Capacitor } from '@capacitor/core';
import { Haptics, ImpactStyle, NotificationType } from '@capacitor/haptics';
import { LocalNotifications } from '@capacitor/local-notifications';
import { Share } from '@capacitor/share';
import { StatusBar, Style } from '@capacitor/status-bar';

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
  return Capacitor.isNativePlatform();
}

export async function initSeekerStatusBar(): Promise<void> {
  if (!isNativeSeekerEnv()) return;
  try {
    await StatusBar.setStyle({ style: Style.Dark });
    await StatusBar.setBackgroundColor({ color: '#000000' });
  } catch {
    // ignore on unsupported platforms
  }
}

export async function triggerHaptic(kind: 'light' | 'medium' | 'heavy' | 'warning' | 'success'): Promise<void> {
  try {
    if (isNativeSeekerEnv()) {
      if (kind === 'warning') {
        await Haptics.notification({ type: NotificationType.Warning });
      } else if (kind === 'success') {
        await Haptics.notification({ type: NotificationType.Success });
      } else {
        const style =
          kind === 'heavy'
            ? ImpactStyle.Heavy
            : kind === 'medium'
              ? ImpactStyle.Medium
              : ImpactStyle.Light;
        await Haptics.impact({ style });
      }
      return;
    }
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
    if (isNativeSeekerEnv()) {
      const perm = await LocalNotifications.requestPermissions();
      if (perm.display !== 'granted') return false;
      await LocalNotifications.schedule({
        notifications: [
          {
            id: Math.floor(Date.now() % 2_000_000_000),
            title,
            body,
            schedule: { at: new Date(Date.now() + 250) },
          },
        ],
      });
      return true;
    }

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
    if (isNativeSeekerEnv()) {
      await Share.share({ title, text });
      return;
    }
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
