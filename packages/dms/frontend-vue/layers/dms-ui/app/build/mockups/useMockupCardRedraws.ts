import {
  computed,
  onMounted,
  onScopeDispose,
  ref,
  shallowReactive,
  shallowRef,
  watch,
  type Ref,
} from "vue";
import type { MockupSummary } from "../utils/mockup";
import {
  type CardImageState,
  isCardImageStale,
} from "../utils/mockupCardImage";
import type { SketchScheme } from "../utils/sketch";

/** How many card images are redrawn at once: each is a live frame of the app, which boots and draws a page. */
export const MAX_CARD_REDRAWS = 2;

/** One redraw of a card's image: the mockup, and the scheme and locale of the dashboard it is drawn for. */
export interface CardRedraw {
  /** Tells this redraw from another of the same mockup, so a frame is never reused for the next. */
  id: number;
  name: string;
  scheme: SketchScheme;
  locale: string;
  /** When the mockup's spec last changed, as the list said when the redraw began. */
  updatedAt: string;
}

/** What a redraw came to: an image the server stored, or none, the old one deleted. */
export type CardRedrawOutcome = "drawn" | "failed";

/** What the list that runs the redraws reads and does. */
export interface CardRedrawOptions {
  /** The mockups the list shows. */
  mockups: Readonly<Ref<readonly MockupSummary[]>>;
  /** The scheme the dashboard is in, which the cards show an image of. */
  scheme: Readonly<Ref<SketchScheme>>;
  /** The dashboard's language, which an image is drawn in. */
  locale: Readonly<Ref<string>>;
  /** Reads the list again, so a card shows the image a redraw stored. */
  refresh: () => Promise<void> | void;
}

/**
 * The redraws that gave no current image this session, by mockup, scheme,
 * locale and the spec's last change: a card is not redrawn again for the same
 * ones, so a redraw that fails, or stores an image the server still judges
 * stale, never loops. A mockup whose spec changed since earns another try.
 */
const unproductive = shallowReactive(new Set<string>());

function attemptKey({
  name,
  scheme,
  locale,
  updatedAt,
}: Omit<CardRedraw, "id">): string {
  return JSON.stringify([name, scheme, locale, updatedAt]);
}

/**
 * The redraw of the card images that are out of date, which the Mockups list
 * runs in the background: a card is stale for the dashboard's scheme and
 * locale while {@link isCardImageStale} says so, and each stale card is
 * redrawn once, {@link MAX_CARD_REDRAWS} at a time, in the list's order, once
 * the list is mounted, since a frame draws in a browser only. A
 * redraw is {@link CardRedraw}: the list mounts a frame for each entry of
 * `running` and calls `finish` when it ends, which reads the list again and
 * lets the next stale card begin. A card whose redraw ended with no current
 * image reads `failed`, and is redrawn no more this session. The scope's end
 * cancels what is queued, and the list unmounts the frames of what runs.
 */
export function useMockupCardRedraws(options: CardRedrawOptions) {
  const running = shallowRef<readonly CardRedraw[]>([]);
  const isMounted = ref(false);
  let isStopped = false;
  let issued = 0;

  const wanted = computed(() =>
    isMounted.value
      ? options.mockups.value
          .filter((mockup) =>
            isCardImageStale(
              mockup,
              options.scheme.value,
              options.locale.value,
            ),
          )
          .map((mockup) => ({
            name: mockup.name,
            scheme: options.scheme.value,
            locale: options.locale.value,
            updatedAt: mockup.updatedAt,
          }))
          .filter((redraw) => !unproductive.has(attemptKey(redraw)))
      : [],
  );

  function begin(): void {
    const room = MAX_CARD_REDRAWS - running.value.length;
    if (isStopped || room <= 0) return;
    const busy = new Set(running.value.map(({ name }) => name));
    const next = wanted.value
      .filter(({ name }) => !busy.has(name))
      .slice(0, room)
      .map((redraw): CardRedraw => ({ ...redraw, id: (issued += 1) }));
    if (next.length > 0) running.value = [...running.value, ...next];
  }
  watch([wanted, running], begin, { immediate: true });
  onMounted(() => {
    isMounted.value = true;
  });
  onScopeDispose(() => {
    isStopped = true;
  });

  async function finish(
    redraw: CardRedraw,
    outcome: CardRedrawOutcome,
  ): Promise<void> {
    await Promise.resolve(options.refresh()).catch(() => undefined);
    if (isStopped) return;
    const listed = options.mockups.value.find(
      ({ name }) => name === redraw.name,
    );
    const isCurrent =
      outcome === "drawn" &&
      (!listed || !isCardImageStale(listed, redraw.scheme, redraw.locale));
    if (!isCurrent) unproductive.add(attemptKey(redraw));
    running.value = running.value.filter((entry) => entry !== redraw);
  }

  return {
    /** The redraws in progress, which the list mounts a frame each of. */
    running,
    /** Ends `redraw` with `outcome`, once the list has been read again. */
    finish,
    /** Where the card of `mockup` stands. */
    stateOf(mockup: MockupSummary): CardImageState {
      if (running.value.some(({ name }) => name === mockup.name)) {
        return "drawing";
      }
      const { scheme, locale } = options;
      if (!isCardImageStale(mockup, scheme.value, locale.value)) return "fresh";
      const redraw = {
        name: mockup.name,
        scheme: scheme.value,
        locale: locale.value,
        updatedAt: mockup.updatedAt,
      };
      return unproductive.has(attemptKey(redraw)) ? "failed" : "stale";
    },
  };
}

/** Forgets every redraw that gave no current image, so the cards are redrawn as in a new session. */
export function forgetUnproductiveRedraws(): void {
  unproductive.clear();
}
