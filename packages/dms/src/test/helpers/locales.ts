import { readFileSync } from "node:fs";
import { join } from "node:path";
import { z } from "zod";

const LOCALES = join(
  __dirname,
  "../../../frontend-vue/layers/dms-ui/i18n/locales",
);

const LocaleSchema = z.object({
  dms: z.object({
    mockup: z.object({
      design_system: z.object({ logo_prompt: z.string() }),
    }),
  }),
});

/** The prompt the Vue layer hands an AI for a design system from a logo, in `locale`. */
export function logoPrompt(locale: "en-GB" | "fr-FR"): string {
  const file = readFileSync(join(LOCALES, `ui-${locale}.json`), "utf8");
  return LocaleSchema.parse(JSON.parse(file)).dms.mockup.design_system
    .logo_prompt;
}
