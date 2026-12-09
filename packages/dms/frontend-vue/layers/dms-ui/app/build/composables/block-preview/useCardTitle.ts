import type { ComponentCard } from "../../utils/designComposition";

/** The name of a card of the Components canvas, in the editor's language: its locale key's, or its registered name with an i18n key (`$…`) resolved. */
export function useCardTitle(): (card: ComponentCard) => string {
  const { t } = useI18n();
  const { processI18n } = useTranslation();
  return (card) =>
    "key" in card.title ? t(card.title.key) : processI18n(card.title.text);
}
