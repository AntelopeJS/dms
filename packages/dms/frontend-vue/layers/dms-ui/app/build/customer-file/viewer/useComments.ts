import { computed, type Ref, ref } from "vue";
import { groupBy } from "../../utils/groupBy";
import {
  type CustomerFileData,
  type CustomerPage,
  fillText,
} from "../customerFile";
import { countedComments } from "../customerMail";
import type { NumberedComment, PinPlace } from "./CustomerPageView";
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
    pin: (place: PinPlace): void => {
      const id = page.value?.id;
      if (id === undefined) return;
      isListOpen.value = true;
      current.value = kept.add({ page: id, ...place });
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
