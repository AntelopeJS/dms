import { computed, type Ref, ref } from "vue";
import { groupBy } from "../../utils/groupBy";
import type { CustomerFileData, CustomerPage } from "../customerFile";
import { countedComments } from "../customerMail";
import type { PinPlace } from "./CustomerPageView";
import { useKeptComments } from "./useKeptComments";

/** The comments of the file, numbered, the one being written or read, and whether their list is open: at first when the team replied to earlier ones. */
export function useComments(
  file: CustomerFileData,
  page: Readonly<Ref<CustomerPage | undefined>>,
  open: (page: string) => void,
) {
  const kept = useKeptComments(file);
  const current = ref<string>();
  const isListOpen = ref(file.conversations.length > 0);
  return {
    kept,
    current,
    isListOpen,
    numbered: computed(() =>
      kept.comments.value.map((comment, at) => ({
        ...comment,
        number: at + 1,
      })),
    ),
    /** How many comments each page or state has, by its id. */
    counts: computed(
      () =>
        new Map(
          [...groupBy(kept.comments.value, (comment) => comment.page)].map(
            ([id, comments]) => [id, comments.length],
          ),
        ),
    ),
    heading: computed(() =>
      countedComments(
        file,
        kept.comments.value.length + kept.answers.value.length,
      ),
    ),
    pin: (place: PinPlace): void => {
      const id = page.value?.id;
      if (id === undefined) return;
      isListOpen.value = true;
      current.value = kept.add({ page: id, ...place });
    },
    pick: (id: string): void => {
      const comment = kept.comments.value.find((entry) => entry.id === id);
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
