import { z } from "zod";
import { getRealtimeBroker } from "../../realtime";
import type { MockupName } from "../model";

/**
 * How long a cursor stays without news before the staging drops it: three
 * of the signs of life a browser sends while its pointer rests, so a server
 * stopped without a word leaves no cursor behind.
 */
export const CURSOR_TTL_MS = 60_000;

/** The widest and longest a page is drawn, in the pixels of the desktop width, as a comment's place takes it. */
const MAX_PAGE_SIDE = 100_000;

const coordinate = z.number().min(0).max(MAX_PAGE_SIDE);

/** Where a member points on the version they look at: a page and a place on it, or nowhere. */
export const cursorPlaceSchema = z
  .object({
    version: z.number().int().positive(),
    page: z.string().min(1).max(200).optional(),
    x: coordinate.optional(),
    y: coordinate.optional(),
  })
  .strict()
  .refine(
    ({ page, x, y }) =>
      (page === undefined) === (x === undefined) &&
      (x === undefined) === (y === undefined),
    { message: "a place names its page, x and y, or none of them" },
  );

export type CursorPlace = z.infer<typeof cursorPlaceSchema>;

/** A member's pointer on a mockup, as the other members of their workspace who look at the same version receive it: the tab it is the pointer of, the same on every server and never the id its session is named by, and the member's name, empty when they have none. */
export type LiveCursor = CursorPlace & { id: string; name: string };

/** A cursor as the staging keeps it: whose it is, in which workspace, and when it last moved. */
export interface KeptCursor {
  tenant: string;
  user: string;
  at: number;
  cursor: LiveCursor;
}

/** A cursor as one server tells the others. */
export const liveCursorSchema = z.object({
  id: z.string(),
  name: z.string(),
  version: z.number(),
  page: z.string().optional(),
  x: z.number().optional(),
  y: z.number().optional(),
}) satisfies z.ZodType<LiveCursor>;

const keptCursorSchema = z.object({
  tenant: z.string(),
  user: z.string(),
  at: z.number(),
  cursor: liveCursorSchema,
}) satisfies z.ZodType<KeptCursor>;

const hashOf = (name: MockupName) => `dms:studio:cursors:${name}`;

/** The cursors of each mockup, on a server with no shared store. */
const local = new Map<MockupName, Map<string, KeptCursor>>();

function parseKept(value: string): KeptCursor | undefined {
  try {
    const kept = keptCursorSchema.safeParse(JSON.parse(value));
    return kept.success ? kept.data : undefined;
  } catch {
    return undefined;
  }
}

/** Keeps where `kept` points on `name`, in Redis when the staging runs with it, so a member who comes on any server sees it. */
export async function keepCursor(
  name: MockupName,
  kept: KeptCursor,
): Promise<void> {
  const kv = getRealtimeBroker().getKvStore?.();
  if (kv) {
    await kv.hset(hashOf(name), kept.cursor.id, JSON.stringify(kept));
    return;
  }
  const cursors = local.get(name) ?? new Map<string, KeptCursor>();
  local.set(name, cursors.set(kept.cursor.id, kept));
}

/** Forgets the cursor `id` on `name`. */
export async function dropCursor(name: MockupName, id: string): Promise<void> {
  const kv = getRealtimeBroker().getKvStore?.();
  if (kv) {
    await kv.hdel(hashOf(name), [id]);
    return;
  }
  local.get(name)?.delete(id);
  if (local.get(name)?.size === 0) local.delete(name);
}

/** Every cursor kept on `name` that moved within {@link CURSOR_TTL_MS} of `now`; the others are forgotten. */
export async function cursorsOn(
  name: MockupName,
  now: number,
): Promise<KeptCursor[]> {
  const kv = getRealtimeBroker().getKvStore?.();
  const entries = kv
    ? Object.values(await kv.hgetall(hashOf(name))).flatMap(
        (value) => parseKept(value) ?? [],
      )
    : [...(local.get(name)?.values() ?? [])];
  const stale = entries.filter(({ at }) => now - at > CURSOR_TTL_MS);
  await Promise.all(stale.map(({ cursor }) => dropCursor(name, cursor.id)));
  return entries.filter(({ at }) => now - at <= CURSOR_TTL_MS);
}
