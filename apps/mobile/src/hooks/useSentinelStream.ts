import { useEffect, useRef, useState } from 'react';
import type { SentinelAnomalyAlert } from '@sonde/core';
import { api } from '../lib/api.js';
import { sendSeekerAlert, triggerHaptic } from '../lib/seeker.js';

/**
 * Manages a resilient Server-Sent Events connection to `/api/sentinel/stream`
 * with exponential backoff reconnection (1s -> 2s -> 4s -> 8s -> 30s) and strict cleanup.
 */
export function useSentinelStream(notificationsEnabled: boolean) {
  const [alerts, setAlerts] = useState<SentinelAnomalyAlert[]>([]);
  const [connected, setConnected] = useState(false);
  const notifRef = useRef(notificationsEnabled);
  notifRef.current = notificationsEnabled;

  useEffect(() => {
    let active = true;
    let es: EventSource | null = null;
    let reconnectTimer: number | null = null;
    let attempt = 0;

    api
      .getSentinelAlerts(20)
      .then((res) => {
        if (active) setAlerts(res.alerts);
      })
      .catch(() => {});

    if (typeof EventSource === 'undefined') {
      return () => {
        active = false;
      };
    }

    const connect = () => {
      if (!active) return;
      es = new EventSource(api.getSentinelStreamUrl());

      es.addEventListener('connected', (evt) => {
        if (!active) return;
        attempt = 0;
        setConnected(true);
        try {
          const parsed = JSON.parse((evt as MessageEvent).data) as {
            recentAlerts?: SentinelAnomalyAlert[];
          };
          if (Array.isArray(parsed.recentAlerts) && parsed.recentAlerts.length > 0) {
            setAlerts(parsed.recentAlerts);
          }
        } catch {
          // ignore malformed payload
        }
      });

      es.addEventListener('alert', (evt) => {
        if (!active) return;
        try {
          const incoming = JSON.parse((evt as MessageEvent).data) as SentinelAnomalyAlert;
          setAlerts((prev) => [incoming, ...prev.filter((a) => a.id !== incoming.id)].slice(0, 25));
          if (notifRef.current) {
            void sendSeekerAlert(`SONDE Drift · ${incoming.symbol}`, incoming.title);
            void triggerHaptic('warning');
          }
        } catch {
          // ignore
        }
      });

      es.onerror = () => {
        if (!active) return;
        setConnected(false);
        es?.close();
        es = null;
        const delayMs = Math.min(30_000, 1000 * 2 ** Math.min(attempt, 5));
        attempt += 1;
        reconnectTimer = window.setTimeout(connect, delayMs);
      };
    };

    connect();

    return () => {
      active = false;
      if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
      es?.close();
    };
  }, []);

  const refreshAlerts = () => {
    api
      .getSentinelAlerts(20)
      .then((res) => setAlerts(res.alerts))
      .catch(() => {});
  };

  return { alerts, connected, refreshAlerts };
}
