interface CacheEntry<T> {
  value: T;
  freshUntil: number;
  staleUntil: number;
}

/**
 * Stale-While-Revalidate (SWR) in-memory cache with in-flight promise coalescing
 * and bounded LRU eviction. Prevents upstream CoinGecko / RPC thundering herds.
 */
export class SwrCache {
  private readonly store = new Map<string, CacheEntry<unknown>>();
  private readonly inflight = new Map<string, Promise<unknown>>();
  private readonly maxEntries: number;

  constructor(maxEntries = 400) {
    this.maxEntries = maxEntries;
  }

  async getOrLoad<T>(
    key: string,
    freshTtlMs: number,
    staleTtlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    const now = Date.now();
    const existing = this.store.get(key) as CacheEntry<T> | undefined;

    if (existing && now < existing.freshUntil) {
      // Refresh LRU position
      this.store.delete(key);
      this.store.set(key, existing);
      return existing.value;
    }

    if (existing && now < existing.staleUntil) {
      // Serve stale immediately and refresh in background if not already refreshing
      if (!this.inflight.has(key)) {
        const refreshPromise = this.runLoader(key, freshTtlMs, staleTtlMs, loader).catch(() => {
          // Keep stale data on background refresh failure
        });
        this.inflight.set(key, refreshPromise);
      }
      return existing.value;
    }

    const pending = this.inflight.get(key) as Promise<T> | undefined;
    if (pending) return pending;

    const promise = this.runLoader(key, freshTtlMs, staleTtlMs, loader).catch((err) => {
      if (existing) return existing.value;
      throw err;
    });
    this.inflight.set(key, promise);
    return promise;
  }

  private async runLoader<T>(
    key: string,
    freshTtlMs: number,
    staleTtlMs: number,
    loader: () => Promise<T>
  ): Promise<T> {
    try {
      const value = await loader();
      const now = Date.now();
      this.set(key, {
        value,
        freshUntil: now + freshTtlMs,
        staleUntil: now + Math.max(freshTtlMs, staleTtlMs),
      });
      return value;
    } finally {
      this.inflight.delete(key);
    }
  }

  private set<T>(key: string, entry: CacheEntry<T>): void {
    if (this.store.has(key)) {
      this.store.delete(key);
    } else if (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey !== undefined) {
        this.store.delete(oldestKey);
      }
    }
    this.store.set(key, entry);
  }

  size(): number {
    return this.store.size;
  }

  clear(): void {
    this.store.clear();
    this.inflight.clear();
  }
}

/**
 * Sliding-window + minimum-spacing paced limiter to respect public CoinGecko / RPC quotas
 * without triggering short-window burst 429s.
 */
export class SlidingWindowLimiter {
  private timestamps: number[] = [];
  private lastRequestAt = 0;
  private queue: Promise<void> = Promise.resolve();
  private readonly maxRequests: number;
  private readonly windowMs: number;
  private readonly minIntervalMs: number;

  constructor(maxRequests: number, windowMs: number, minIntervalMs = 0) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
    this.minIntervalMs = minIntervalMs;
  }

  acquire(): Promise<void> {
    const task = this.queue.then(() => this.waitForSlot());
    this.queue = task.catch(() => {});
    return task;
  }

  private async waitForSlot(): Promise<void> {
    while (true) {
      const now = Date.now();
      this.timestamps = this.timestamps.filter((ts) => now - ts < this.windowMs);

      const sinceLast = now - this.lastRequestAt;
      if (this.minIntervalMs > 0 && sinceLast < this.minIntervalMs) {
        await new Promise((r) => setTimeout(r, this.minIntervalMs - sinceLast));
        continue;
      }

      if (this.timestamps.length < this.maxRequests) {
        const stamped = Date.now();
        this.timestamps.push(stamped);
        this.lastRequestAt = stamped;
        return;
      }

      const oldest = this.timestamps[0] ?? now;
      const waitMs = Math.max(80, this.windowMs - (now - oldest) + 40);
      await new Promise((resolve) => setTimeout(resolve, Math.min(waitMs, 2000)));
    }
  }
}
