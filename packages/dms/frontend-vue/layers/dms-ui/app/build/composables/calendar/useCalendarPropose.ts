import { onMounted, onScopeDispose, watch } from "vue";
import type { BlockText } from "#dms-core/app/types/composed-text";
import type {
  CalendarProposal,
  CalendarPropose,
} from "../../../types/calendar.generated";
import { detach } from "../detach";
import { resolveUrlVariables } from "../../utils/urlVariables";
import type { CalendarFormDefaults } from "./calendarForm";
import type {
  CalendarDayKey,
  CalendarPlacement,
  CalendarOptions,
} from "./calendarModel";
import {
  parseProposal,
  type CalendarBooking,
  proposalQuery,
  queryWithoutProposal,
} from "./calendarPropose";
import { zonedDayKey } from "./calendarTime";
import { firstValue } from "./calendarUrlState";

/** What booking mode acts on. */
export interface CalendarProposeSetup {
  raw: CalendarOptions;
  routeParams: () => Record<string, string> | undefined;
  timeZone: () => string;
  /** Whether events can be created: without it, a proposal opens nothing. */
  canCreate: () => boolean;
  goTo: (day: CalendarDayKey) => void;
  /**
   * Opens the form of a new event on a placement, starting with `prefill`.
   * Returns whether the form opened: it does not where events cannot be
   * created.
   */
  openNew: (
    placement: CalendarPlacement,
    prefill: CalendarFormDefaults,
  ) => boolean;
  text: (value: BlockText | undefined) => string;
}

const FAILED_KEY = "dms.calendar.propose.failed";

/**
 * Booking mode (`propose`): once the calendar is mounted, and each time a link
 * on the same page puts the key of `propose.param` in the page's query, the
 * key leaves the query at once (a reload books nothing, and the same link
 * works again), then the proposal route is read and the form of a new event
 * opens on the slot it answers. Without `propose` it does nothing.
 */
export function useCalendarPropose(setup: CalendarProposeSetup): void {
  const { propose } = setup.raw;
  if (propose) useBookingMode(setup, propose);
}

function useBookingMode(
  setup: CalendarProposeSetup,
  propose: CalendarPropose,
): void {
  const route = useDmsRoute();
  const router = useDmsRouter();
  const toast = useToast();
  const { $authFetch } = useAuthFetch();
  const { presentError } = useApiErrorPresenter();
  let latest = 0;
  let isGone = false;
  const isCurrent = (ticket: number) => !isGone && ticket === latest;

  async function read(value: string): Promise<CalendarBooking> {
    const url = resolveUrlVariables(propose.url, {
      routeParams: setup.routeParams(),
      routeQuery: route.query,
    });
    if (!url)
      throw new Error("The proposal route holds a token with no value.");
    const proposal = await $authFetch<CalendarProposal>(url, {
      query: proposalQuery(propose.param, value, setup.timeZone()),
    });
    const booking = parseProposal(proposal);
    if (!booking) throw new Error("The proposal is not a slot to book.");
    return booking;
  }

  async function book(value: string): Promise<void> {
    const ticket = ++latest;
    detach(
      router.replace({
        query: queryWithoutProposal(route.query, propose.param),
      }),
    );
    if (!setup.canCreate()) return;
    const booking = await read(value).catch((error: unknown) => {
      if (isCurrent(ticket)) presentError(error, { fallbackKey: FAILED_KEY });
      return null;
    });
    if (!booking || !isCurrent(ticket)) return;
    const { placement, prefill, message } = booking;
    setup.goTo(zonedDayKey(placement.start, setup.timeZone()));
    if (setup.openNew(placement, prefill) && message !== undefined)
      toast.add({
        title: setup.text(message),
        color: "info",
        icon: "i-ph-info",
      });
  }

  onMounted(() => {
    watch(
      () => firstValue(route.query, propose.param) || undefined,
      (value) => {
        if (value) detach(book(value));
      },
      { immediate: true },
    );
  });
  onScopeDispose(() => {
    isGone = true;
  });
}
