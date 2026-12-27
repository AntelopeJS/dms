import { isNumber, isFunction } from "#dms-core/app/utils/type-check";

import {
  computed,
  getCurrentScope,
  onScopeDispose,
  ref,
  shallowRef,
  watch,
} from "vue";
import type { CalendarOccurrence } from "./calendarModel";
import type {
  CalendarDragController,
  CalendarDragPreview,
  CalendarDropSurface,
  CalendarDropTarget,
} from "./calendarDragModel";
import { placeDrag } from "./calendarDragMath";
import type {
  CalendarCreateDrag,
  CalendarDragSource,
  CalendarOccurrenceDrag,
} from "./calendarDragBasics";
import {
  edgeSpeed,
  hitSurface,
  surfaceScroller,
  surfaceViewport,
} from "./calendarDragDom";
import {
  buildPreview,
  isDropAllowed,
  samePreview,
  viewDragConfig,
  viewNudgeContext,
} from "./calendarDragPreview";
import type { CalendarDragDeps } from "./calendarDragPreview";
import { keyStep, nudgeSource, nudgeTarget } from "./calendarDragKeys";
import { CalendarDropCommitter } from "./calendarDragCommit";

export type { CalendarDragDeps } from "./calendarDragPreview";

/** Pixels the pointer travels before a press becomes a drag. */
export const DRAG_THRESHOLD = 4;
/** A touch drags after this hold; moving sooner scrolls. */
export const LONG_PRESS_MS = 250;
const FRAME_MS = 16;

interface DragSession {
  source: CalendarDragSource;
  title: string;
  pointerId: number;
  isTouch: boolean;
  startX: number;
  startY: number;
  x: number;
  y: number;
  isStarted: boolean;
  captureEl: Element | null;
  timer?: ReturnType<typeof setTimeout>;
  surface: CalendarDropSurface | null;
}

type FrameHandle = number | ReturnType<typeof setTimeout>;

/**
 * Read through `globalThis`: a bare `requestAnimationFrame` or
 * `cancelAnimationFrame` throws a ReferenceError on the server, where the
 * server render stops this scope.
 */
const raf = (callback: () => void): FrameHandle =>
  isFunction(globalThis.requestAnimationFrame)
    ? globalThis.requestAnimationFrame(callback)
    : setTimeout(callback, FRAME_MS);

const cancelRaf = (handle: FrameHandle): void => {
  if (isNumber(handle) && isFunction(globalThis.cancelAnimationFrame))
    globalThis.cancelAnimationFrame(handle);
  else clearTimeout(handle);
};

const focusedChipKey = (): string | undefined =>
  document.activeElement instanceof HTMLElement
    ? document.activeElement.dataset.calendarOccurrence
    : undefined;

const occurrenceKeyOf = (source: CalendarDragSource): string | null =>
  source.kind === "create" ? null : source.occurrence.key;

const WINDOW_LISTENERS = ["pointermove", "pointerup", "pointercancel"] as const;

class CalendarDragEngine {
  readonly preview = shallowRef<CalendarDragPreview | null>(null);
  readonly isActive = ref(false);
  readonly draggingKey = ref<string | null>(null);
  readonly refocusKey = ref<string | null>(null);
  readonly announcement = ref("");
  private readonly surfaces: CalendarDropSurface[] = [];
  private readonly committer: CalendarDropCommitter;
  private session: DragSession | null = null;
  private frame: FrameHandle = 0;
  private scrollFrame: FrameHandle = 0;
  private bodySelect = "";

  constructor(private readonly deps: CalendarDragDeps) {
    this.committer = new CalendarDropCommitter(
      deps,
      (message) => {
        this.announcement.value = message;
      },
      {
        now: (key) => {
          this.refocusKey.value = key;
        },
        settled: (key) => this.refocusSettled(key),
      },
    );
  }

  private computePreview(current: DragSession): CalendarDragPreview | null {
    const hit = hitSurface(this.surfaces, current.x, current.y);
    if (!hit) return null;
    current.surface = hit.surface;
    if (!isDropAllowed(this.deps, current.source, hit.target)) return null;
    return buildPreview(this.deps, current.source, hit.target);
  }

  private updatePreview(): void {
    if (!this.session?.isStarted) return;
    const next = this.computePreview(this.session);
    if (!samePreview(this.preview.value, next)) this.preview.value = next;
  }

  private readonly autoScroll = (): void => {
    this.scrollFrame = 0;
    const current = this.session;
    if (!current?.isStarted || !current.surface) return;
    const scroller = surfaceScroller(current.surface);
    if (!scroller) return;
    const rect = surfaceViewport(current.surface, scroller);
    const dx = edgeSpeed(current.x, rect.left, rect.right);
    const dy = edgeSpeed(current.y, rect.top, rect.bottom);
    if (!dx && !dy) return;
    scroller.scrollLeft += dx;
    scroller.scrollTop += dy;
    this.updatePreview();
    this.scrollFrame = raf(this.autoScroll);
  };

  private readonly activate = (): void => {
    const current = this.session;
    if (!current) return;
    current.isStarted = true;
    this.isActive.value = true;
    this.draggingKey.value = occurrenceKeyOf(current.source);
    try {
      current.captureEl?.setPointerCapture?.(current.pointerId);
    } catch {
      current.captureEl = null;
    }
    this.bodySelect = document.body.style.userSelect;
    document.body.style.userSelect = "none";
    document.body.dataset.calendarDragging = "";
    this.committer.say("started", { title: current.title });
    this.updatePreview();
  };

  private listen(isOn: boolean): void {
    if (isOn) {
      for (const type of WINDOW_LISTENERS)
        window.addEventListener(type, this.onPointer);
      window.addEventListener("keydown", this.onKey, true);
      window.addEventListener("contextmenu", this.onContextMenu, true);
      window.addEventListener("blur", this.cancel);
      window.addEventListener("touchmove", this.onTouchMove, {
        passive: false,
      });
      return;
    }
    for (const type of WINDOW_LISTENERS)
      window.removeEventListener(type, this.onPointer);
    window.removeEventListener("keydown", this.onKey, true);
    window.removeEventListener("contextmenu", this.onContextMenu, true);
    window.removeEventListener("blur", this.cancel);
    window.removeEventListener("touchmove", this.onTouchMove);
  }

  readonly teardown = (): void => {
    const current = this.session;
    this.session = null;
    if (current?.timer) clearTimeout(current.timer);
    cancelRaf(this.frame);
    if (this.scrollFrame) cancelRaf(this.scrollFrame);
    this.scrollFrame = 0;
    if (current) this.listen(false);
    if (current?.isStarted) {
      document.body.style.userSelect = this.bodySelect;
      delete document.body.dataset.calendarDragging;
      if (current.captureEl?.hasPointerCapture?.(current.pointerId))
        current.captureEl.releasePointerCapture(current.pointerId);
    }
    this.preview.value = null;
    this.isActive.value = false;
    this.draggingKey.value = null;
  };

  private swallowNextClick(): void {
    const stop = (event: Event) => {
      event.stopPropagation();
      event.preventDefault();
    };
    window.addEventListener("click", stop, { capture: true, once: true });
    setTimeout(
      () => window.removeEventListener("click", stop, { capture: true }),
      0,
    );
  }

  /** Swallows the click of a button still held; a new press ends the wait, for a release the page never saw. */
  private swallowClickOfRelease(): void {
    const stop = () => {
      window.removeEventListener("pointerup", release, true);
      window.removeEventListener("pointerdown", stop, true);
    };
    const release = () => {
      stop();
      this.swallowNextClick();
    };
    window.addEventListener("pointerup", release, true);
    window.addEventListener("pointerdown", stop, true);
  }

  private move(current: DragSession, event: PointerEvent): void {
    if (event.pointerType === "mouse" && event.buttons === 0) {
      this.cancel();
      return;
    }
    const moved = Math.hypot(
      current.x - current.startX,
      current.y - current.startY,
    );
    if (!current.isStarted) {
      if (current.isTouch) {
        if (moved > DRAG_THRESHOLD) this.teardown();
      } else if (moved >= DRAG_THRESHOLD) this.activate();
      return;
    }
    event.preventDefault();
    cancelRaf(this.frame);
    this.frame = raf(() => this.updatePreview());
    if (!this.scrollFrame) this.scrollFrame = raf(this.autoScroll);
  }

  private up(current: DragSession): void {
    if (!current.isStarted) {
      this.teardown();
      return;
    }
    this.updatePreview();
    const dropped = this.preview.value;
    this.teardown();
    this.swallowNextClick();
    this.committer.drop(
      current.source,
      current.title,
      dropped,
      focusedChipKey() === occurrenceKeyOf(current.source),
    );
  }

  private readonly onPointer = (event: PointerEvent): void => {
    const current = this.session;
    if (!current || event.pointerId !== current.pointerId) return;
    if (event.type === "pointercancel") {
      this.teardown();
      return;
    }
    current.x = event.clientX;
    current.y = event.clientY;
    if (event.type === "pointerup") this.up(current);
    else this.move(current, event);
  };

  private readonly onKey = (event: KeyboardEvent): void => {
    const current = this.session;
    if (!current) return;
    if (event.key !== "Escape" || event.type !== "keydown") return;
    event.preventDefault();
    event.stopPropagation();
    this.cancel();
  };

  private readonly onTouchMove = (event: TouchEvent): void => {
    if (this.session?.isStarted && event.cancelable) event.preventDefault();
  };

  private readonly onContextMenu = (event: Event): void => {
    if (this.session?.isTouch) event.preventDefault();
  };

  begin(
    event: PointerEvent,
    source:
      | Omit<CalendarOccurrenceDrag, "origin">
      | Omit<CalendarCreateDrag, "origin">,
    title: string,
    origin: CalendarDropTarget | undefined,
  ): void {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    if (this.session) this.teardown();
    const isTouch = event.pointerType === "touch";
    const resolved =
      origin ??
      hitSurface(this.surfaces, event.clientX, event.clientY)?.target ??
      null;
    this.session = {
      source: { ...source, origin: resolved },
      title,
      pointerId: event.pointerId,
      isTouch,
      startX: event.clientX,
      startY: event.clientY,
      x: event.clientX,
      y: event.clientY,
      isStarted: false,
      captureEl: event.target instanceof Element ? event.target : null,
      surface: null,
    };
    if (isTouch) this.session.timer = setTimeout(this.activate, LONG_PRESS_MS);
    this.listen(true);
  }

  readonly cancel = (): void => {
    if (!this.session) return;
    const wasStarted = this.session.isStarted;
    this.teardown();
    if (!wasStarted) return;
    this.swallowClickOfRelease();
    this.committer.say("cancelled");
  };

  nudge(event: KeyboardEvent, occurrence: CalendarOccurrence): boolean {
    const step = keyStep(event);
    if (!step) return false;
    const isResize = event.shiftKey && step.snaps !== 0;
    if (occurrence.allDay && step.snaps !== 0) return false;
    if (!(isResize ? occurrence.canResize : occurrence.canMove)) return false;
    const context = viewNudgeContext(this.deps);
    const source = nudgeSource(occurrence, isResize);
    const target = nudgeTarget(occurrence, step, isResize, context);
    const placement = placeDrag(source, target, viewDragConfig(this.deps));
    this.committer.drop(
      source,
      occurrence.event.title,
      { ...placement, kind: source.kind },
      true,
    );
    return true;
  }

  refocusSettled(key: string): void {
    this.refocusKey.value = focusedChipKey() === key ? null : key;
  }

  registerSurface(surface: CalendarDropSurface): () => void {
    this.surfaces.push(surface);
    return () => {
      const index = this.surfaces.indexOf(surface);
      if (index !== -1) this.surfaces.splice(index, 1);
    };
  }
}

/** The drag engine of a Calendar: what fills `ctx.drag`. */
export function useCalendarDrag(
  deps: CalendarDragDeps,
): CalendarDragController {
  const engine = new CalendarDragEngine(deps);
  if (getCurrentScope()) onScopeDispose(engine.teardown);
  watch(
    () => [deps.view.value.id, deps.range.value.from, deps.range.value.to],
    () => {
      engine.refocusKey.value = null;
    },
  );
  const options = () => deps.options.value;
  return {
    preview: engine.preview,
    active: computed(() => engine.isActive.value),
    registerSurface: (surface) => engine.registerSurface(surface),
    startOccurrence(event, occurrence, kind, resourceId) {
      if (!(kind === "move" ? occurrence.canMove : occurrence.canResize))
        return;
      event.stopPropagation();
      engine.begin(
        event,
        { kind, occurrence, ...(resourceId !== undefined && { resourceId }) },
        occurrence.event.title,
        undefined,
      );
    },
    startEmpty(event, target) {
      if (!options().canCreate || options().createTrigger !== "drag") return;
      if (
        target.resourceId !== undefined &&
        !deps.isResourceEditable(target.resourceId)
      )
        return;
      engine.begin(event, { kind: "create" }, "", target);
    },
    cancel: engine.cancel,
    nudge: (event, occurrence) => engine.nudge(event, occurrence),
    announcement: engine.announcement,
    draggingKey: computed(() => engine.draggingKey.value),
    refocusKey: engine.refocusKey,
  };
}
