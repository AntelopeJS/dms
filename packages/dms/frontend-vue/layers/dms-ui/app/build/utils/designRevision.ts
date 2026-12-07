import { readonly, ref } from "vue";
import { onDesignApplied } from "./sketch";

const revision = ref(0);
if (import.meta.hot) {
  onDesignApplied(import.meta.hot, () => {
    revision.value += 1;
  });
}

/**
 * How many changes to the project's `design/` the dashboard has applied
 * since it loaded: it counts in development only, since the design does not
 * change while the dashboard runs in production.
 */
export const designRevision = readonly(revision);
