/**
 * Small in-memory cache for upstream lookups. Serves the last good value when the
 * upstream fails, and shares one in-flight request between concurrent callers.
 */
export class TtlCache<T> {
  private entries = new Map<string, { value: T; at: number }>();
  private inflight = new Map<string, Promise<T>>();

  constructor(
    private ttlMs: number,
    private maxEntries = 500,
  ) {}

  async get(key: string, load: () => Promise<T>): Promise<T> {
    const hit = this.entries.get(key);
    if (hit && Date.now() - hit.at < this.ttlMs) return hit.value;
    const pending = this.inflight.get(key);
    if (pending) return pending;

    const run = load()
      .then((value) => {
        this.set(key, value);
        return value;
      })
      .catch((err) => {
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
