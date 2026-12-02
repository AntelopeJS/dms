/** The files of a frontend layer, by path relative to the layer. */
export type LayerFiles = Readonly<Record<string, string | Buffer>>;

export interface ThemeLayerFixture {
  readonly name: string;
  /** Undefined for a project without a frontend layer. */
  readonly files: LayerFiles | undefined;
}

function svgLogo(fill: string): string {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8"><rect width="8" height="8" fill="${fill}"/></svg>\n`;
}

function pngLogo(seed: number): Buffer {
  return Buffer.from([
    0x89,
    0x50,
    0x4e,
    0x47,
    0x0d,
    0x0a,
    0x1a,
    0x0a,
    0,
    0,
    0,
    13,
    seed,
  ]);
}

const ICON = Buffer.from([0x00, 0x00, 0x01, 0x00, 0x01, 0x00]);

const PLAIN_ENTRY = `import type { DmsFrontendModule } from "#dms/frontend-module";

const projectFrontend: DmsFrontendModule = {
  setup() {},
};

export default projectFrontend;
`;

/** A project whose theme stylesheet is there and empty, as the builder scaffolded it. */
const SCENARIO = {
  "dms.frontend.ts": `import "./app/assets/css/theme.css";\n${PLAIN_ENTRY}`,
  "app/assets/css/theme.css": "",
} satisfies LayerFiles;

/** A module's playground whose app config names an e-mail logo on another host. */
const MAILING_PLAYGROUND = {
  "dms.frontend.ts": PLAIN_ENTRY,
  "app/app.config.ts": `export default defineDmsAppConfig({
  branding: {
    logo: {
      email: { light: "https://www.example.com/playground/email-logo.png" },
    },
  },
});
`,
} satisfies LayerFiles;

export const CONSOLE_STYLESHEET = `/* Keep the DMS order of the cascade layers when this stylesheet loads first. */
@layer theme, base, dms, components, utilities;

/* The console's accent palette, which the primary role names. */
:root {
\t--color-cloud-50: #f5f3ff;
\t--color-cloud-100: #ede9fe;
\t--color-cloud-200: #ddd6fe;
\t--color-cloud-300: #c4b5fd;
\t--color-cloud-400: #a78bfa;
\t--color-cloud-500: #8b5cf6;
\t--color-cloud-600: #7c3aed;
\t--color-cloud-700: #6d28d9;
\t--color-cloud-800: #5b21b6;
\t--color-cloud-900: #4c1d95;
\t--color-cloud-950: #2e1065;
}

:root {
\t--dms-assistant-halo: 0 0 0 6px
\t\tcolor-mix(in srgb, var(--ui-color-secondary-600) 10%, transparent);
\t--dms-assistant-tint: color-mix(
\t\tin srgb,
\t\tvar(--ui-color-secondary-600) 8%,
\t\ttransparent
\t);
\t--dms-assistant-line: color-mix(
\t\tin srgb,
\t\tvar(--ui-color-secondary-600) 30%,
\t\ttransparent
\t);
}
:root.dark {
\t--dms-assistant-halo: 0 0 0 8px
\t\tcolor-mix(in srgb, var(--ui-color-secondary-400) 9%, transparent);
\t--dms-assistant-tint: color-mix(
\t\tin srgb,
\t\tvar(--ui-color-secondary-400) 12%,
\t\ttransparent
\t);
\t--dms-assistant-line: color-mix(
\t\tin srgb,
\t\tvar(--ui-color-secondary-400) 40%,
\t\ttransparent
\t);
}

@layer utilities {
\t/* Figures read at a glance follow the primary role. */
\t.console-accent {
\t\tcolor: var(--ui-color-primary-700);
\t}
\t:root.dark .console-accent {
\t\tcolor: var(--ui-color-primary-300);
\t}

\t.console-kpi-wrap p.truncate {
\t\toverflow: visible;
\t\ttext-overflow: clip;
\t\twhite-space: normal;
\t}

\t.console-card > :first-child {
\t\tflex-wrap: wrap;
\t}
\t.console-card > :first-child > :nth-child(2) {
\t\tflex-basis: auto;
\t\twidth: fit-content;
\t\tmax-width: calc(100% - 44px);
\t}
}
`;

/** An internal console: a palette of its own, the assistant formulas copied for another role, logos and icons. */
const CONSOLE = {
  "dms.frontend.ts": `import type { DmsFrontendModule } from '#dms/frontend-module'
import './app/assets/css/console.css'

const frontendModule: DmsFrontendModule = {
\tcomponentPrefix: 'DmsConsole',
\tsetup() {},
}

export default frontendModule
`,
  "app/assets/css/console.css": CONSOLE_STYLESHEET,
  "app/app.config.ts": `export default defineDmsAppConfig({
\tbranding: {
\t\tlogo: {
\t\t\talt: 'Console',
\t\t\tdefault: {
\t\t\t\tlight: '/images/console-logo/light.svg',
\t\t\t\tdark: '/images/console-logo/dark.svg',
\t\t\t},
\t\t\tcollapsed: {
\t\t\t\tlight: '/images/console-logo/icon.svg',
\t\t\t\tdark: '/images/console-logo/icon.svg',
\t\t\t},
\t\t},
\t},
\tui: {
\t\ticons: {},
\t\tcolors: {
\t\t\tprimary: 'cloud',
\t\t\tsecondary: 'dms',
\t\t\tneutral: 'neutral',
\t\t},
\t},
})
`,
  "public/images/console-logo/light.svg": svgLogo("#111111"),
  "public/images/console-logo/dark.svg": svgLogo("#eeeeee"),
  "public/images/console-logo/icon.svg": svgLogo("#7c3aed"),
  "public/favicon.ico": ICON,
  "public/favicon.svg": svgLogo("#7c3aed"),
  "public/favicon-96x96.png": pngLogo(1),
  "public/apple-touch-icon.png": pngLogo(2),
} satisfies LayerFiles;

export const CLIENT_A_STYLESHEET = `/*
 * Project tokens over the DMS stylesheet. Unlayered, they override the DMS
 * defaults that live in its \`dms\` cascade layer.
 */
:root {
  --font-sans: Roboto, system-ui, sans-serif;
  --font-mono: "JetBrains Mono", monospace;

  /* Card elevation */
  --shadow-card: 0 1px 2px rgb(24 24 27 / 0.04),
    0 8px 30px -12px rgb(24 24 27 / 0.1);
  --shadow-tile: 0 1px 2px rgb(24 24 27 / 0.06),
    0 2px 8px -4px rgb(24 24 27 / 0.12);

  --color-brand-50: #ecfdf5;
  --color-brand-100: #d1fae5;
  --color-brand-200: #a7f3d0;
  --color-brand-300: #6ee7b7;
  --color-brand-400: #34d399;
  --color-brand-500: #10b981;
  --color-brand-600: #059669;
  --color-brand-700: #047857;
  --color-brand-800: #065f46;
  --color-brand-900: #064e3b;
  --color-brand-950: #022c22;
}

:root:not(.dark) {
  --ui-primary: black;
}
.dark {
  --ui-primary: white;
}

input:focus,
[type="text"]:focus,
[type="email"]:focus,
textarea:focus,
select:focus {
  border-color: var(--ui-primary) !important;
}

input:-webkit-autofill,
input:-webkit-autofill:focus {
  transition:
    background-color 600000s 0s,
    color 600000s 0s;
}

input[data-autocompleted] {
  background-color: transparent !important;
}

.active-route {
  font-weight: 600;
}

details > summary {
  list-style: none;
}

details > summary::-webkit-details-marker {
  display: none;
}

.scrollbar-hide::-webkit-scrollbar {
  display: none;
}

.scrollbar-hide {
  -ms-overflow-style: none;
  scrollbar-width: none;
}

.print-area {
  outline: 1px dashed transparent;
}

.print-area:hover {
  outline-color: var(--ui-border);
}

.print-width {
  width: 210mm;
}

.print {
  font-size: 12px;
}

button {
  cursor: pointer;
}
`;

/** A client project: fonts, shadows and a palette of its own, the primary pinned per mode, application CSS, component settings, roles outside the seven. */
const CLIENT_A = {
  "dms.frontend.ts": `import { type Component, defineAsyncComponent } from "vue";
import type { DmsFrontendModule } from "#dms/frontend-module";
import "@vuepic/vue-datepicker/dist/main.css";
import "./app/assets/css/main.css";

const components = import.meta.glob<{ default: Component }>("./app/components/**/*.vue");

const projectFrontend: DmsFrontendModule = {
  setup(sdk) {
    for (const [path, loader] of Object.entries(components)) {
      sdk.registerComponent(path, defineAsyncComponent(async () => (await loader()).default));
    }
  },
} satisfies LayerFiles;

export default projectFrontend;
`,
  "app/assets/css/main.css": CLIENT_A_STYLESHEET,
  "app/app.config.ts": `export default defineDmsAppConfig({
  ui: {
    badge: {
      variants: {
        color: {
          tertiary: "",
          quaternary: "",
        },
      },
    },
    avatar: {
      variants: {
        size: {
          "4xl": {
            root: "size-16",
          },
        },
      },
    },
    colors: {
      primary: "brand",
      info: "sky",
      neutral: "neutral",
      tertiary: "fuchsia",
      quaternary: "indigo",
    },
    calendar: {
      slots: {
        cellTrigger: "data-today:not-data-[selected]:bg-primary!",
      },
    },
  },
  branding: {
    logo: {
      default: {
        light: "/img/brand/logo-text-dark.svg",
        dark: "/img/brand/logo-text-light.svg",
      },
      collapsed: {
        light: "/img/brand/icon.svg",
        dark: "/img/brand/icon.svg",
      },
    },
  },
});
`,
  "public/img/brand/logo-text-dark.svg": svgLogo("#222222"),
  "public/img/brand/logo-text-light.svg": svgLogo("#dddddd"),
  "public/img/brand/icon.svg": svgLogo("#10b981"),
  "public/img/specimen.png": pngLogo(3),
  "public/favicon.ico": ICON,
  "public/favicon-32x32.png": pngLogo(4),
  "public/apple-touch-icon.png": pngLogo(5),
};

/** A client project: two Tailwind palettes for roles, and PNG logos. */
const CLIENT_B = {
  "dms.frontend.ts": PLAIN_ENTRY,
  "app/app.config.ts": `export default defineDmsAppConfig({
  ui: {
    colors: {
      primary: "blue",
      info: "sky",
    },
  },
  branding: {
    logo: {
      default: {
        light: "/img/brand/logo-light.png",
        dark: "/img/brand/logo-dark.png",
      },
    },
  },
});
`,
  "public/img/brand/logo-light.png": pngLogo(6),
  "public/img/brand/logo-dark.png": pngLogo(7),
} satisfies LayerFiles;

/** A client project whose layer registers components and has no theme. */
const CLIENT_C = {
  "dms.frontend.ts": `import { defineAsyncComponent, type Component } from 'vue';
import type { DmsFrontendModule } from '#dms/frontend-module';

const frontendModule: DmsFrontendModule = {
  setup(sdk) {
    sdk.registerComponent('Gauge', defineAsyncComponent(async () => ({}) as Component));
  },
} satisfies LayerFiles;

export default frontendModule;
`,
};

/**
 * The seven theme layers the V9 probe of the design system study migrated,
 * anonymised: their files keep the structure, the selectors, the value
 * formats and the app config keys of the projects they come from, with
 * neutral names, Tailwind palette values and placeholder images.
 */
export const THEME_LAYERS: readonly ThemeLayerFixture[] = [
  { name: "scenario-app", files: SCENARIO },
  { name: "template", files: undefined },
  { name: "mailing-playground", files: MAILING_PLAYGROUND },
  { name: "console", files: CONSOLE },
  { name: "client-a", files: CLIENT_A },
  { name: "client-b", files: CLIENT_B },
  { name: "client-c", files: CLIENT_C },
];
