import { computed, type Ref, ref, shallowRef, watch } from "vue";
import {
  type CompiledValues,
  DESIGN_SCHEMES,
  type DesignRole,
  type DesignScheme,
  type DesignValues,
  type TokenFile,
} from "../../utils/designSystem";
import type { DesignPatch } from "../../utils/designSystemEdits";
import {
  type AdvancedToken,
  advancedTokens,
} from "../../utils/designSystemView";
import {
  designHealth,
  type HealthAtom,
  healthCount,
  type HealthFinding,
  type HealthPlace,
} from "../../utils/designHealth";
import type { MockupIssue, MockupWarning } from "../../utils/mockup";
import type { MockupBlockType } from "../../utils/mockupCatalog";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import { pointerPlaceName } from "../../utils/mockupOutline";
import { withDisplayTitles } from "../../utils/mockupTitles";
import type { MockupMode } from "../../utils/mockupModes";
import type { DesignSystem } from "./useDesignSystem";

const INK_TOKEN = /^ui\.(on-[a-z]+)$/;

function ownInks(tokens: readonly AdvancedToken[]): AdvancedToken[] {
  return tokens.filter(
    (token) => INK_TOKEN.test(token.path) && token.ownFiles.length > 0,
  );
}

function withoutOwnInks(inks: readonly AdvancedToken[]): DesignPatch {
  const byFile = new Map<TokenFile, Record<string, null>>();
  for (const { path, ownFiles } of inks) {
    const name = INK_TOKEN.exec(path)?.[1];
    if (name === undefined) continue;
    for (const file of ownFiles) {
      byFile.set(file, { ...byFile.get(file), [name]: null });
    }
  }
  return {
    tokens: Object.fromEntries(
      [...byFile].map(([file, names]) => [file, { ui: names }]),
    ),
  };
}

/** A role card the board shows and brings into view, `focusedAt` telling one "Go to" from the next. */
export interface HealthFocus {
  role: DesignRole | undefined;
  focusedAt: number;
}

interface DesignHealthOptions {
  design: DesignSystem;
  /** Every variable the board draws in each scheme. */
  canvasValues: Readonly<Ref<DesignValues | undefined>>;
  issues: Readonly<Ref<readonly MockupIssue[]>>;
  warnings: Readonly<Ref<readonly MockupWarning[]>>;
  /** The spec and the block catalog, which name the page and blocks a spec finding is about. */
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  catalog: Readonly<Ref<ReadonlyMap<string, MockupBlockType>>>;
  mode: Ref<MockupMode>;
  canvasScheme: Ref<DesignScheme>;
  /** Selects the card of an atom variant on the Components canvas, in the Design system. */
  land: (atom: HealthAtom, variant: string) => void;
  /** Closes the Focus of the Components canvas, which covers the role cards. */
  leaveFocus: () => void;
  /** Leads the Pages mode to a pointer of the spec: opens the page it is on, selects its block and scrolls to it. */
  focusSpec: (pointer: string) => void;
}

/**
 * The health of the mockup and its design system (D42), never blocking:
 * what {@link designHealth} finds, counted in the top bar and listed in a
 * side panel whose "Go to" opens the role card in its scheme or the
 * sidebar or nav card of the Components canvas, or leads the
 * Pages mode to the block or page of a spec finding. For a label the project sets itself, the
 * dev server compiles the design without it once per version, so the
 * finding says what the compiler would choose.
 */
export function useDesignHealth(options: DesignHealthOptions) {
  const { design } = options;
  const { processI18n } = useTranslation();
  const isOpen = ref(false);
  const focus = shallowRef<HealthFocus>();
  const computedInks = shallowRef<CompiledValues>();

  const inks = computed(() => {
    const snapshot = design.snapshot.value;
    const shown = design.shown.value;
    return snapshot && shown ? ownInks(advancedTokens(snapshot, shown)) : [];
  });

  watch(
    () => [design.snapshot.value?.version, inks.value.length] as const,
    async () => {
      computedInks.value = undefined;
      if (inks.value.length === 0) return;
      const asked = design.snapshot.value?.version;
      const values = await design.compile(withoutOwnInks(inks.value));
      if (asked === design.snapshot.value?.version) computedInks.value = values;
    },
    { immediate: true },
  );

  const findings = computed<HealthFinding[]>(() =>
    designHealth({
      colorModes: design.snapshot.value?.colorModes ?? DESIGN_SCHEMES,
      values: design.shown.value,
      canvasValues: options.canvasValues.value,
      ownInks: new Set(inks.value.map(({ name }) => name)),
      computedInks: computedInks.value,
      issues: options.issues.value,
      warnings: options.warnings.value,
      designProblem:
        design.status.value === "failed" ? design.problem.value : undefined,
    }),
  );

  function where(finding: HealthFinding): string {
    if (finding.kind !== "spec-issue" && finding.kind !== "spec-warning") {
      return "";
    }
    const spec = options.spec.value;
    return pointerPlaceName(
      finding.block ?? finding.path,
      spec && {
        ...spec,
        pages: withDisplayTitles(spec.pages, (text) => processI18n(text)),
      },
      options.catalog.value,
    );
  }

  function goTo(place: HealthPlace): void {
    isOpen.value = false;
    if (place.mode === "design") {
      options.mode.value = "design";
      if (place.scheme) options.canvasScheme.value = place.scheme;
      if (place.card) {
        options.land(place.card.atom, place.card.variant);
        return;
      }
      options.leaveFocus();
      focus.value = { role: place.role, focusedAt: Date.now() };
      return;
    }
    options.mode.value = "pages";
    options.focusSpec(place.pointer ?? `/pages/${place.page}`);
  }

  return {
    findings,
    count: computed(() => healthCount(findings.value)),
    isOpen,
    focus,
    where,
    goTo,
  };
}

export type DesignHealth = ReturnType<typeof useDesignHealth>;
