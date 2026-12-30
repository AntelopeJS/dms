import { createI18n } from "vue-i18n";
import { expect, it } from "vitest";
import ui from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import {
  buildMockupPrompt,
  type MockupPromptInput,
} from "../layers/dms-ui/app/entries/mockups/createPrompt";

function translator(locale: "en" | "fr") {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { en: ui, fr },
  });
  return (key: string, named?: Record<string, string>) =>
    named ? i18n.global.t(key, named) : i18n.global.t(key);
}

const ORDER_DESK: MockupPromptInput = {
  name: "order-desk-2",
  title: "Order desk",
  description: "A back office for orders",
  references: [
    "mockups/order-desk-2/references/sketch.png",
    "mockups/order-desk-2/references/brief.pdf",
  ],
};

it("starts with the dms-mockup command and sends the agent through the dms-grill skill, whatever the locale or the content (fails on a request led by the sentence, by a command written in the locale, or one that lets the agent write before it asked)", () => {
  for (const locale of ["en", "fr"] as const) {
    for (const input of [
      ORDER_DESK,
      { ...ORDER_DESK, description: "", references: [] },
    ]) {
      const prompt = buildMockupPrompt(translator(locale), input);

      expect(prompt.startsWith("/dms-mockup ")).toBe(true);
      expect(prompt).toContain("dms-grill");
    }
  }
});

it("names the mockup by name and title, the description and every reference path the server returned (fails on a request that drops the folder name, the title, the description or a reference)", () => {
  const prompt = buildMockupPrompt(translator("en"), ORDER_DESK);

  expect(prompt).toContain("order-desk-2");
  expect(prompt).toContain('"Order desk"');
  expect(prompt).toContain("A back office for orders");
  expect(prompt.split("\n")).toContain(
    "- mockups/order-desk-2/references/sketch.png",
  );
  expect(prompt.split("\n")).toContain(
    "- mockups/order-desk-2/references/brief.pdf",
  );
});

it("leaves out the description and the reference list when there are none (fails on an empty What it is line or a Reference files heading over no file)", () => {
  const prompt = buildMockupPrompt(translator("en"), {
    ...ORDER_DESK,
    description: "   ",
    references: [],
  });

  expect(prompt.split("\n")).toHaveLength(1);
  expect(prompt).not.toContain("What it is");
  expect(prompt).not.toContain("Reference files");
  expect(prompt).not.toContain("- ");
});

it("names the connection and its access, and the screens ticked for a new one (fails on a request that drops the access, a read-write connection worded as read, or screens named for a connection that has none)", () => {
  const t = translator("en");
  const withScreens = buildMockupPrompt(t, {
    ...ORDER_DESK,
    database: {
      connection: "erp",
      access: "read-write",
      screens: ["orders", "customers"],
    },
  });
  const existing = buildMockupPrompt(t, {
    ...ORDER_DESK,
    database: { connection: "crm", access: "read", screens: [] },
  });

  expect(withScreens).toContain("connection erp, access read-write");
  expect(withScreens).toContain("orders, customers");
  expect(existing).toContain("connection crm, access read.");
  expect(existing).not.toContain("Screens");
});

it("is written from the locale: the French request keeps the command and the values, and says the rest in French (fails on a sentence that is not in fr-FR, or a value changed by the locale)", () => {
  const prompt = buildMockupPrompt(translator("fr"), {
    ...ORDER_DESK,
    database: { connection: "erp", access: "read", screens: ["orders"] },
  });

  expect(prompt.startsWith("/dms-mockup Remplir la maquette")).toBe(true);
  expect(prompt).toContain("« Order desk »");
  expect(prompt).toContain("Ce que c’est : A back office for orders");
  expect(prompt).toContain("Fichiers de référence à lire d’abord :");
  expect(prompt).toContain("connexion dms-database erp, accès read");
  expect(prompt).toContain("Écrans à dessiner depuis ses tables : orders.");
});
