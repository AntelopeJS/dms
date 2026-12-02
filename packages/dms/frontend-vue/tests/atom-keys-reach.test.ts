// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  createApp,
  defineComponent,
  h,
  nextTick,
  type App,
  type Component,
  type VNodeChild,
} from "vue";
import { defu } from "defu";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import StatusPill from "../layers/dms-ui/app/components/status-pill/StatusPill.vue";
import InstantSaveBadge from "../layers/dms-ui/app/components/save-bar/InstantSaveBadge.vue";
import {
  DMS_ATOMS,
  type DmsAtomKey,
} from "../layers/dms-ui/app/entries/utils/atoms";

/**
 * One way an atom is drawn, and how to find its outermost elements in what
 * it rendered.
 */
interface AtomRendering {
  name: string;
  render: () => VNodeChild;
  roots: (host: HTMLElement) => Element[];
}

const formatters = new Map<string, NonNullable<DataType["formatter"]>>();

type CellFormatter = NonNullable<DataType["formatter"]>["default"];

function cell(
  id: string,
  value: Parameters<CellFormatter>[0],
  options: Parameters<CellFormatter>[2],
  row: Parameters<CellFormatter>[3] = {},
) {
  const formatter = formatters.get(id)?.default;
  if (!formatter) throw new Error(`No formatter registered for ${id}`);
  return formatter(value, "en", options, row);
}

const firstChild = (host: HTMLElement) =>
  host.firstElementChild ? [host.firstElementChild] : [];
const grandChildren = (host: HTMLElement) => [
  ...(host.firstElementChild?.children ?? []),
];

const PILL_VARIANTS = ["soft", "outline", "text"] as const;
const PILL_SIZES = ["sm", "md"] as const;
const SAVE_STATES = ["idle", "saving", "saved", "error"] as const;

/** The renderings of each atom whose key reaches them. */
const ATOMS: { key: DmsAtomKey; renderings: AtomRendering[] }[] = [
  {
    key: "badge",
    renderings: [
      ...PILL_VARIANTS.flatMap((variant) =>
        PILL_SIZES.map((size) => ({
          name: `DmsStatusPill ${variant} ${size}`,
          render: () =>
            h(StatusPill, { tone: "success", label: "Paid", variant, size }),
          roots: firstChild,
        })),
      ),
      {
        name: "DmsStatusPill with an icon and a custom color",
        render: () =>
          h(StatusPill, { tone: "violet", label: "Beta", icon: "i-ph-flask" }),
        roots: firstChild,
      },
      {
        name: "pills cell: a role, an item in its tone",
        render: () =>
          cell("pills", ["Admin", { label: "Owner", tone: "primary" }], {}),
        roots: grandChildren,
      },
      {
        name: "pills cell: the owner's filled pill",
        render: () =>
          cell(
            "pills",
            [],
            {
              exclusive: { field: "owner", label: "Owner", icon: "i-ph-crown" },
            },
            { owner: true },
          ),
        roots: firstChild,
      },
      {
        name: "tags cell",
        render: () => cell("tags", ["urgent", "billing"], {}),
        roots: grandChildren,
      },
      {
        name: "status cell",
        render: () => cell("status", true, {}),
        roots: firstChild,
      },
      ...SAVE_STATES.map((state) => ({
        name: `DmsInstantSaveBadge ${state}`,
        render: () => h(InstantSaveBadge, { state }),
        roots: firstChild,
      })),
    ],
  },
];

const IconStub = defineComponent({
  props: { name: { type: String, default: undefined } },
  setup: (props) => () => h("i", { "data-icon": props.name }),
});

let app: App | undefined;

async function rendered(rendering: AtomRendering): Promise<HTMLElement> {
  const host = document.createElement("div");
  const Root: Component = defineComponent({
    setup: () => () => rendering.render(),
  });
  app = createApp(Root);
  app.component("UIcon", IconStub);
  app.mount(host);
  await nextTick();
  return host;
}

/** The app config the renderer builds: copies of the layers merged, highest first. */
function useLayers(...layers: object[]) {
  const merged = defu(
    {},
    ...[...layers, dmsAppConfig].map((layer) => structuredClone(layer)),
  );
  vi.stubGlobal("useDmsAppConfig", () => merged);
}

beforeAll(async () => {
  vi.stubGlobal("h", h);
  vi.stubGlobal("isObject", isObject);
  for (const name of [
    "formatNumber",
    "formatPrice",
    "formatPercentage",
    "formatDate",
    "getBooleanLabel",
  ])
    vi.stubGlobal(name, () => "");
  vi.stubGlobal("useI18n", () => ({ t: (key: string) => key }));
  vi.stubGlobal("useDmsApp", () => ({
    $i18n: { t: (key: string) => key, locale: { value: "en" } },
  }));
  vi.stubGlobal("useDataTypes", () => ({
    registerDataType: (dataType: DataType) => {
      if (dataType.formatter) formatters.set(dataType.id, dataType.formatter);
    },
  }));
  const { registerDefaultDataTypes } =
    await import("../layers/dms-ui/app/entries/composables/data-types/registerDefaults");
  registerDefaultDataTypes();
});

afterEach(() => {
  app?.unmount();
  app = undefined;
});

describe.each(ATOMS)("ui.$key", ({ key, renderings }) => {
  const marker = `v4p-${key}`;
  const root: string = DMS_ATOMS[key].root;

  it.each(renderings.map((rendering) => [rendering.name, rendering]))(
    "reaches %s",
    async (_name, rendering) => {
      useLayers({
        ui: { [key]: { compoundVariants: [{ class: { [root]: marker } }] } },
      });
      const roots = rendering.roots(await rendered(rendering));

      expect(roots.length).toBeGreaterThan(0);
      expect(
        roots.filter((element) => !element.classList.contains(marker)),
      ).toEqual([]);
    },
  );

  it.each(renderings.map((rendering) => [rendering.name, rendering]))(
    "leaves %s as the DMS draws it when only the DMS sets the key",
    async (_name, rendering) => {
      useLayers();
      const withDefaults = (await rendered(rendering)).innerHTML;
      app?.unmount();
      vi.stubGlobal("useDmsAppConfig", () => ({}));

      expect(withDefaults).toBe((await rendered(rendering)).innerHTML);
    },
  );
});
