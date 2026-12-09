import { readonly, ref } from "vue";
import { onDesignApplied } from "./sketch";

const revision = ref(0);

/** Counts a change to the project's `design/` the dashboard applied, as the development server's updates report each. */
export function designApplied(): void {
  revision.value += 1;
}

if (import.meta.hot) onDesignApplied(import.meta.hot, designApplied);

/**
 * How many changes to the project's `design/` the dashboard has applied
 * since it loaded: it counts in development only, since the design does not
 * change while the dashboard runs in production.
 */
export const designRevision = readonly(revision);
