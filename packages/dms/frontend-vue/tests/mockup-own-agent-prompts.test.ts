import { createI18n } from "vue-i18n";
import { expect, it } from "vitest";
import ui from "../layers/dms-ui/app/entries/i18n/locales/ui-en-GB.json";
import fr from "../layers/dms-ui/app/entries/i18n/locales/ui-fr-FR.json";
import {
  mockupCommand,
  ownAgentPrompts,
  type OwnAgentMockup,
} from "../layers/dms-ui/app/entries/mockups/ownAgent";

function translator(locale: "en" | "fr") {
  const i18n = createI18n({
    legacy: false,
    locale,
    messages: { en: ui, fr },
  });
  return (key: string, named?: Record<string, string>) =>
    named ? i18n.global.t(key, named) : i18n.global.t(key);
}

const DEMO: OwnAgentMockup = {
  mockup: { name: "demo" },
  build: "BUILD COMMAND",
  resolve: "RESOLVE COMMAND",
};

const byKind = (prompts: ReturnType<typeof ownAgentPrompts>) =>
  Object.fromEntries(prompts.map((prompt) => [prompt.kind, prompt.text]));

it("writes the modify prompt as the plugin's skill expects it, in each locale, with the name quoted (fails on a name left unquoted, a command that is not /antelopejs:dms-mockup, or a placeholder for what to change that is not in the locale)", () => {
  expect(byKind(ownAgentPrompts(translator("fr"), DEMO)).modify).toBe(
    '/antelopejs:dms-mockup Modifie la maquette "demo" : <ce que tu veux>',
  );
  expect(byKind(ownAgentPrompts(translator("en"), DEMO)).modify).toBe(
    '/antelopejs:dms-mockup Modify the mockup "demo": <what you want>',
  );
});

it("quotes a name that has a title the way the viewer's copy modal does, the name first and the title after it (fails on a title that replaces the folder name the skill looks the mockup up by)", () => {
  const prompts = ownAgentPrompts(translator("en"), {
    ...DEMO,
    mockup: { name: "shop-admin", title: "Shop admin" },
  });

  expect(byKind(prompts).modify).toBe(
    '/antelopejs:dms-mockup Modify the mockup "shop-admin" (Shop admin): <what you want>',
  );
});

it("offers the build and resolve commands the viewer's buttons copy, untouched, then the comments of the page on screen when one is (fails on a panel that words them its own way, so the menu and the panel disagree, or a page prompt over the Overview)", () => {
  const t = translator("en");

  const overview = ownAgentPrompts(t, DEMO);
  const onPage = ownAgentPrompts(t, { ...DEMO, page: { title: "Orders" } });

  expect(overview.map((prompt) => prompt.kind)).toEqual([
    "modify",
    "build",
    "resolve",
  ]);
  expect(byKind(overview).build).toBe("BUILD COMMAND");
  expect(byKind(overview).resolve).toBe("RESOLVE COMMAND");
  expect(onPage.map((prompt) => prompt.kind)).toEqual([
    "modify",
    "build",
    "resolve",
    "resolve-page",
  ]);
  expect(byKind(onPage)["resolve-page"]).toMatch(
    /^\/antelopejs:dms-mockup Resolve the open comments of the page "Orders" of the mockup "demo": /,
  );
});

it("builds the command for a mockup with the build skill, and names the page or pages it builds when it has them (fails on a build led by the other skill, or a variant that loses the mockup's name)", () => {
  const t = translator("fr");

  expect(mockupCommand(t, { name: "demo" }, { source: "build" }, [])).toBe(
    '/antelopejs:dms-mockup-build Construis la maquette "demo"',
  );
  expect(
    mockupCommand(
      t,
      { name: "demo" },
      { source: "build", target: { pageRef: "/orders" } },
      [],
    ),
  ).toMatch(
    /^\/antelopejs:dms-mockup-build Construis la maquette "demo" dans la page existante \/orders\./,
  );
  expect(
    mockupCommand(t, { name: "demo" }, { source: "resolve-comments" }, []),
  ).toMatch(
    /^\/antelopejs:dms-mockup Résous les commentaires ouverts de la maquette "demo" : /,
  );
});

it("names every page a mockup of an existing app builds, behind the build skill's command (fails on a pages build led by the other skill, or one that names only the mockup)", () => {
  const command = mockupCommand(
    translator("en"),
    { name: "demo" },
    { source: "build" },
    [
      {
        title: "Orders",
        built: {
          kind: "copy",
          ref: "/orders",
          builtChanged: false,
          editedLocally: false,
          localBlocks: [],
        },
      },
      { title: "Forecast" },
    ],
  );

  expect(command).toMatch(
    /^\/antelopejs:dms-mockup-build Build the mockup "demo": build the pages "Orders", "Forecast"\./,
  );
});

it("offers general prompts with a placeholder in place of the name, and one to create a mockup, in each locale (fails on a name from a mockup that is not open, a placeholder that is not in the locale, or a missing create prompt)", () => {
  const { resolve: frenchResolve, ...french } = byKind(
    ownAgentPrompts(translator("fr"), undefined),
  );
  const { resolve: englishResolve, ...english } = byKind(
    ownAgentPrompts(translator("en"), undefined),
  );

  expect(french).toEqual({
    create: "/antelopejs:dms-mockup Crée une maquette : <ce que tu veux>",
    modify:
      '/antelopejs:dms-mockup Modifie la maquette "<nom>" : <ce que tu veux>',
    build: '/antelopejs:dms-mockup-build Construis la maquette "<nom>"',
  });
  expect(frenchResolve).toMatch(
    /^\/antelopejs:dms-mockup Résous les commentaires ouverts de la maquette "<nom>" : /,
  );
  expect(english).toEqual({
    create: "/antelopejs:dms-mockup Create a mockup: <what you want>",
    modify:
      '/antelopejs:dms-mockup Modify the mockup "<name>": <what you want>',
    build: '/antelopejs:dms-mockup-build Build the mockup "<name>"',
  });
  expect(englishResolve).toMatch(
    /^\/antelopejs:dms-mockup Resolve the open comments of the mockup "<name>": /,
  );
});
