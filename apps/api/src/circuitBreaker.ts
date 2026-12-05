export interface CircuitBreakerSnapshot {
  name: string;
  state: 'closed' | 'open' | 'half_open';
  consecutiveFailures: number;
  openUntilIso: string | null;
}

/**
 * Lightweight production Circuit Breaker for external RPC / API transports.
 * Opens after consecutive rate-limit (429) or 5xx failures so callers fail fast
 * into SQLite WAL stale-while-revalidate fallback instead of cascading timeouts.
 */
export class CircuitBreaker {
  private consecutiveFailures = 0;
  private openUntilMs = 0;

  constructor(
    private readonly name: string,
    private readonly failureThreshold = 3,
    private readonly coolOffMs = 15_000
  ) {}

  isOpen(now = Date.now()): boolean {
    return this.openUntilMs > now;
  }

  assertCanRequest(now = Date.now()): void {
    if (this.isOpen(now)) {
      const waitSec = Math.max(1, Math.ceil((this.openUntilMs - now) / 1000));
      throw new Error(`${this.name} circuit breaker open (cooling off ${waitSec}s)`);
    }
  }

  recordSuccess(): void {
    this.consecutiveFailures = 0;
    this.openUntilMs = 0;
  }

  recordFailure(now = Date.now()): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.failureThreshold) {
      this.openUntilMs = now + this.coolOffMs;
    }
  }

  snapshot(now = Date.now()): CircuitBreakerSnapshot {
    const state =
      this.openUntilMs > now
        ? 'open'
        : this.consecutiveFailures > 0
          ? 'half_open'
          : 'closed';
    return {
      name: this.name,
      state,
      consecutiveFailures: this.consecutiveFailures,
      openUntilIso: this.openUntilMs > now ? new Date(this.openUntilMs).toISOString() : null,
    };
  }
}
