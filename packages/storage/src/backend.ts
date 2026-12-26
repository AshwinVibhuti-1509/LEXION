/** Minimal asynchronous key-value persistence surface used by StorageService. */
export interface KeyValueBackend {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  remove(key: string): Promise<void>;
}

/** Deterministic in-memory backend for tests and fallback use. */
export class MemoryBackend implements KeyValueBackend {
  private readonly data = new Map<string, unknown>();

  constructor(initial?: Record<string, unknown>) {
    if (initial) {
      for (const [key, value] of Object.entries(initial)) {
        this.data.set(key, structuredClone(value));
      }
    }
  }

  async get(key: string): Promise<unknown> {
    const value = this.data.get(key);
    return value === undefined ? null : structuredClone(value);
  }

  async set(key: string, value: unknown): Promise<void> {
    this.data.set(key, structuredClone(value));
  }

  async remove(key: string): Promise<void> {
    this.data.delete(key);
  }

  /** Test helper: directly corrupt a stored value. */
  corrupt(key: string, value: unknown): void {
    this.data.set(key, value);
  }

  snapshot(): Record<string, unknown> {
    return Object.fromEntries(
      Array.from(this.data.entries()).map(([k, v]) => [k, structuredClone(v)]),
    );
  }
}

interface ChromeStorageAreaLike {
  get(keys: string | string[] | null): Promise<Record<string, unknown>>;
  set(items: Record<string, unknown>): Promise<void>;
  remove(keys: string | string[]): Promise<void>;
}

/** Adapter over chrome.storage.local (Manifest V3 promise API). */
export class ChromeLocalBackend implements KeyValueBackend {
  constructor(private readonly area: ChromeStorageAreaLike) {}

  async get(key: string): Promise<unknown> {
    const result = await this.area.get(key);
    return result[key] === undefined ? null : result[key];
  }

  async set(key: string, value: unknown): Promise<void> {
    await this.area.set({ [key]: value });
  }

  async remove(key: string): Promise<void> {
    await this.area.remove(key);
  }
}

/** Adapter over window.localStorage; useful outside extension contexts. */
export class WebLocalStorageBackend implements KeyValueBackend {
  constructor(private readonly storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>) {}

  async get(key: string): Promise<unknown> {
    const raw = this.storage.getItem(key);
    if (raw === null) return null;
    try {
      return JSON.parse(raw) as unknown;
    } catch {
      // Hand malformed JSON to StorageService as a corruption signal.
      return { __corruptRaw: raw.slice(0, 200) };
    }
  }

  async set(key: string, value: unknown): Promise<void> {
    this.storage.setItem(key, JSON.stringify(value));
  }

  async remove(key: string): Promise<void> {
    this.storage.removeItem(key);
  }
}
