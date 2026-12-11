import { watch, type Ref } from "vue";
import type { MockupMode } from "../../utils/mockupModes";
import type { DesignHealth } from "./useDesignHealth";
import type { DesignSystem } from "./useDesignSystem";
import { useDesignVersions } from "./useDesignVersions";
import type { MockupVersions } from "./useMockupVersions";
import { useMockupVersionDesign } from "./useMockupVersionDesign";

type AuthFetch = ReturnType<typeof useAuthFetch>["$authFetch"];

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
}

/**
 * The version histories of the workbench: the design system's, whose panel
 * belongs to the Design system mode (a switch to another mode closes it,
 * which ends the preview of a version the page previews would otherwise
 * keep drawing), and the previewed mockup version's design. The right drawer
 * has one slot, so Health, the mockup's history and the design system's
 * history take it in turn.
 */
export function useWorkbenchVersions(options: WorkbenchVersionsOptions) {
  const { t } = useI18n();
  const toast = useToast();
  const presenter = useApiErrorPresenter();
  const { design, history, health } = options;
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
    onRestoreFailed: (failure) => {
      if ("error" in failure) {
        presenter.presentError(failure.error, {
          fallbackKey: "dms.mockup.save_failed",
        });
        return;
      }
      toast.add({
        color: "warning",
        title: t("dms.mockup.history_restore_refused"),
        description: failure.message,
      });
    },
  });
  useMockupVersionDesign({
    authFetch: options.authFetch,
    previewing: history.previewing,
    design,
  });
  watch(history.designRestorations, () => {
    design.reloadRestored().catch(() => undefined);
  });
  watch(options.mode, (now) => {
    if (now !== "design") designVersions.close();
  });
  watch(health.isOpen, (isOpen) => {
    if (!isOpen) return;
    if (history.isOpen.value) history.close();
    if (designVersions.isOpen.value) designVersions.close();
  });
  watch([history.isOpen, designVersions.isOpen], (isOpen) => {
    if (isOpen.some(Boolean)) health.isOpen.value = false;
  });
  return { designVersions };
}
