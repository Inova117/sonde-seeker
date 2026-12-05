import { useCallback, useEffect, useRef, useState } from 'react';
import type { MriHistoryResponse, TokenMriReport } from '@sonde/core';
import { api } from '../lib/api.js';
import { triggerHaptic } from '../lib/seeker.js';

export function useMriReport(
  mint: string,
  timeframe: '5m' | '15m' | '1h',
  onLoaded?: (report: TokenMriReport) => void
) {
  const [report, setReport] = useState<TokenMriReport | null>(null);
  const [history, setHistory] = useState<MriHistoryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const hasReportRef = useRef(false);
  const onLoadedRef = useRef(onLoaded);
  onLoadedRef.current = onLoaded;

  const fetchReport = useCallback(
    async (soft: boolean) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      if (soft) setRefreshing(true);
      else setLoading(true);
      setError(null);

      try {
        const data = await api.getTokenMri(mint, timeframe, controller.signal);
        if (controller.signal.aborted) return;
        hasReportRef.current = true;
        setReport(data);
        onLoadedRef.current?.(data);

        api
          .getMriHistory(mint, 24, controller.signal)
          .then((h) => {
            if (!controller.signal.aborted) setHistory(h);
          })
          .catch(() => {});

        if (data.survival.verdict === 'CRITICAL' || data.survival.verdict === 'HAZARD') {
          void triggerHaptic('warning');
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        setError(err instanceof Error ? err.message : 'Unable to run Token MRI');
      } finally {
        if (!controller.signal.aborted) {
          setLoading(false);
          setRefreshing(false);
        }
      }
    },
    [mint, timeframe]
  );

  useEffect(() => {
    void fetchReport(hasReportRef.current);
    return () => {
      abortRef.current?.abort();
    };
  }, [fetchReport]);

  return {
    report,
    history,
    loading,
    refreshing,
    error,
    reload: (soft = true) => fetchReport(soft),
  };
}
