import type { MockupModule } from "../../utils/mockup";
import type { BuildListPage } from "../../utils/mockupBuildList";
import type { BuildPlanChange } from "../../utils/mockupBuildPlan";
import { BUILD_STATE_LOOK } from "../../utils/mockupBuildRun";
import { BUILT_STATUS_LOOK } from "../../utils/mockupBuilt";
import { useMockupBuiltText } from "./useMockupBuiltText";

const PREFIX = "dms.mockup.build_page";

/** The words the build page's list and preview share: how a page stands, what each of its changes is on, and what the build does with a module. */
export function useMockupBuildText() {
  const { t } = useI18n();
  const { labelOf } = useMockupBuiltText();
  return {
    /** How far the page is in the build, else how it stands against its built page; none for a page the mockup no longer holds. */
    statusOf: ({ run, plan }: BuildListPage) => {
      if (run) {
        return {
          ...BUILD_STATE_LOOK[run.state],
          label: t(`${PREFIX}.state_${run.state}`),
        };
      }
      if (!plan) return undefined;
      const { icon, text } = BUILT_STATUS_LOOK[plan.build.status];
      return { icon, text, label: labelOf(plan.build.status) };
    },
    nameOf: (change: BuildPlanChange): string =>
      "detail" in change
        ? t(`${PREFIX}.detail_${change.detail}`)
        : change.label,
    /** What the build does with a module the mockup adds. */
    actionOf: (module: MockupModule): string =>
      module.kind === "catalog"
        ? t(`${PREFIX}.module_install`, { package: module.package })
        : t(`${PREFIX}.module_create`),
  };
}
