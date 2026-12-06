/** How long a member's pages and tables are kept: a role change reaches the page within it. */
export const VISIBLE_PAGES_TTL_MS = 30_000;
/** How many members' pages are kept at most; the least recently read go first. */
export const VISIBLE_PAGES_MAX_MEMBERS = 64;

interface Entry<V> {
  expiresAt: number;
  structure: number;
  value: Promise<V>;
}

/** Where the cache reads the time and the version of the registered pages from. */
export interface VisiblePagesClock {
  now(): number;
  /** Changes whenever a page is registered or removed, or its layout changes. */
  structure(): number;
}

/**
 * What a member of a workspace may open, kept per member for
 * {@link VISIBLE_PAGES_TTL_MS} and dropped as soon as the registered pages
 * change, so that the list and the editor of the Hide fields from AI page do
 * not look up every page on each request. A failed lookup is not kept.
 */
export class VisiblePagesCache<V> {
  private readonly entries = new Map<string, Entry<V>>();

  constructor(
    private readonly clock: VisiblePagesClock,
    private readonly ttlMs = VISIBLE_PAGES_TTL_MS,
    private readonly maxMembers = VISIBLE_PAGES_MAX_MEMBERS,
  ) {}

  /** The member's value, `load`ed when none is kept or the kept one is stale. */
  get(tenantId: string, userId: string, load: () => Promise<V>): Promise<V> {
    const key = JSON.stringify([tenantId, userId]);
    const now = this.clock.now();
    const structure = this.clock.structure();
    const kept = this.entries.get(key);
    this.entries.delete(key);
    if (
      kept !== undefined &&
      kept.expiresAt > now &&
      kept.structure === structure
    ) {
      this.entries.set(key, kept);
      return kept.value;
    }
    const value = load();
    const entry = { expiresAt: now + this.ttlMs, structure, value };
    this.entries.set(key, entry);
    value.catch(() => {
      if (this.entries.get(key) === entry) this.entries.delete(key);
    });
    this.evict();
    return value;
  }

  private evict(): void {
    while (this.entries.size > this.maxMembers) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) return;
      this.entries.delete(oldest);
    }
  }
}
