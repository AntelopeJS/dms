import { createHash } from "node:crypto";
import { Logging } from "@antelopejs/interface-core/logging";
import { fireAndForget } from "@antelopejs/interface-dms/utils/fire-and-forget";
import {
  buildMemberMenuTopic,
  buildMenuTopic,
  buildSignInTopic,
  type FeedSend,
  getRealtimeBroker,
  getSessionInfo,
  MENU_BROADCAST_TOPIC,
  REALTIME_RESUMED_TOPIC,
  type RealtimeEvent,
  subscribeRealtime,
  type Unsubscribe,
} from "../../realtime";
import { z } from "zod";
import type { MockupName } from "../model";
import { type FeedbackView, feedbackReader, rowsOf } from "./feedback";
import {
  type CursorPlace,
  cursorsOn,
  dropCursor,
  keepCursor,
  type LiveCursor,
  liveCursorSchema,
} from "./live-board";
import { readStagingFile, type StagingConversation } from "./reader";

/** The events the servers of a staging tell each other about a mockup, on its topic. */
const CURSOR_EVENT = "cursor";
const GONE_EVENT = "gone";
const FEEDBACK_EVENT = "feedback";

/** The frame a live feed sends a tab with the cursors that changed, or, with `reset`, every cursor it shows. */
export const LIVE_CURSORS_FRAME = "cursors";

/** The frame a live feed sends a tab with what the members of its workspace wrote, as a reload reads it. */
export const LIVE_FEEDBACK_FRAME = "feedback";

/** The least time between two places of one tab's cursor the staging passes on: a tab sending faster has its last place passed on at that pace. */
const CURSOR_PACE_MS = 50;

/** How long a tab's feed gathers the cursors that moved before it sends them in one frame. */
const FRAME_MS = 50;

/** How long the staging waits after a member's write before it reads again what the members of their workspace wrote, so a burst of writes costs one read. */
const FEEDBACK_SETTLE_MS = 100;

/** How often a tab's feed checks again, without being told to, that its member still holds the permission. */
const ACCESS_CHECK_MS = 20_000;

const topicOf = (name: MockupName) => `studio:${name}`;

/** The id other members know a tab's cursor by: the same on every server, and never the id that names the tab's session in a request. */
const cursorIdOf = (sessionId: string) =>
  createHash("sha256").update(sessionId).digest("base64url").slice(0, 22);

/** What a tab that follows a mockup live is to the server that holds its session. */
interface Viewer {
  id: string;
  sessionId: string;
  name: MockupName;
  tenant: string;
  user: string;
  displayName: string;
  /** The version the tab shows, whose cursors alone it receives. */
  version: number;
  send: FeedSend;
  /** Ends the tab's feed, which makes the viewer leave. */
  end: () => void;
  isGone: boolean;
  /** The cursors that moved, by id, since the last frame; null for one gone. */
  moved: Map<string, LiveCursor | null>;
  frame?: NodeJS.Timeout;
  /** Counts the times the tab was sent every cursor, so only the last read of the shared store sends. */
  resets: number;
  /** While the shared store is read for a reset, a cursor that moves waits in {@link Viewer.moved} for it. */
  isResetting: boolean;
  /** The last place the tab sent, not yet passed on. */
  place?: CursorPlace;
  pace?: NodeJS.Timeout;
  passedAt: number;
  hasCursor: boolean;
  stopChecks?: Unsubscribe;
}

/** Who follows a mockup live, as the route that attaches their tab's feed knows them. */
export interface LiveJoin {
  sessionId: string;
  name: MockupName;
  tenant: string;
  user: string;
  displayName: string;
  version: number;
  send: FeedSend;
  end: () => void;
  /** Whether the member is still signed in and still holds the permission to see and comment the mockups. */
  holdsAccess: () => Promise<boolean>;
}

const goneSchema = z.object({ id: z.string() });

/** What a tab's feed sends it: the cursors that changed, every one with `reset`, and what the members of its workspace wrote. */
type Frame =
  | {
      type: typeof LIVE_CURSORS_FRAME;
      payload: { reset?: true; cursors: LiveCursor[]; gone: string[] };
    }
  | {
      type: typeof LIVE_FEEDBACK_FRAME;
      payload: {
        conversations: StagingConversation[];
        feedback: FeedbackView[];
        /** When the staging read what the frame holds, ISO 8601: a word its member wrote later may be missing from it. */
        readAt: string;
      };
    };

/**
 * The tabs that follow a mockup of the staging live on this server, and what
 * they receive: the cursors of the other members of their workspace who look
 * at the same version, and what those members write, as a reload reads it.
 * The servers of a staging tell each other through the realtime broker, so
 * members on two servers see each other with Redis. A tab's feed sends
 * nothing once its session is gone or its member lost the permission, which
 * it checks each time the member's roles, membership or sign-in change, and
 * every {@link ACCESS_CHECK_MS}.
 */
export class LiveStudio {
  private readonly viewers = new Map<string, Viewer>();
  private readonly onMockup = new Map<
    MockupName,
    { viewers: Set<Viewer>; stop: Unsubscribe }
  >();
  private readonly reads = new Map<
    string,
    { timer?: NodeJS.Timeout; chain: Promise<void> }
  >();

  constructor(private readonly mockupsDir: string) {}

  /**
   * Adds the tab of `join` to the viewers of its mockup, in place of the one
   * its session had there, and sends it every cursor it shows and what the
   * members of its workspace wrote.
   *
   * @returns Makes the viewer leave, which the end of its feed calls
   */
  join(join: LiveJoin): () => void {
    const key = `${join.sessionId}\0${join.name}`;
    this.viewers.get(key)?.end();
    const viewer: Viewer = {
      ...join,
      id: cursorIdOf(join.sessionId),
      isGone: false,
      moved: new Map(),
      resets: 0,
      isResetting: false,
      passedAt: 0,
      hasCursor: false,
    };
    this.viewers.set(key, viewer);
    const mockup = this.onMockup.get(join.name) ?? this.follow(join.name);
    this.onMockup.set(join.name, mockup);
    mockup.viewers.add(viewer);
    viewer.stopChecks = this.watchAccess(viewer, join.holdsAccess);
    fireAndForget(this.sendCursors(viewer), "studio live cursors");
    this.read(viewer.name, viewer.tenant, viewer);
    return () => this.leave(key, viewer);
  }

  /**
   * Passes on where the tab of `sessionId` points on `name`, to the other
   * members of its workspace who look at the same version, at most once in
   * {@link CURSOR_PACE_MS}. A change of version sends the tab the cursors of
   * its new version. Answers false when the tab does not follow `name` here.
   */
  move(sessionId: string, name: MockupName, place: CursorPlace): boolean {
    const viewer = this.viewers.get(`${sessionId}\0${name}`);
    if (!viewer) return false;
    if (place.version !== viewer.version) {
      viewer.version = place.version;
      fireAndForget(this.sendCursors(viewer), "studio live cursors");
    }
    viewer.place = place;
    const wait = viewer.passedAt + CURSOR_PACE_MS - Date.now();
    if (wait <= 0) this.pass(viewer);
    else viewer.pace ??= setTimeout(() => this.pass(viewer), wait);
    return true;
  }

  /** Ends the feed of every tab that follows a mockup here. */
  close(): void {
    for (const viewer of this.viewers.values()) viewer.end();
    for (const { timer } of this.reads.values()) clearTimeout(timer);
    this.reads.clear();
  }

  /** Starts hearing what the servers tell about `name`, and catches its viewers up once the broker receives again after a gap. */
  private follow(name: MockupName) {
    const stops = [
      subscribeRealtime(topicOf(name), (event) => this.hear(name, event)),
      subscribeRealtime(REALTIME_RESUMED_TOPIC, () => this.catchUp(name)),
    ];
    return {
      viewers: new Set<Viewer>(),
      stop: () => {
        for (const stop of stops) stop();
      },
    };
  }

  /** Sends every viewer of `name` every cursor and what its workspace wrote, which the broker may have missed while it did not receive. */
  private catchUp(name: MockupName): void {
    const viewers = [...(this.onMockup.get(name)?.viewers ?? [])];
    for (const tenant of new Set(viewers.map((viewer) => viewer.tenant))) {
      this.read(name, tenant);
    }
    for (const viewer of viewers) {
      fireAndForget(this.sendCursors(viewer), "studio live cursors");
    }
  }

  private leave(key: string, viewer: Viewer): void {
    if (viewer.isGone) return;
    viewer.isGone = true;
    if (this.viewers.get(key) === viewer) this.viewers.delete(key);
    clearTimeout(viewer.frame);
    clearTimeout(viewer.pace);
    viewer.stopChecks?.();
    const mockup = this.onMockup.get(viewer.name);
    mockup?.viewers.delete(viewer);
    if (mockup?.viewers.size === 0) {
      mockup.stop();
      this.onMockup.delete(viewer.name);
    }
    if (!viewer.hasCursor) return;
    fireAndForget(
      dropCursor(viewer.name, viewer.id).then(() =>
        this.tell(viewer, { type: GONE_EVENT, payload: { id: viewer.id } }),
      ),
      "studio live cursor end",
    );
  }

  /** Sends `frame` on the feed of `viewer`, unless its session is gone, which ends the feed. */
  private send(viewer: Viewer, { type, payload }: Frame): void {
    if (viewer.isGone) return;
    if (!getSessionInfo(viewer.sessionId)) {
      viewer.end();
      return;
    }
    viewer.send(type, { ...payload });
  }

  private tell(
    { name, tenant, user }: Viewer,
    event:
      | { type: typeof CURSOR_EVENT; payload: LiveCursor }
      | { type: typeof GONE_EVENT; payload: z.infer<typeof goneSchema> },
  ): Promise<void> {
    return getRealtimeBroker().publish({
      topic: topicOf(name),
      type: event.type,
      payload: { ...event.payload },
      tenantId: tenant,
      actorId: user,
      ts: Date.now(),
    });
  }

  private pass(viewer: Viewer): void {
    clearTimeout(viewer.pace);
    viewer.pace = undefined;
    const { place } = viewer;
    if (!place || viewer.isGone) return;
    viewer.place = undefined;
    const at = Date.now();
    viewer.passedAt = at;
    viewer.hasCursor = true;
    const cursor: LiveCursor = {
      ...place,
      id: viewer.id,
      name: viewer.displayName,
    };
    fireAndForget(
      keepCursor(viewer.name, {
        tenant: viewer.tenant,
        user: viewer.user,
        at,
        cursor,
      }).then(() => this.tell(viewer, { type: CURSOR_EVENT, payload: cursor })),
      "studio live cursor",
    );
  }

  /** What a server tells about `name`: a cursor moved or gone reaches the viewers of its workspace, a write makes them read again. */
  private hear(name: MockupName, event: RealtimeEvent): void {
    const tenant = event.tenantId;
    if (tenant === undefined) return;
    if (event.type === FEEDBACK_EVENT) {
      this.settle(name, tenant);
      return;
    }
    const cursor =
      event.type === CURSOR_EVENT
        ? liveCursorSchema.safeParse(event.payload).data
        : undefined;
    const id =
      cursor?.id ??
      (event.type === GONE_EVENT
        ? goneSchema.safeParse(event.payload).data?.id
        : undefined);
    if (id === undefined) return;
    for (const viewer of this.onMockup.get(name)?.viewers ?? []) {
      if (viewer.tenant !== tenant || viewer.user === event.actorId) continue;
      viewer.moved.set(id, cursor ?? null);
      if (viewer.isResetting) continue;
      viewer.frame ??= setTimeout(() => this.sendMoved(viewer), FRAME_MS);
    }
  }

  /** Sends `viewer` the cursors that moved since its last frame: those on the version it shows, and the others as gone. */
  private sendMoved(viewer: Viewer): void {
    viewer.frame = undefined;
    const moved = [...viewer.moved];
    viewer.moved.clear();
    const isShown = (cursor: LiveCursor | null): cursor is LiveCursor =>
      cursor?.version === viewer.version;
    this.send(viewer, {
      type: LIVE_CURSORS_FRAME,
      payload: {
        cursors: moved.flatMap(([, cursor]) => (isShown(cursor) ? cursor : [])),
        gone: moved.flatMap(([id, cursor]) => (isShown(cursor) ? [] : id)),
      },
    });
  }

  /**
   * Sends `viewer` every cursor of the other members of its workspace on the
   * version it shows: those the shared store keeps, then those that moved
   * while it was read, so no frame brings an older place after it.
   */
  private async sendCursors(viewer: Viewer): Promise<void> {
    viewer.resets += 1;
    const reset = viewer.resets;
    viewer.isResetting = true;
    clearTimeout(viewer.frame);
    viewer.frame = undefined;
    const kept = await cursorsOn(viewer.name, Date.now());
    if (reset !== viewer.resets) return;
    viewer.isResetting = false;
    const shown = new Map(
      kept.flatMap(({ tenant, user, cursor }) =>
        tenant === viewer.tenant && user !== viewer.user
          ? [[cursor.id, cursor] as const]
          : [],
      ),
    );
    for (const [id, cursor] of viewer.moved) {
      if (cursor) shown.set(id, cursor);
      else shown.delete(id);
    }
    viewer.moved.clear();
    this.send(viewer, {
      type: LIVE_CURSORS_FRAME,
      payload: {
        reset: true,
        cursors: [...shown.values()].filter(
          ({ version }) => version === viewer.version,
        ),
        gone: [],
      },
    });
  }

  /** Reads again what the members of `tenant` wrote on `name` once their writes settled. */
  private settle(name: MockupName, tenant: string): void {
    const state = this.readsOf(name, tenant);
    state.timer ??= setTimeout(() => {
      state.timer = undefined;
      this.read(name, tenant);
    }, FEEDBACK_SETTLE_MS);
  }

  private readsOf(name: MockupName, tenant: string) {
    const key = `${name}\0${tenant}`;
    const state = this.reads.get(key) ?? { chain: Promise.resolve() };
    this.reads.set(key, state);
    return state;
  }

  /** Sends `only`, or every viewer of `tenant` on `name`, what its members wrote, one read after the other so a frame never brings older words than the one before it. */
  private read(name: MockupName, tenant: string, only?: Viewer): void {
    const state = this.readsOf(name, tenant);
    state.chain = state.chain
      .then(() => this.sendFeedback(name, tenant, only))
      .catch((error: unknown) =>
        Logging.Warn(
          `[DMS] mockup "${name}": what the members wrote could not be sent live`,
          error,
        ),
      );
  }

  private async sendFeedback(
    name: MockupName,
    tenant: string,
    only?: Viewer,
  ): Promise<void> {
    const targets = () =>
      only
        ? [only]
        : [...(this.onMockup.get(name)?.viewers ?? [])].filter(
            (viewer) => viewer.tenant === tenant,
          );
    if (targets().every(({ isGone }) => isGone)) return;
    const readAt = new Date().toISOString();
    const rows = await rowsOf(tenant, name);
    const read = await readStagingFile(this.mockupsDir, name, {
      tenant,
      rows,
    });
    if (!read) return;
    const feedbackOf = await feedbackReader({ rows, held: read.held });
    for (const viewer of targets()) {
      this.send(viewer, {
        type: LIVE_FEEDBACK_FRAME,
        payload: {
          conversations: read.file.conversations,
          feedback: feedbackOf(viewer.user),
          readAt,
        },
      });
    }
  }

  /** Ends the feed of `viewer` once its member no longer holds the access it was opened with. */
  private watchAccess(
    viewer: Viewer,
    holdsAccess: () => Promise<boolean>,
  ): Unsubscribe {
    const check = () =>
      fireAndForget(
        holdsAccess().then((holds) => {
          if (!holds) viewer.end();
        }),
        "studio live access check",
      );
    const stops = [
      buildSignInTopic(viewer.user),
      buildMemberMenuTopic(viewer.tenant, viewer.user),
      buildMenuTopic(viewer.tenant),
      MENU_BROADCAST_TOPIC,
    ].map((topic) => subscribeRealtime(topic, check));
    const timer = setInterval(check, ACCESS_CHECK_MS);
    timer.unref();
    check();
    return () => {
      for (const stop of stops) stop();
      clearInterval(timer);
    };
  }
}

/** Tells the members of `tenant` who follow `name` live, on every server, that its members wrote on it. */
export function tellLive({
  tenant,
  name,
}: {
  tenant: string;
  name: MockupName;
}): void {
  fireAndForget(
    getRealtimeBroker().publish({
      topic: topicOf(name),
      type: FEEDBACK_EVENT,
      tenantId: tenant,
      ts: Date.now(),
    }),
    "studio live write",
  );
}
