import {
  type MockupBuiltStatus,
  type MockupPageBuild,
  syncBlockedKey,
} from "../../utils/mockupBuilt";

/** The words of a page's build status: its label, and the hint that says what the build does with the page, after why its built page cannot be read when it cannot. */
export function useMockupBuiltText() {
  const { t } = useI18n();

  const labelOf = (status: MockupBuiltStatus): string =>
    t(`dms.mockup.built_status_${status}`);

  function hintOf({ status, relation }: MockupPageBuild): string {
    const key = `dms.mockup.built_hint_${status}`;
    if (status === "edited_locally") {
      const count = relation?.localBlocks.length ?? 0;
      return t(key, { count }, count);
    }
    const blocked = relation && syncBlockedKey(relation);
    return blocked === undefined
      ? t(key)
      : `${t(`dms.mockup.${blocked}`)} ${t(key)}`;
  }

  return {
    labelOf,
    hintOf,
    tipOf: (build: MockupPageBuild): string =>
      `${labelOf(build.status)}. ${hintOf(build)}`,
  };
}
