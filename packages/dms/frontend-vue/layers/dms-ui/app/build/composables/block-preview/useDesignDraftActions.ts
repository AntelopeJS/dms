import { computed, type Ref, shallowRef } from "vue";
import {
  DESIGN_API,
  type DesignEdits,
  type DesignRefusal,
  type DesignOverlapChoices,
  type DesignSnapshot,
  parseDraftAnswer,
  refusalText,
} from "../../utils/designSystem";
import { draftSettings } from "../../utils/designDraftSettings";
import type { DesignChange } from "../../utils/designSystemEdits";
import type { DesignHistory } from "./useDesignHistory";
import type { DesignStatus, DesignSystemOptions } from "./useDesignSystem";
import type { DesignTarget } from "./useDesignTarget";

/** What a mockup's draft can go through as a whole: applied to `design/`, discarded, or the last of those taken back. */
export type DraftAction = "apply" | "discard" | "restore";

/** An apply or a discard of the mockup's draft, which a restore takes back. */
export interface DraftEntry {
  draft: Exclude<DraftAction, "restore">;
  keep?: DesignOverlapChoices;
  /** The write query of the mockup's draft it moved: the only target it is replayed into. */
  target: string;
}

/** What was done last: a change written or taken back, or the draft applied or discarded. */
export interface LastWrite {
  kind: DesignChange["kind"] | `${Exclude<DraftAction, "restore">}_draft`;
  undone: boolean;
}

/** Sends a request that acts on the draft or on where the editor writes: why it was refused, or undefined once done. */
async function draftRequest(
  options: DesignSystemOptions,
  url: string,
  init: { method: string; body: object },
): Promise<DesignRefusal | undefined> {
  const answer = parseDraftAnswer(
    await options.authFetch(url, init).catch(() => undefined),
  );
  if (answer?.ok) return undefined;
  return answer ? answer.error : { code: "unexpected answer" };
}

interface DraftActionContext {
  options: DesignSystemOptions;
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>;
  target: DesignTarget;
  status: Ref<DesignStatus>;
  problem: Ref<string | undefined>;
  last: Ref<LastWrite | undefined>;
  fail: (text: string) => void;
  load: () => Promise<boolean>;
  history: DesignHistory;
  queued: (task: () => Promise<void>) => Promise<void>;
}

/** The mockup's draft as a whole: applied, discarded or restored, each apply and discard one entry of the design history, and where the editor writes. */
export function useDraftActions(context: DraftActionContext) {
  async function draftCall(
    action: DraftAction,
    keep?: DesignOverlapChoices,
  ): Promise<boolean> {
    context.status.value = "writing";
    const refused = await draftRequest(
      context.options,
      `${DESIGN_API}/draft/${action}${context.target.readQuery}`,
      { method: "POST", body: keep === undefined ? {} : { keep } },
    );
    if (refused !== undefined) {
      await context.load();
      context.fail(refusalText(refused));
      return false;
    }
    if (!(await context.load())) return false;
    context.status.value = "ready";
    context.problem.value = undefined;
    return true;
  }

  async function draftEntry(entry: DraftEntry, undone: boolean) {
    const action = undone ? "restore" : entry.draft;
    if (!(await draftCall(action, entry.keep))) return false;
    context.last.value = { kind: `${entry.draft}_draft`, undone };
    return true;
  }

  const draftDone = (made: Omit<DraftEntry, "target">) =>
    context.queued(async () => {
      const entry = { ...made, target: context.target.writeQuery() };
      const taken = await draftEntry(entry, false);
      if (taken && entry.target === context.target.writeQuery()) {
        context.history.done(entry);
      }
    });

  const { snapshot } = context;
  const editsRefusal = shallowRef<DesignRefusal>();
  return {
    draftEntry,
    api: {
      /** Where the editor writes: the mockup's draft or `design/`. */
      edits: computed(() => snapshot.value?.edits),
      /** The mockup's draft, while one stands. */
      draftState: computed(() => snapshot.value?.draft),
      /** The settings the mockup's draft changes, each with the values it owns: what the chip counts. */
      draftSettings: computed(() => {
        const draft = snapshot.value?.draft;
        return draft
          ? draftSettings(draft.changes, snapshot.value?.document)
          : [];
      }),
      /** The fonts and logo of the draft as the development server serves them, while a draft stands. */
      draftAssets: context.target.assets,
      /** Applies the mockup's draft to `design/`, each overlap kept as `keep` says, as one entry of the design history. */
      applyDraft: (keep?: DesignOverlapChoices) =>
        draftDone(keep ? { draft: "apply", keep } : { draft: "apply" }),
      /** Removes the mockup's draft, as one entry of the design history. */
      discardDraft: () => draftDone({ draft: "discard" }),
      /** Why the last switch of where the editor writes was refused, as it is while mockups hold drafts; undefined once it went through. */
      editsRefusal,
      /** Sets where the editor writes; refused, the design left as it is, while mockups hold drafts and `direct` is asked. */
      setEdits: (edits: DesignEdits) =>
        context.queued(async () => {
          const refused = await draftRequest(
            context.options,
            `${DESIGN_API}/edits`,
            {
              method: "PUT",
              body: { edits },
            },
          );
          editsRefusal.value = refused;
          if (refused !== undefined) return;
          context.problem.value = undefined;
          await context.load();
          context.status.value = "ready";
        }),
    },
  };
}

export type DraftActions = ReturnType<typeof useDraftActions>;
