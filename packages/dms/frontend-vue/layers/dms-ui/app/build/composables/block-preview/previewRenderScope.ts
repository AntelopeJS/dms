import { nextTick, ref } from "vue";
import type { PreviewRenderMessage } from "../../utils/blockPreviewMessages";
import { createPreviewFixtureAnswers } from "../../utils/previewFixtureAnswers";
import { refreshPageBlocks } from "../../../utils/blockRefresh";

/**
 * The scope of the blocks drawn, how many renders came, and the fixtures the
 * frame answers its blocks' reads from.
 */
export function createRenderScope() {
  const scope = ref("");
  const renders = ref(0);
  const fixtures = createPreviewFixtureAnswers();
  return {
    scope,
    renders,
    answer: fixtures.answer,
    /**
     * Takes in the scope and the fixtures of a `render`. Fixtures that changed
     * under the scope the blocks are of refresh their data in place: they are
     * not remounted.
     */
    enter(message: PreviewRenderMessage): void {
      const isBatchChanged =
        message.fixtures !== undefined && fixtures.replace(message.fixtures);
      renders.value += 1;
      const next = message.scope ?? `render:${renders.value}`;
      const isSameScope = next === scope.value;
      scope.value = next;
      if (isBatchChanged && isSameScope) {
        nextTick(refreshPageBlocks).catch(() => undefined);
      }
    },
  };
}
