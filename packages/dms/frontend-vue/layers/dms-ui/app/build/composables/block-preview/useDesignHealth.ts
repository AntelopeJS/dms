import {
  computed,
  type Ref,
  ref,
  shallowRef,
  watch,
  type WatchStopHandle,
} from "vue";
import type {
  DesignRole,
  DesignScheme,
  DesignValues,
  TokenFile,
} from "../../utils/designSystem";
import type { DesignPatch } from "../../utils/designSystemEdits";
import {
  type AdvancedToken,
  advancedTokens,
} from "../../utils/designSystemView";
import {
  designHealth,
  type HealthFinding,
  type HealthPlace,
} from "../../utils/designHealth";
import type { MockupIssue } from "../../utils/mockup";
import type { MockupMode } from "../../utils/mockupModes";
import type { MockupSpecDocument } from "../../utils/mockupSpec";
import type { DesignSystem } from "./useDesignSystem";

const INK_TOKEN = /^ui\.(on-[a-z]+)$/;

/** The project's own `--ui-on-<role>` tokens. */
function ownInks(tokens: readonly AdvancedToken[]): AdvancedToken[] {
  return tokens.filter(
    (token) => INK_TOKEN.test(token.path) && token.ownFiles.length > 0,
  );
}

/** The patch that takes the project's own labels out, so the compiler chooses them again. */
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

/** A role card the board shows and brings into view, `at` telling one "Go to" from the next. */
export interface HealthFocus {
  role: DesignRole | undefined;
  at: number;
}

interface DesignHealthOptions {
  design: DesignSystem;
  /** Every variable the board draws in each scheme. */
  drawn: Readonly<Ref<DesignValues | undefined>>;
  issues: Readonly<Ref<readonly MockupIssue[]>>;
  warnings: Readonly<Ref<readonly MockupIssue[]>>;
  mode: Ref<MockupMode>;
  canvasScheme: Ref<DesignScheme>;
  spec: Readonly<Ref<MockupSpecDocument | undefined>>;
  /** The id of the page the URL asks for. */
  requestedPage: Readonly<Ref<string | undefined>>;
  openPage: (id: string) => void;
  selection: Ref<string | undefined>;
}

/**
 * The health of the mockup and its design system (D42), never blocking:
 * what {@link designHealth} finds, counted in the top bar and listed in a
 * side panel whose "Go to" opens the role card in its scheme, or the page
 * and block of a spec finding. For a label the project sets itself, the
 * dev server compiles the design without it once per version, so the
 * finding says what the compiler would choose.
 */
export function useDesignHealth(options: DesignHealthOptions) {
  const { design } = options;
  const isOpen = ref(false);
  const focus = shallowRef<HealthFocus>();
  const computedInks = shallowRef<DesignValues>();
  let pending: WatchStopHandle | undefined;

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
      values: design.shown.value,
      drawn: options.drawn.value,
      ownInks: new Set(inks.value.map(({ name }) => name)),
      computedInks: computedInks.value,
      issues: options.issues.value,
      warnings: options.warnings.value,
      designProblem:
        design.status.value === "failed" ? design.problem.value : undefined,
    }),
  );

  function selectOnPage(id: string, pointer: string): void {
    if (options.requestedPage.value === id) {
      options.selection.value = pointer;
      return;
    }
    pending = watch(
      options.requestedPage,
      (shown) => {
        if (shown !== id) return;
        options.selection.value = pointer;
        pending?.();
      },
      { flush: "post" },
    );
  }

  function goTo(place: HealthPlace): void {
    isOpen.value = false;
    pending?.();
    if (place.mode === "design") {
      options.mode.value = "design";
      if (place.scheme) options.canvasScheme.value = place.scheme;
      focus.value = { role: place.role, at: Date.now() };
      return;
    }
    options.mode.value = "pages";
    const id = options.spec.value?.pages[place.page]?.id;
    if (id === undefined) return;
    if (place.pointer !== undefined) selectOnPage(id, place.pointer);
    options.openPage(id);
  }

  return {
    findings,
    count: computed(() => findings.value.length),
    isOpen,
    focus,
    goTo,
  };
}

export type DesignHealth = ReturnType<typeof useDesignHealth>;
