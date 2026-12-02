import { onBeforeUnmount, onMounted } from "vue";

/** The attribute a workshop sample's wrapper carries to draw it hovered or focused. */
export const FORCED_STATE_ATTRIBUTE = "data-dms-force";

const FORCED: ReadonlyArray<[RegExp, string]> = [
  [/:hover\b/g, "hover"],
  [/:focus-visible\b/g, "focus"],
];

type RuleParent = CSSStyleSheet | CSSGroupingRule | CSSStyleRule;

const hasRules = (rule: CSSRule): rule is CSSGroupingRule | CSSStyleRule =>
  "cssRules" in rule && "insertRule" in rule;

/** The selector that matches what `selector` matches under a pseudo-class, inside a forced wrapper instead. */
function forcedSelector(selector: string): string | undefined {
  let out = selector;
  for (const [pattern, state] of FORCED) {
    const inside = `[${FORCED_STATE_ATTRIBUTE}="${state}"]`;
    out = out.replace(pattern, `:is(${inside}, ${inside} *)`);
  }
  return out === selector ? undefined : out;
}

function patch(list: CSSRuleList, parent: RuleParent): void {
  for (let index = list.length - 1; index >= 0; index -= 1) {
    const rule = list[index];
    if (!rule) continue;
    if (rule instanceof CSSStyleRule) {
      const forced = forcedSelector(rule.selectorText);
      if (forced && rule.style.length) {
        try {
          parent.insertRule(`${forced} { ${rule.style.cssText} }`, index + 1);
        } catch {
          continue;
        }
      }
    }
    if (hasRules(rule)) patch(rule.cssRules, rule);
  }
}

/**
 * Draws a sample hovered or focused by the atom's own rules: every rule of
 * the page under `:hover` or `:focus-visible` gets a twin that applies inside
 * an element marked `data-dms-force="hover"` or `"focus"`. The twins are made
 * again for each stylesheet a hot update replaces.
 */
export function useForcedStates(): void {
  const done = new WeakSet<CSSStyleSheet>();
  let timer: ReturnType<typeof setTimeout> | undefined;

  function run(): void {
    for (const sheet of document.styleSheets) {
      if (done.has(sheet)) continue;
      done.add(sheet);
      try {
        patch(sheet.cssRules, sheet);
      } catch {
        continue;
      }
    }
  }

  const later = (): void => {
    clearTimeout(timer);
    timer = setTimeout(run, 150);
  };
  let observer: MutationObserver | undefined;
  onMounted(() => {
    run();
    observer = new MutationObserver(later);
    observer.observe(document.head, {
      childList: true,
      subtree: true,
      characterData: true,
    });
  });
  onBeforeUnmount(() => {
    observer?.disconnect();
    clearTimeout(timer);
  });
}
