import { computed, watch, type Ref } from "vue";
import type {
  MockupIssue,
  MockupProblemTarget,
  MockupWarning,
} from "../../utils/mockup";
import type { MockupBlockType } from "../../utils/mockupCatalog";
import { mockupProblems } from "../../utils/mockupProblems";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { MockupPanels } from "./useMockupPanels";

interface PanelRevealOptions {
  panels: MockupPanels;
  selection: Ref<string | undefined>;
  issues: Readonly<Ref<readonly MockupIssue[]>>;
  warnings: Readonly<Ref<readonly MockupWarning[]>>;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  catalog: Readonly<Ref<ReadonlyMap<string, MockupBlockType>>>;
  /** Leads a problem to its page and block. */
  focusWarning: (warning: MockupProblemTarget) => void;
  closeDatabase: () => void;
}

/**
 * The top bar's Problems group, and what leads to a block with it: the issues
 * then the warnings, each placed in the spec. A change of selection opens the
 * Inspector, as do a pick in the Edit panel and a click on a problem, which can
 * land on the block already selected.
 */
export function useMockupPanelReveal(options: PanelRevealOptions) {
  const { panels, selection } = options;
  const problems = computed(() =>
    mockupProblems(
      options.issues.value,
      options.warnings.value,
      options.spec.value,
      options.catalog.value,
    ),
  );
  watch(selection, (pointer) => {
    if (pointer !== undefined) panels.reveal("right");
  });

  function focusProblem(target: MockupProblemTarget): void {
    options.closeDatabase();
    options.focusWarning(target);
    panels.reveal("right");
  }

  return { problems, focusProblem };
}
