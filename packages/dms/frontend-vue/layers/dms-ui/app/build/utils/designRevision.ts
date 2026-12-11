import { reactive, readonly, ref } from "vue";
import { onDesignApplied } from "./sketch";

const revision = ref(0);

/** Counts a change to the project's `design/` the dashboard applied, as the development server's updates report each. */
export function designApplied(): void {
  revision.value += 1;
}

const draftRevisions = reactive(new Map<string, number>());

/** Counts a change to the design draft of `mockup`, as the development server reports it: a write from another tab, the assistant or a file edit. */
export function designDraftChanged(mockup: string): void {
  draftRevisions.set(mockup, (draftRevisions.get(mockup) ?? 0) + 1);
}

const systemRevisions = reactive(new Map<string, number>());

/** Counts a change to a file of the design system `system`, as the development server reports it: a write from any process, the ★ or not. */
export function designSystemChanged(system: string): void {
  systemRevisions.set(system, (systemRevisions.get(system) ?? 0) + 1);
}

if (import.meta.hot) {
  onDesignApplied(import.meta.hot, designApplied);
  import.meta.hot.on(
    "dms:design-draft-changed",
    ({ mockup }: { mockup: string }) => designDraftChanged(mockup),
  );
  import.meta.hot.on(
    "dms:design-system-changed",
    ({ system }: { system: string }) => designSystemChanged(system),
  );
}

/** How many changes to the design draft of `mockup` the development server reported since the dashboard loaded; reactive. */
export function designDraftRevision(mockup: string): number {
  return draftRevisions.get(mockup) ?? 0;
}

/** How many changes to a file of the design system `system` the development server reported since the dashboard loaded; reactive, and zero for no system. */
export function designSystemRevision(system: string | undefined): number {
  return system === undefined ? 0 : (systemRevisions.get(system) ?? 0);
}

/**
 * How many changes to the project's `design/` the dashboard has applied
 * since it loaded: it counts in development only, since the design does not
 * change while the dashboard runs in production.
 */
export const designRevision = readonly(revision);
