import { watch, type Ref } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import type { DesignHealth } from "./useDesignHealth";
import type { DesignSystem } from "./useDesignSystem";
import { useDesignVersions } from "./useDesignVersions";
import type { MockupVersions } from "./useMockupVersions";
import { useMockupVersionDesign } from "./useMockupVersionDesign";
import type { useAskedVersion } from "./useVersionDrawing";
import { useRestoreFailureHandler } from "./useVersionList";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

/** A panel that floats over a canvas, and the mode whose canvas it floats over; Health floats over either. */
interface FloatingPanel {
  isOpen: Readonly<Ref<boolean>>;
  close: () => void;
  mode?: MockupMode;
}

interface WorkbenchVersionsOptions {
  authFetch: AuthFetch;
  /** The mockup's versions, whose preview draws the design version it was made with. */
  history: Pick<
    MockupVersions,
    "isOpen" | "close" | "previewing" | "designRestorations"
  >;
  design: DesignSystem;
  mode: Readonly<Ref<MockupMode>>;
  health: Pick<DesignHealth, "isOpen">;
  /** The Comments panel, which floats over the Diagram and Flows tabs. */
  comments: { isOpen: Ref<boolean> };
  /** The version `?version=` asks the viewer to draw, told the number of the previewed version once the design it was made with is in place. */
  asked?: Pick<ReturnType<typeof useAskedVersion>, "asked" | "designShown">;
}

/**
 * The version histories of the workbench: the design system's, whose panel
 * belongs to the Design system tab (a switch to another mode closes it,
 * which ends the preview of a version the page previews would otherwise
 * keep drawing), and the previewed mockup version's design. Health, the
 * Comments panel, the mockup's history and the design system's history float
 * over a canvas one at a time: opening one closes the others, and
 * `closePanel` closes the one in view, for Escape.
 */
export function useWorkbenchVersions(options: WorkbenchVersionsOptions) {
  const { t } = useI18n();
  const toast = useToast();
  const { design, history, health, asked } = options;
  const designVersions = useDesignVersions({
    authFetch: options.authFetch,
    design,
    onRestored: (restored, made) =>
      toast.add({
        color: "success",
        title: t("dms.mockup.design_system.history_restored", {
          restored,
          made,
        }),
      }),
    onRestoreFailed: useRestoreFailureHandler(),
  });
  useMockupVersionDesign({
    authFetch: options.authFetch,
    previewing: history.previewing,
    design,
    ...(asked && {
      isFrozen: asked.asked !== undefined,
      onShown: (seq) => (asked.designShown.value = seq),
    }),
  });
  watch(history.designRestorations, () => {
    design.reloadRestored().catch(() => undefined);
  });
  watch(options.mode, (now) => {
    if (now !== "design" && designVersions.isOpen.value) designVersions.close();
  });
  const floating: FloatingPanel[] = [
    { isOpen: history.isOpen, close: history.close, mode: "pages" },
    {
      isOpen: designVersions.isOpen,
      close: designVersions.close,
      mode: "design",
    },
    {
      isOpen: health.isOpen,
      close: () => {
        health.isOpen.value = false;
      },
    },
    {
      isOpen: options.comments.isOpen,
      close: () => {
        options.comments.isOpen.value = false;
      },
    },
  ];
  watch(
    floating.map((panel) => panel.isOpen),
    (now, before) => {
      const opened = now.findIndex((isOpen, index) => isOpen && !before[index]);
      if (opened === -1) return;
      for (const [index, panel] of floating.entries()) {
        if (index !== opened && panel.isOpen.value) panel.close();
      }
    },
  );

  function closePanel(): boolean {
    const shown = floating.find(
      (panel) =>
        panel.isOpen.value &&
        (panel.mode === undefined || panel.mode === options.mode.value),
    );
    shown?.close();
    return shown !== undefined;
  }
  return { designVersions, closePanel };
}
