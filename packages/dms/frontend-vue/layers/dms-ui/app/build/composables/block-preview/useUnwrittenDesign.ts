import { computed, type Ref, shallowRef } from "vue";
import type {
  PreviewAtoms,
  PreviewSystemAssets,
  PreviewVariables,
} from "../../utils/blockPreviewVariables";
import {
  type CompiledValues,
  changedValues,
  DESIGN_API,
  type DesignSnapshot,
  type DesignValues,
  isEmptyValues,
  parsePreview,
} from "../../utils/designSystem";
import {
  type DesignChange,
  type DesignPatch,
  mergedPatch,
  patchOf,
} from "../../utils/designSystemEdits";
import {
  type PreviewedDesign,
  previewedAssets,
} from "../../utils/designVersions";
import { onlyColorMode } from "../../utils/colorModes";
import type { DrawnDesign } from "../../utils/mockupCaptures";
import type { DesignTarget } from "./useDesignTarget";

/** What asks the dev server for a compile: the editor's authenticated fetch. */
interface DesignAuth {
  authFetch: ReturnType<typeof useAuthFetch>["$authFetch"];
}

/** Runs `run` on what the last call produces, one at a time: calls made while one runs keep only the latest. */
function latestOnly<T>(run: (produced: T) => Promise<void>) {
  let next: (() => Promise<T | undefined>) | undefined;
  let running: Promise<void> | undefined;
  async function pump(): Promise<void> {
    while (next) {
      const produce = next;
      next = undefined;
      const produced = await produce();
      if (produced) await run(produced);
    }
    running = undefined;
  }
  return (produce: () => Promise<T | undefined>): Promise<void> => {
    next = produce;
    running ??= pump();
    return running;
  };
}

async function compiled(
  options: DesignAuth,
  patch: DesignPatch,
  query: string,
): Promise<{ values: CompiledValues; atoms: PreviewAtoms } | undefined> {
  const answer = parsePreview(
    await options
      .authFetch(`${DESIGN_API}/preview${query}`, {
        method: "POST",
        body: patch,
      })
      .catch(() => undefined),
  );
  if (!answer?.ok) return undefined;
  const { values, increasedContrast = values, componentsCss, ui } = answer.data;
  return {
    values: { ...values, increasedContrast },
    atoms: { css: componentsCss, ui },
  };
}

export async function compile(
  options: DesignAuth,
  patch: DesignPatch,
  query: string,
): Promise<CompiledValues | undefined> {
  return (await compiled(options, patch, query))?.values;
}

function atomsOf(design: DesignSnapshot | undefined): PreviewAtoms {
  return { css: design?.componentsCss ?? "", ui: design?.ui ?? {} };
}

function sameAtoms(drawn: PreviewAtoms | undefined, atoms: PreviewAtoms) {
  return (
    drawn !== undefined &&
    drawn.css === atoms.css &&
    JSON.stringify(drawn.ui) === JSON.stringify(atoms.ui)
  );
}

/** What the dashboard's stylesheet draws: the ★'s values, and its atoms once a read of the ★ gave them. */
interface StylesheetDesign {
  values: DesignValues;
  atoms: PreviewAtoms | undefined;
  fingerprint: string;
}

/**
 * What a change being made draws, before it is written: `preview` asks the
 * dev server for the compile, the latest drag step only,
 * and `previewVariables` is what the page previews need over their
 * stylesheet to draw it, in both schemes, until `settle` says the stylesheet
 * holds the written design. `writtenDesign` is what they draw once no change
 * being made shows. `shownCss` is the rules of the atom settings the design
 * surfaces draw: the change's, else the design's. A page preview draws the
 * same atoms, which ride its variables: always for a system other than the
 * platform's, and on the platform's while they differ from the stylesheet's.
 * A `previewed` version of the design system comes before both: it is what
 * every one of them draws while it shows, and nothing written is drawn
 * under it.
 */
export function useUnwrittenDesign(
  options: DesignAuth,
  snapshot: Readonly<Ref<DesignSnapshot | undefined>>,
  target: DesignTarget,
  previewed: Readonly<Ref<PreviewedDesign | undefined>>,
) {
  const unwritten = shallowRef<CompiledValues>();
  const unwrittenAtoms = shallowRef<PreviewAtoms>();
  const drawn = shallowRef<StylesheetDesign>();
  let generation = 0;

  const shown = computed(
    () => previewed.value?.values ?? unwritten.value ?? snapshot.value?.values,
  );
  const shownAtoms = computed(
    (): PreviewAtoms =>
      (previewed.value && {
        css: previewed.value.componentsCss,
        ui: previewed.value.ui,
      }) ??
      unwrittenAtoms.value ??
      atomsOf(snapshot.value),
  );
  const shownCss = computed(() => shownAtoms.value.css);
  function variablesOf(
    values: DesignValues | undefined,
    assets: PreviewSystemAssets | undefined,
    atoms: PreviewAtoms,
  ): PreviewVariables {
    if (!drawn.value || !values) return {};
    const changed = changedValues(drawn.value.values, values);
    if (assets) return { ...changed, assets, atoms };
    if (!sameAtoms(drawn.value.atoms, atoms)) return { ...changed, atoms };
    return isEmptyValues(changed) ? {} : changed;
  }
  const previewVariables = computed(() =>
    variablesOf(
      shown.value,
      previewed.value ? previewedAssets(previewed.value) : target.assets.value,
      shownAtoms.value,
    ),
  );
  const writtenDesign = computed((): DrawnDesign | undefined => {
    const written = snapshot.value?.values;
    if (!drawn.value || !written) return undefined;
    return {
      fingerprint: drawn.value.fingerprint,
      variables: variablesOf(
        written,
        target.assets.value,
        atomsOf(snapshot.value),
      ),
      fixedScheme: snapshot.value && onlyColorMode(snapshot.value.colorModes),
    };
  });

  const previewOne = latestOnly<{ patch: DesignPatch; asked: number }>(
    async ({ patch, asked }) => {
      const result = await compiled(options, patch, target.readQuery);
      if (result && asked === generation) {
        unwritten.value = result.values;
        unwrittenAtoms.value = result.atoms;
      }
    },
  );

  function preview(changes: readonly DesignChange[]): Promise<void> {
    const asked = generation;
    const patch = changes
      .map(patchOf)
      .reduce<DesignPatch>((all, next) => mergedPatch(all, next), {});
    return previewOne(() => Promise.resolve({ patch, asked }));
  }

  return {
    /** What the previews and the design surfaces draw: the change being made over the design written. */
    views: { shown, shownCss, previewVariables, writtenDesign },
    settle: () => {
      const current = snapshot.value;
      if (!current) return;
      drawn.value = {
        values: current.platformValues ?? current.values,
        atoms: current.platformValues ? drawn.value?.atoms : atomsOf(current),
        fingerprint: current.fingerprint,
      };
    },
    /** Draws `changes` without writing them, until a write lands or a later preview replaces them. */
    preview,
    /** Drops what a change being made drew, and any preview still on its way. */
    drop: () => {
      generation += 1;
      unwritten.value = undefined;
      unwrittenAtoms.value = undefined;
    },
    /** Draws `values`, and `atoms` when given, as a change being made, or drops it with no values. */
    show: (
      values: (DesignValues & { increasedContrast?: DesignValues }) | undefined,
      atoms?: PreviewAtoms,
    ) => {
      generation += 1;
      unwrittenAtoms.value = values && atoms;
      unwritten.value = values && {
        ...values,
        increasedContrast: values.increasedContrast ?? values,
      };
    },
    loaded: (read: DesignSnapshot) => {
      const { fingerprint, platformValues } = read;
      if (platformValues) {
        drawn.value = {
          values: platformValues,
          atoms: drawn.value?.atoms,
          fingerprint,
        };
      } else
        drawn.value ??= {
          values: read.values,
          atoms: atomsOf(read),
          fingerprint,
        };
    },
  };
}
