import { inspectorRailText } from "../../utils/mockupInspectorRail";

/** The text of an inspector's rail for a selection's name, in the editor's language. */
export function useInspectorRail(): (name: string | undefined) => string {
  const { t, locale } = useI18n();
  return (name) =>
    inspectorRailText(
      name,
      {
        bare: t("dms.mockup.inspector"),
        named: (shown) => t("dms.mockup.inspector_named", { name: shown }),
      },
      locale.value,
    );
}
