// @vitest-environment jsdom
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  type App,
  type Component,
  type VNodeChild,
  onMounted,
  onUnmounted,
  ref,
} from "vue";
import { defu } from "defu";
import dmsAppConfig from "../layers/dms-layout/app/app.config";
import type { DataType } from "../layers/dms-core/app/composables/data-types/useDataType";
import { isObject } from "../layers/dms-core/app/utils/type-check";
import { childOf } from "../layers/dms-ui/app/entries/composables/data-types/cellHelpers";
import StatusPill from "../layers/dms-ui/app/components/status-pill/StatusPill.vue";
import InstantSaveBadge from "../layers/dms-ui/app/components/save-bar/InstantSaveBadge.vue";
import CardPanel from "../layers/dms-ui/app/components/card/CardPanel.vue";
import SectionPanel from "../layers/dms-ui/app/components/section/SectionPanel.vue";
import NavCard from "../layers/dms-ui/app/components/card/NavCard.vue";
import RecordCard from "../layers/dms-ui/app/components/record-card/RecordCard.vue";
import MasterDetail from "../layers/dms-ui/app/components/master-detail/MasterDetail.vue";
import StatCell from "../layers/dms-ui/app/entries/components/stat/StatCell";
import BlockStatus from "../layers/dms-ui/app/entries/components/blocks/BlockStatus";
import SegmentedControl from "../layers/dms-ui/app/components/segmented/SegmentedControl.vue";
import CopyButton from "../layers/dms-ui/app/components/copy/CopyButton.vue";
import ListRow from "../layers/dms-ui/app/components/list-row/ListRow.vue";
import RowButton from "../layers/dms-ui/app/components/row-button/RowButton.vue";
import GridTable from "../layers/dms-ui/app/components/grid-table/GridTable.vue";
import DropZone from "../layers/dms-ui/app/components/drop-zone/DropZone.vue";
import RadioRow from "../layers/dms-ui/app/components/radio-row/RadioRow.vue";
import FieldRow from "../layers/dms-ui/app/components/field-row/FieldRow.vue";
import ChipGroup from "../layers/dms-ui/app/entries/components/form/ChipGroup";
import FormSectionNav from "../layers/dms-ui/app/entries/components/form/FormSectionNav";
import TableTabs from "../layers/dms-ui/app/entries/components/table/TableTabs";
import {
  DMS_ATOMS,
  type DmsAtomKey,
  atomMarks,
  monoBadge,
} from "../layers/dms-ui/app/entries/utils/atoms";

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
  return childOf(formatter(value, "en", options, row));
}

const firstChild = (host: HTMLElement) =>
  host.firstElementChild ? [host.firstElementChild] : [];
const drawnByOne = (
  name: string,
  render: () => VNodeChild,
): AtomRendering[] => [{ name, render, roots: firstChild }];
const grandChildren = (host: HTMLElement) => [
  ...(host.firstElementChild?.children ?? []),
];

const withText = (text: string) => (host: HTMLElement) =>
  [...host.querySelectorAll("span, code")].filter(
    (element) => element.textContent?.trim() === text,
  );

const PILL_VARIANTS = ["soft", "outline", "text"] as const;
const MONO_BADGES = ["chip", "tag", "pill"] as const;
const PILL_SIZES = ["sm", "md"] as const;
const SAVE_STATES = ["idle", "saving", "saved", "error"] as const;

/**
 * `controls` selects the hidden native controls inside an atom's root that
 * carry its marker for the design-system lint but take none of its slot classes.
 */
const ATOMS: {
  key: DmsAtomKey;
  controls?: string;
  renderings: AtomRendering[];
}[] = [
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
      ...MONO_BADGES.map((variant) => ({
        name: `a mono ${variant}: a session's IP, a notification's source, the modules page's owner pill`,
        render: () => h("code", monoBadge(variant), "10.0.0.1"),
        roots: firstChild,
      })),
      {
        name: "DmsSegmentedControl's count",
        render: () =>
          h(SegmentedControl, {
            items: [{ value: "30d", label: "30D", count: 3 }],
            modelValue: "30d",
          }),
        roots: withText("3"),
      },
      {
        name: "DmsNavCard's module tag",
        render: () =>
          h(NavCard, {
            title: "Plans",
            to: "/plans",
            icon: "i-ph-tag",
            tag: "SaaS",
          }),
        roots: withText("SaaS"),
      },
      ...[true, false].map((active) => ({
        name: `a table tab's count, ${active ? "active" : "idle"}`,
        render: () =>
          h(TableTabs, {
            tabs: [
              { id: "all", label: "All", count: 7 },
              { id: "open", label: "Open", count: 5 },
            ],
            modelValue: active ? "all" : "open",
          }),
        roots: withText("7"),
      })),
    ],
  },
  {
    key: "card",
    renderings: [
      ...[
        {},
        { variant: "elevated" as const },
        { interactive: true },
        { selected: true },
      ].map((props) => ({
        name: `DmsCardPanel ${JSON.stringify(props)}`,
        render: () => h(CardPanel, props, () => "Body"),
        roots: firstChild,
      })),
      {
        name: "DmsCardPanel with a head and a foot",
        render: () =>
          h(
            CardPanel,
            { title: "Usage" },
            { default: () => "Body", footer: () => "Foot" },
          ),
        roots: firstChild,
      },
      {
        name: "DmsSectionPanel",
        render: () => h(SectionPanel, {}, () => "Rows"),
        roots: (host) => [...host.querySelectorAll("section > div")],
      },
      {
        name: "DmsStatCell md",
        render: () =>
          h(StatCell, { size: "md", eyebrow: "Revenue", value: 12 }),
        roots: firstChild,
      },
      {
        name: "DmsNavCard",
        render: () =>
          h(NavCard, { title: "Settings", to: "/settings", icon: "i-ph-gear" }),
        roots: firstChild,
      },
      {
        name: "DmsRecordCard",
        render: () => h(RecordCard, { title: "Order 12" }),
        roots: firstChild,
      },
      {
        name: "DmsMasterDetail, its list and its detail",
        render: () =>
          h(MasterDetail, {
            items: [{ value: "a", label: "A" }],
            modelValue: "a",
          }),
        roots: (host) => [...host.querySelectorAll(".grid > div")],
      },
      {
        name: "a block's status in a card",
        render: () => h(BlockStatus, { card: true, state: "error" }),
        roots: firstChild,
      },
    ],
  },
  {
    key: "segmentedControl",
    renderings: (["default", "mono"] as const).map((variant) => ({
      name: `DmsSegmentedControl ${variant}`,
      render: () =>
        h(SegmentedControl, {
          items: [
            { value: "7d", label: "7D" },
            { value: "30d", label: "30D", count: 3 },
          ],
          modelValue: "7d",
          variant,
        }),
      roots: firstChild,
    })),
  },
  {
    key: "chipGroup",
    renderings: [
      {
        name: "DmsChipGroup",
        render: () =>
          h(ChipGroup, {
            items: [{ value: "all", label: "All", count: 4 }],
            selected: ["all"],
            label: "Category",
          }),
        roots: firstChild,
      },
    ],
  },
  {
    key: "copyButton",
    renderings: [
      {
        name: "DmsCopyButton",
        render: () => h(CopyButton, { value: "key-1" }),
        roots: firstChild,
      },
    ],
  },
  {
    key: "masterDetail",
    renderings: [
      {
        name: "DmsMasterDetail",
        render: () =>
          h(MasterDetail, {
            items: [{ value: "a", label: "A" }],
            modelValue: "a",
          }),
        roots: firstChild,
      },
    ],
  },
  {
    key: "listRow",
    renderings: [
      {
        name: "DmsListRow",
        render: () =>
          h(ListRow, { title: "Immediate upgrade", interactive: true }),
        roots: firstChild,
      },
    ],
  },
  {
    key: "rowButton",
    renderings: drawnByOne("DmsRowButton", () =>
      h(RowButton, null, () => "Open"),
    ),
  },
  {
    key: "dropZone",
    controls: "input[type=file]",
    renderings: drawnByOne("DmsDropZone", () =>
      h(DropZone, null, () => "Drop files"),
    ),
  },
  {
    key: "gridTable",
    renderings: drawnByOne("DmsGridTable", () =>
      h(GridTable, null, { tbody: () => h("tr", [h("td", "Row")]) }),
    ),
  },
  {
    key: "radioRow",
    controls: "input[type=radio]",
    renderings: drawnByOne("DmsRadioRow", () =>
      h(RadioRow, { value: "a", name: "choice" }, { label: () => "A" }),
    ),
  },
  {
    key: "fieldRow",
    controls: "label",
    renderings: drawnByOne("DmsFieldRow", () =>
      h(FieldRow, { label: "Email", labelFor: "email" }),
    ),
  },
  {
    key: "formSectionNav",
    renderings: (["list", "chips"] as const).map((variant) => ({
      name: `a form's section nav as ${variant}`,
      render: () =>
        h(FormSectionNav, {
          sections: [
            { id: "sender", label: "Sender", entries: [], fieldIds: [] },
          ],
          states: {},
          activeId: "sender",
          variant,
          anchorId: (id: string) => id,
        }),
      roots: firstChild,
    })),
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

function stubAppConfigFromLayers(...layers: object[]) {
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
  vi.stubGlobal("computed", computed);
  vi.stubGlobal("ref", ref);
  vi.stubGlobal("onMounted", onMounted);
  vi.stubGlobal("onUnmounted", onUnmounted);
  vi.stubGlobal("useI18n", () => ({
    t: (key: string) => key,
    locale: { value: "en" },
  }));
  vi.stubGlobal("useDefinedFunctions", () => ({
    getFunction: () => undefined,
  }));
  vi.stubGlobal("useTranslation", () => ({
    processI18n: (text: string) => text,
  }));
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

describe.each(ATOMS)("ui.$key", ({ key, controls, renderings }) => {
  const marker = `v4p-${key}`;
  const root: string = DMS_ATOMS[key].root;

  it.each(renderings.map((rendering) => [rendering.name, rendering]))(
    "reaches %s",
    async (_name, rendering) => {
      stubAppConfigFromLayers({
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
    "marks exactly the roots it reaches in %s",
    async (_name, rendering) => {
      stubAppConfigFromLayers({
        ui: { [key]: { compoundVariants: [{ class: { [root]: marker } }] } },
      });
      const elements = [...(await rendered(rendering)).querySelectorAll("*")];
      const marked = elements.filter(
        (element) =>
          atomMarks(element).some((mark) => mark.atom === key) &&
          !(controls && element.matches(controls)),
      );

      expect(marked.length).toBeGreaterThan(0);
      expect(marked).toEqual(
        elements.filter((element) => element.classList.contains(marker)),
      );
    },
  );

  it.each(renderings.map((rendering) => [rendering.name, rendering]))(
    "leaves %s as the DMS draws it when only the DMS sets the key",
    async (_name, rendering) => {
      stubAppConfigFromLayers();
      const withDefaults = (await rendered(rendering)).innerHTML;
      app?.unmount();
      vi.stubGlobal("useDmsAppConfig", () => ({}));

      expect(withDefaults).toBe((await rendered(rendering)).innerHTML);
    },
  );
});

it("styles DmsCardPanel's head, body and foot through ui.card", async () => {
  stubAppConfigFromLayers({
    ui: {
      card: { slots: { header: "x-head", body: "x-body", footer: "x-foot" } },
    },
  });
  const host = await rendered({
    name: "DmsCardPanel with a head and a foot",
    render: () =>
      h(
        CardPanel,
        { title: "Usage" },
        { default: () => "Body", footer: () => "Foot" },
      ),
    roots: firstChild,
  });

  expect(
    [...(host.firstElementChild?.children ?? [])].map((part) =>
      ["x-head", "x-body", "x-foot"].find((marker) =>
        part.classList.contains(marker),
      ),
    ),
  ).toEqual(["x-head", "x-body", "x-foot"]);
});
