import type { MriSnapshotRecord, SentinelAnomalyAlert } from '@sonde/core';

export type SentinelEvent =
  | { type: 'snapshot'; payload: MriSnapshotRecord }
  | { type: 'alert'; payload: SentinelAnomalyAlert }
  | { type: 'heartbeat'; payload: { timestamp: string } };

type Listener = (event: SentinelEvent) => void;
type CloseHandle = () => void;

/**
 * In-process pub/sub event bus powering live SSE streaming (`GET /api/sentinel/stream`)
 * with active stream tracking for graceful SIGINT/SIGTERM teardown.
 */
export class SentinelBus {
  private readonly listeners = new Set<Listener>();
  private readonly closeHandles = new Set<CloseHandle>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  registerStreamClose(closeFn: CloseHandle): () => void {
    this.closeHandles.add(closeFn);
    return () => {
      this.closeHandles.delete(closeFn);
    };
  }

  publish(event: SentinelEvent): void {
    for (const listener of this.listeners) {
      try {
        listener(event);
      } catch {
        // isolate subscriber errors
      }
    }
  }

  closeAll(): void {
    for (const closeFn of Array.from(this.closeHandles)) {
      try {
        closeFn();
      } catch {
        // ignore close errors
      }
    }
    this.closeHandles.clear();
    this.listeners.clear();
  }

  subscriberCount(): number {
    return this.listeners.size;
  }
}
