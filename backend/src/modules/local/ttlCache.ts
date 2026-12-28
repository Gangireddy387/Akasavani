/**
 * Small in-memory cache for upstream lookups. Serves the last good value when the
 * upstream fails, shares one in-flight request between concurrent callers, and
 * (with `failCooldownMs`) stops retrying a failing upstream on every request.
 */
export class TtlCache<T> {
  private entries = new Map<string, { value: T; at: number }>();
  private inflight = new Map<string, Promise<T>>();
  private failures = new Map<string, { err: unknown; at: number }>();

  constructor(
    private ttlMs: number,
    private maxEntries = 500,
    private failCooldownMs = 0,
  ) {}

  async get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    const failed = this.failures.get(key);
    if (failed && Date.now() - failed.at < this.failCooldownMs) {
      if (hit) return hit.value;
      throw failed.err;
    }

    const run = load()
      .then((value) => {
        this.failures.delete(key);
        this.set(key, value);
        return value;
      })
      .catch((err) => {
        if (this.failCooldownMs > 0) {
          if (this.failures.size >= this.maxEntries) this.failures.clear();
          this.failures.set(key, { err, at: Date.now() });
        }
        if (hit) return hit.value;
        throw err;
      })
      .finally(() => this.inflight.delete(key));
    this.inflight.set(key, run);
    return run;
  }

  clear() {
    this.entries.clear();
    this.inflight.clear();
    this.failures.clear();
  }

  private set(key: string, value: T) {
    this.entries.delete(key);
    if (this.entries.size >= this.maxEntries) {
      const oldest = this.entries.keys().next().value;
      if (oldest !== undefined) this.entries.delete(oldest);
    }
    this.entries.set(key, { value, at: Date.now() });
  }
}

export class UpstreamError extends Error {}

export async function fetchJson<T>(url: string, timeoutMs = 8000): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      signal: AbortSignal.timeout(timeoutMs),
      headers: { accept: "application/json" },
    });
  } catch (err) {
    throw new UpstreamError(err instanceof Error ? err.message : "request failed");
  }
  if (!res.ok) throw new UpstreamError(`upstream ${res.status}`);
  return (await res.json()) as T;
}
