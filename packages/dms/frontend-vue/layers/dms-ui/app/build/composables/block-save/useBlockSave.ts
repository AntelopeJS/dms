import { h } from "vue";
import type { NamedValue } from "vue-i18n";
import { useComposedText } from "#dms-core/app/composables/translation/useComposedText";
import type {
  BlockSaveConfirm,
  BlockSaveResponse,
} from "../../../types/block-save.generated";
import { useConfirm } from "../../../composables/confirm/useConfirm";
import { useUnsavedChanges } from "../../../composables/unsaved-changes/useUnsavedChanges";
import BlockSaveReviewList from "../../components/block-save/BlockSaveReviewList.vue";
import { detach } from "../detach";
import { createSaveCore } from "./saveCore";
import type {
  BlockSaveLine,
  ConflictEdit,
  RefusedEdit,
  SaveCore,
  SaveCoreOptions,
  SaveEdit,
} from "./saveTypes";

const MS_PER_SECOND = 1000;
const DEFAULT_UNDO_SECONDS = 6;
const CONFLICT_TOAST_MS = 86_400_000;
const PREFIX = "dms.block_save";

/** What a block gives the save core and the words around it. */
export interface UseBlockSaveOptions<
  C,
  Current,
  R extends BlockSaveResponse<Current>,
> extends Omit<SaveCoreOptions<C, Current, R>, "confirm"> {
  /** How the toasts and the review name an edit. */
  describe: (edit: SaveEdit<C, Current>) => BlockSaveLine;
  /** The changes an Undo of a save writes; none: no Undo. */
  inverse?: (written: C[], response: Partial<R>) => C[];
  /** Seconds the Saved toast offers Undo. Default 6. 0: no Undo. */
  undoSeconds?: () => number | undefined;
  /** Lists the changes in a dialog before they are written. */
  review?: () => boolean;
  /** The Undo of the Saved toast went through, or not (refused, or the request failed). */
  onUndone?: (isUndone: boolean) => void;
  /** A form of the block shows this refusal under its field, so the refused toast leaves it out. Default: no form shows any, and every refusal is toasted. */
  isShownByForm?: (edit: RefusedEdit<C>) => boolean;
}

/** The save core of a block with its toasts, its review and its leave guard. */
export type UseBlockSave<C, Current = unknown> = SaveCore<C, Current> & {
  /** The save bar and Ctrl+S: nothing when nothing is sendable or a save runs; the review first when `review` is on. */
  requestSave: () => Promise<void>;
};

/** What the toasts need: the block's words and its core, once built. */
interface ToastSetup<C, Current, R extends BlockSaveResponse<Current>> {
  options: UseBlockSaveOptions<C, Current, R>;
  core: () => SaveCore<C, Current>;
}

/** The words of the save toasts, under `dms.block_save`. */
function useToastWords() {
  const { t } = useI18n();
  return {
    label: (key: string, params: NamedValue = {}) =>
      t(`${PREFIX}.${key}`, params),
    counted: (key: string, count: number) =>
      t(`${PREFIX}.${key}`, { count }, count),
  };
}

/** The question of a route, asked in the DMS's dialog. */
function useAskConfirm(): (question: BlockSaveConfirm) => Promise<boolean> {
  const { confirm } = useConfirm();
  const { processText } = useComposedText();
  const { t } = useI18n();
  return (question) =>
    confirm({
      title: processText(question.title),
      description:
        question.message === undefined
          ? undefined
          : processText(question.message),
      confirmLabel:
        question.confirmLabel === undefined
          ? t(`${PREFIX}.confirm`)
          : processText(question.confirmLabel),
      color: "warning",
      icon: "i-ph-question",
    });
}

/** The Saved toast, with Undo for `undoSeconds`. A message without Undo stays as long as the default. */
function useSavedToast<C, Current, R extends BlockSaveResponse<Current>>(
  setup: ToastSetup<C, Current, R>,
) {
  const toast = useToast();
  const { processText } = useComposedText();
  const { label, counted } = useToastWords();
  const { options } = setup;
  let plainToastId: string | number | null = null;

  async function undo(changes: C[]): Promise<void> {
    const isUndone = await setup.core().undo(changes);
    options.onUndone?.(isUndone);
    toast.add({
      title: label(isUndone ? "undone" : "undo_failed"),
      color: isUndone ? "neutral" : "error",
      icon: isUndone ? "i-ph-arrow-counter-clockwise" : "i-ph-warning-circle",
    });
  }

  return (written: C[], response: Partial<R>): void => {
    const message =
      response.message === undefined
        ? undefined
        : processText(response.message);
    const seconds = options.undoSeconds?.() ?? DEFAULT_UNDO_SECONDS;
    const inverses =
      seconds > 0 && options.inverse ? options.inverse(written, response) : [];
    if (!inverses.length && message === undefined) return;
    if (plainToastId !== null) toast.remove(plainToastId);
    let isUndoing = false;
    const { id } = toast.add({
      title: message ?? counted("saved_toast", written.length),
      color: "success",
      icon: "i-ph-check-circle",
      duration: response.messageStays
        ? 0
        : Math.max(seconds || DEFAULT_UNDO_SECONDS, 1) * MS_PER_SECOND,
      actions: inverses.length
        ? [
            {
              label: label("undo"),
              icon: "i-ph-arrow-counter-clockwise",
              color: "neutral",
              variant: "outline",
              onClick: () => {
                if (isUndoing) return;
                isUndoing = true;
                detach(undo(inverses));
              },
            },
          ]
        : undefined,
    });
    plainToastId = response.messageStays ? null : id;
  };
}

/** The toast of changes the route refused and no form shows: Retry when each can be sent again; none when a form shows every message under its field. */
function useRefusedToast<C, Current, R extends BlockSaveResponse<Current>>(
  setup: ToastSetup<C, Current, R>,
) {
  const toast = useToast();
  const { processText } = useComposedText();
  const { label, counted } = useToastWords();

  return (refused: RefusedEdit<C>[]): void => {
    const isShown = setup.options.isShownByForm;
    const edits = isShown ? refused.filter((edit) => !isShown(edit)) : refused;
    const [first] = edits;
    if (!first) return;
    toast.add({
      title:
        edits.length === 1
          ? label("failed", { title: setup.options.describe(first).title })
          : counted("not_saved_toast", edits.length),
      description: processText(first.message),
      color: "warning",
      icon: "i-ph-warning",
      actions: edits.every((edit) => edit.retryable)
        ? [
            {
              label: label("retry"),
              icon: "i-ph-arrow-clockwise",
              color: "neutral",
              variant: "outline",
              onClick: () =>
                detach(setup.core().retry(...edits.map((edit) => edit.key))),
            },
          ]
        : undefined,
    });
  };
}

/** The toast of a conflict, with Overwrite and Discard; it stays a day. */
function useConflictToast<C, Current, R extends BlockSaveResponse<Current>>(
  setup: ToastSetup<C, Current, R>,
) {
  const toast = useToast();
  const { processText } = useComposedText();
  const { label } = useToastWords();

  return (edit: ConflictEdit<C, Current>): void => {
    toast.add({
      title: label("conflict_title", {
        title: setup.options.describe(edit).title,
      }),
      description:
        edit.message === undefined
          ? label("conflict_description")
          : processText(edit.message),
      color: "warning",
      icon: "i-ph-git-diff",
      duration: CONFLICT_TOAST_MS,
      actions: [
        {
          label: label("overwrite"),
          color: "warning",
          variant: "solid",
          onClick: () => detach(setup.core().overwrite(edit.key)),
        },
        {
          label: label("discard"),
          color: "neutral",
          variant: "outline",
          onClick: () => {
            const core = setup.core();
            if (core.editOf(edit.key)?.status === "conflict")
              core.discard(edit.key);
          },
        },
      ],
    });
  };
}

/** The toast of a change whose target no longer exists, one per change. */
function useGoneToast<C, Current, R extends BlockSaveResponse<Current>>(
  setup: ToastSetup<C, Current, R>,
) {
  const toast = useToast();
  const { label } = useToastWords();

  return (edits: SaveEdit<C, Current>[]): void => {
    for (const edit of edits)
      toast.add({
        title: label("gone", { title: setup.options.describe(edit).title }),
        color: "neutral",
        icon: "i-ph-trash",
      });
  };
}

/**
 * The save core of a block wired to the dashboard: the route's question in
 * the DMS's dialog, a toast for each way a save ends (Saved with Undo for
 * `undoSeconds`, a refusal with Retry, a conflict with Overwrite and
 * Discard, a change whose target is gone), the review before a save when
 * `review` is on, and the guard on leaving with changes not written.
 */
export function useBlockSave<
  C,
  Current = unknown,
  R extends BlockSaveResponse<Current> = BlockSaveResponse<Current>,
>(options: UseBlockSaveOptions<C, Current, R>): UseBlockSave<C, Current> {
  const { t } = useI18n();
  const { confirm } = useConfirm();
  const setup: ToastSetup<C, Current, R> = { options, core: () => core };
  const savedToast = useSavedToast(setup);
  const refusedToast = useRefusedToast(setup);
  const conflictToast = useConflictToast(setup);
  const goneToast = useGoneToast(setup);
  const core = createSaveCore<C, Current, R>({
    ...options,
    confirm: useAskConfirm(),
    onSaved: (written, response) => {
      savedToast(written, response);
      options.onSaved?.(written, response);
    },
    onRefused: (edits) => {
      refusedToast(edits);
      options.onRefused?.(edits);
    },
    onConflict: (edit) => {
      conflictToast(edit);
      options.onConflict?.(edit);
    },
    onGone: (edits) => {
      goneToast(edits);
      options.onGone?.(edits);
    },
  });

  async function requestSave(): Promise<void> {
    if (!core.sendable.value.length || core.isSaving.value) return;
    if (!options.review?.()) {
      await core.saveAll();
      return;
    }
    const count = core.sendable.value.length;
    await confirm({
      title: t(`${PREFIX}.review.title`, { count }, count),
      description: t(`${PREFIX}.review.description`),
      confirmLabel: t(`${PREFIX}.save_label`, { count }, count),
      cancelLabel: t(`${PREFIX}.review.back`),
      icon: "i-ph-list-checks",
      color: "primary",
      body: () =>
        h(BlockSaveReviewList<C, Current>, {
          save: core,
          describe: options.describe,
        }),
      onConfirm: async () => {
        await core.saveAll();
      },
    });
  }

  useUnsavedChanges({ dirty: () => core.hasUnsaved.value });

  return { ...core, requestSave };
}
