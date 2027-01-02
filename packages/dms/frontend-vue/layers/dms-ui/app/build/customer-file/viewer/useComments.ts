import { computed, type Ref, ref } from "vue";
import { groupBy } from "../../utils/groupBy";
import {
  type CustomerFileData,
  type CustomerPage,
  fillText,
} from "../customerFile";
import { countedComments } from "../customerMail";
import type { NumberedComment } from "./CustomerPageView";
import type { PagePoint } from "./pagePoint";
import type { CustomerLive } from "../customerLive";
import { useKeptComments } from "./useKeptComments";

/** The widths at which the viewer lays itself out for a phone, as its stylesheet does. */
const PHONE = "(max-width: 48rem)";

/** The comments of the file, numbered, the one being written or read, whether their list is open, at first when the team replied to earlier ones and the screen is not a phone's, and how many replies it holds, in words. A file shown `live` on the staging Studio numbers the other members' comments first, read only, as `live` holds them each time it changes. */
export function useComments(
  file: CustomerFileData,
  page: Readonly<Ref<CustomerPage | undefined>>,
  open: (page: string) => void,
  live?: CustomerLive,
) {
  const kept = useKeptComments(file, live);
  const all = computed(() => [
    ...(live?.others.comments ?? []),
    ...kept.comments.value,
  ]);
  const current = ref<string>();
  const replied = file.conversations.length;
  const isListOpen = ref(
    replied > 0 && globalThis.matchMedia?.(PHONE).matches !== true,
  );
  return {
    kept,
    current,
    isListOpen,
    replies:
      replied > 0
        ? fillText(
            replied === 1 ? file.texts.replies_one : file.texts.replies_other,
            { count: replied },
          )
        : undefined,
    numbered: computed((): NumberedComment[] =>
      all.value.map((comment, at) => ({ ...comment, number: at + 1 })),
    ),
    /** How many comments each page or state has, by its id. */
    counts: computed(
      () =>
        new Map(
          [...groupBy(all.value, (comment) => comment.page)].map(
            ([id, comments]) => [id, comments.length],
          ),
        ),
    ),
    heading: computed(() =>
      countedComments(file, all.value.length + kept.answers.value.length),
    ),
    /** Places a comment at `point`, from the page open or from a canvas, and opens it in the list to write. */
    pin: (point: PagePoint): void => {
      isListOpen.value = true;
      current.value = kept.add(point);
    },
    /** Opens the comment `id` in the list, where the page it is on shows: its pin picked on a canvas. */
    show: (id: string): void => {
      isListOpen.value = true;
      current.value = id;
    },
    pick: (id: string): void => {
      const comment = all.value.find((entry) => entry.id === id);
      if (!comment) return;
      if (comment.page !== page.value?.id) open(comment.page);
      isListOpen.value = true;
      current.value = id;
    },
    settle: (id: string): void => {
      if (current.value === id) current.value = undefined;
      kept.settle(id);
    },
  };
}
