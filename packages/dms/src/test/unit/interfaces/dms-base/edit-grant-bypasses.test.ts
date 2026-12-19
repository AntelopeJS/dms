import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { assert, expect } from "chai";
import { z } from "zod";
import * as pageImpl from "../../../../implementations/dms/page";
import * as permissionsImpl from "../../../../implementations/dms/permissions";
import * as permissionsResolverImpl from "../../../../implementations/dms/permissions-resolver";
import { DefaultDataTypes } from "@antelopejs/interface-dms/base/data-types/default-types";
import { Calendar } from "@antelopejs/interface-dms/base/calendar";
import { DefaultLayout } from "@antelopejs/interface-dms/base/layouts";
import { Matrix } from "@antelopejs/interface-dms/base/matrix";
import { TableView } from "@antelopejs/interface-dms/base/table-view";
import {
  ComponentBuilder,
  type ComponentFilter,
} from "@antelopejs/interface-dms/component";
import * as pageInterface from "@antelopejs/interface-dms/page";
import {
  GetPageLayoutBySlug,
  PageController,
  PageMetadata,
  pagesCategory,
  RegisterPage,
} from "@antelopejs/interface-dms/page";
import * as permissionsInterface from "@antelopejs/interface-dms/permissions";
import * as permissionsResolverInterface from "@antelopejs/interface-dms/permissions-resolver";
import { stubPageAccessModels } from "../../../helpers/page-access";
import { userFixture } from "../../../helpers/user-fixture";

const TENANT = "edit-grant-bypasses-tenant";
const PAGE_ID = "edit-grant-bypasses";
const PAGE_PERMISSION = `pages.${PAGE_ID}`;
const PAGE_EDIT_PERMISSION = `${PAGE_PERMISSION}.edit`;
const GRID_PERMISSION = `${PAGE_PERMISSION}.grid`;
const TABLE_PERMISSION = `${PAGE_PERMISSION}.table`;
const MOUNTED_PERMISSION = `${PAGE_PERMISSION}.mounted`;
const PLANNER_PERMISSION = `${PAGE_PERMISSION}.planner`;
const RENAMED_CALENDAR_PERMISSION = `${PAGE_PERMISSION}.renamedCalendar`;
const RENAMED_GRID_PERMISSION = `${PAGE_PERMISSION}.renamedGrid`;
const CHAINED_GRID_PERMISSION = `${PAGE_PERMISSION}.chainedGrid`;
const METHOD_CHAINED_GRID_PERMISSION = `${PAGE_PERMISSION}.methodChainedGrid`;
const EDIT = "edit";
const LIST = "list";
const MODULE_TITLE = "Set by the module";

const CALENDAR_OPTIONS = {
  source: {
    fetchUrl: "/api/edit-grant-bypasses/events",
    saveUrl: "/api/edit-grant-bypasses/events/save",
  },
};

const MATRIX_OPTIONS = {
  fetchUrl: "/api/edit-grant-bypasses/stock",
  saveUrl: "/api/edit-grant-bypasses/stock/save",
  rowIdKey: "id",
  columns: {
    store: {
      name: "Store",
      type: new DefaultDataTypes.StringType(),
      editable: false,
    },
  },
} satisfies Parameters<typeof Matrix>[0];

const mountedCalendar = Calendar(CALENDAR_OPTIONS);

function isComponentFilter<T>(value: unknown): value is ComponentFilter<T> {
  return typeof value === "function";
}

function chainOnFilterAsDmsSaasDoes<T extends object>(
  builder: ComponentBuilder<T>,
  transform: ComponentFilter<T>,
): ComponentBuilder<T> {
  const stored: unknown = builder["_userOnFilter"];
  const previous = isComponentFilter<T>(stored) ? stored : undefined;
  return builder.onFilter(async (permissions, options, permissionId, context) =>
    transform(
      permissions,
      previous
        ? await previous(permissions, options, permissionId, context)
        : options,
      permissionId,
      context,
    ),
  );
}

function appendSuffixThenSaveUrl<
  T extends { saveUrl?: string; searchPlaceholder?: string },
>(suffix: string): ComponentFilter<T> {
  return (_permissions, options) => ({
    ...options,
    searchPlaceholder: `${options.searchPlaceholder ?? ""}${suffix}${options.saveUrl ?? ""}`,
  });
}

class TargetsPage extends PageController(
  PAGE_ID,
  { displayName: "Edit grant bypasses", category: pagesCategory },
  DefaultLayout({
    headerActions: [
      {
        id: "schedule",
        label: "Schedule",
        target: { type: "modal", component: Calendar(CALENDAR_OPTIONS) },
      },
      {
        id: "stock",
        label: "Stock",
        target: {
          type: "drawer",
          component: new ComponentBuilder("test-panel")
            .options({})
            .child("matrix", Matrix(MATRIX_OPTIONS)),
        },
      },
      {
        id: "mounted",
        label: "Mounted",
        target: { type: "modal", component: mountedCalendar },
      },
    ],
  }),
) {
  static grid = Matrix({
    ...MATRIX_OPTIONS,
    rowActions: {
      custom: [
        {
          id: "plan",
          label: "Plan",
          target: { type: "drawer", component: Calendar(CALENDAR_OPTIONS) },
        },
      ],
    },
  });

  static table = TableView.fromSource({
    fetchUrl: MATRIX_OPTIONS.fetchUrl,
    columns: MATRIX_OPTIONS.columns,
    customButtons: [
      {
        id: "month",
        label: "Month",
        target: { type: "modal", component: Calendar(CALENDAR_OPTIONS) },
      },
    ],
  });

  static mounted = mountedCalendar;

  static planner = Calendar({
    ...CALENDAR_OPTIONS,
    customButtons: [
      {
        id: "stock",
        label: "Stock",
        target: { type: "drawer", component: Matrix(MATRIX_OPTIONS) },
      },
    ],
  });

  static renamedCalendar = Calendar(CALENDAR_OPTIONS).onFilter(
    (_permissions, options) => ({ ...options, title: MODULE_TITLE }),
  );

  static renamedGrid = Matrix(MATRIX_OPTIONS).onFilter(
    (_permissions, options) => ({
      ...options,
      searchPlaceholder: MODULE_TITLE,
    }),
  );

  static chainedGrid = chainOnFilterAsDmsSaasDoes(
    chainOnFilterAsDmsSaasDoes(
      Matrix(MATRIX_OPTIONS),
      appendSuffixThenSaveUrl("a"),
    ),
    appendSuffixThenSaveUrl("b"),
  );

  static methodChainedGrid = Matrix(MATRIX_OPTIONS)
    .chainFilter(appendSuffixThenSaveUrl("a"))
    .chainFilter(appendSuffixThenSaveUrl("b"));
}

const Saving = z.object({
  saveUrl: z.string().optional(),
  source: z.object({ saveUrl: z.string().optional() }).optional(),
  title: z.string().optional(),
  searchPlaceholder: z.string().optional(),
});

const Opened = z.object({
  target: z.object({
    component: z.object({
      options: Saving,
      children: z
        .array(
          z.object({
            id: z.string(),
            component: z.object({ options: Saving }),
          }),
        )
        .optional(),
    }),
  }),
});

const ServedLayout = z.object({
  layout: z.object({
    options: z.object({
      headerActions: z.array(Opened.extend({ id: z.string() })),
    }),
  }),
  components: z
    .record(z.string(), z.object({ options: z.unknown() }))
    .transform((components) => new Map(Object.entries(components))),
});

const OpeningGrid = z.object({
  rowActions: z.object({ custom: z.array(Opened) }),
});

const OpeningTable = z.object({ customButtons: z.array(Opened) });

const OpeningCalendar = z.object({ customButtons: z.array(Opened) });

async function servedLayout(permissions: string[]) {
  const slug = GetMetadata(TargetsPage, PageMetadata).pageInfo?.fullSlug ?? "";
  const handler = GetPageLayoutBySlug(slug);
  assert.isDefined(handler, `no layout handler registered for ${slug}`);
  const { memberModel, roleModel } = stubPageAccessModels(permissions);
  return ServedLayout.parse(
    await handler({
      user: userFixture({ _id: "edit-grant-bypasses-user" }),
      memberModel,
      roleModel,
      tenantId: TENANT,
    }),
  );
}

function headerTarget(
  layout: z.infer<typeof ServedLayout>,
  id: string,
): z.infer<typeof Opened>["target"]["component"] {
  const button = layout.layout.options.headerActions.find(
    (action) => action.id === id,
  );
  assert.isDefined(button, `no header button "${id}" served`);
  return button.target.component;
}

function componentOptions<Schema extends z.ZodType>(
  layout: z.infer<typeof ServedLayout>,
  key: string,
  schema: Schema,
): z.infer<Schema> {
  const component = layout.components.get(key);
  assert.isDefined(component, `no component "${key}" served`);
  return schema.parse(component.options);
}

async function registerTargetsPage() {
  ImplementInterface(permissionsInterface, permissionsImpl);
  ImplementInterface(permissionsResolverInterface, permissionsResolverImpl);
  ImplementInterface(pageInterface, pageImpl);
  RegisterPage()(TargetsPage);
  await new Promise((resolve) => setImmediate(resolve));
}

function unregisterTargetsPage() {
  const { pageInfo } = GetMetadata(TargetsPage, PageMetadata);
  if (pageInfo) pageInterface.internal.RegisterPage.unregister(pageInfo);
}

describe("[unit] interfaces/dms-base — edit grant bypasses", () => {
  before(registerTargetsPage);
  after(unregisterTargetsPage);

  it("serves a role that holds only the page a Calendar in a header modal without source.saveUrl (fails when a header target's block is served as declared)", async () => {
    const layout = await servedLayout([PAGE_PERMISSION]);

    expect(
      headerTarget(layout, "schedule").options.source,
    ).to.not.have.property("saveUrl");
  });

  it("serves a role that holds only the page a Matrix nested in a header drawer's block without saveUrl (fails when the filter skips the children of a target's block)", async () => {
    const layout = await servedLayout([PAGE_PERMISSION]);
    const matrix = headerTarget(layout, "stock").children?.find(
      (child) => child.id === "matrix",
    );

    assert.isDefined(matrix, "the drawer's block lost its Matrix child");
    expect(matrix.component.options).to.not.have.property("saveUrl");
  });

  it("grants a header target's block at the page's position, unless a page also mounts it (fails when a target's block holds no grant, or one other than its own position's)", async () => {
    const layout = await servedLayout([
      PAGE_PERMISSION,
      PAGE_EDIT_PERMISSION,
      `${PAGE_PERMISSION}.${LIST}`,
    ]);

    expect(headerTarget(layout, "schedule").options.source?.saveUrl).to.equal(
      CALENDAR_OPTIONS.source.saveUrl,
    );
    expect(headerTarget(layout, "mounted").options.source).to.not.have.property(
      "saveUrl",
    );
  });

  it("grants a header target's block a page also mounts at that position (fails when it is granted at the page's position)", async () => {
    const layout = await servedLayout([
      PAGE_PERMISSION,
      MOUNTED_PERMISSION,
      `${MOUNTED_PERMISSION}.${EDIT}`,
    ]);

    expect(headerTarget(layout, "mounted").options.source?.saveUrl).to.equal(
      CALENDAR_OPTIONS.source.saveUrl,
    );
  });

  it("serves a role without the Matrix's edit action the Calendar of its row action without source.saveUrl, and one holding it with it (fails when a row action's target is served as declared)", async () => {
    const readOnly = componentOptions(
      await servedLayout([GRID_PERMISSION, `${GRID_PERMISSION}.${LIST}`]),
      "grid",
      OpeningGrid,
    );
    const editor = componentOptions(
      await servedLayout([
        GRID_PERMISSION,
        `${GRID_PERMISSION}.${LIST}`,
        `${GRID_PERMISSION}.${EDIT}`,
      ]),
      "grid",
      OpeningGrid,
    );

    expect(
      readOnly.rowActions.custom[0]?.target.component.options.source,
    ).to.not.have.property("saveUrl");
    expect(
      editor.rowActions.custom[0]?.target.component.options.source?.saveUrl,
    ).to.equal(CALENDAR_OPTIONS.source.saveUrl);
  });

  it("serves a role holding a source table but no edit the Calendar of its custom button without source.saveUrl (fails when a custom button's target is served as declared)", async () => {
    const served = componentOptions(
      await servedLayout([TABLE_PERMISSION, `${TABLE_PERMISSION}.${LIST}`]),
      "table",
      OpeningTable,
    );

    expect(
      served.customButtons[0]?.target.component.options.source,
    ).to.not.have.property("saveUrl");
  });

  it("serves a role without the Calendar's edit action the Matrix of its custom button without saveUrl (fails when a calendar action's target is served as declared)", async () => {
    const served = componentOptions(
      await servedLayout([PLANNER_PERMISSION]),
      "planner",
      OpeningCalendar,
    );

    expect(
      served.customButtons[0]?.target.component.options,
    ).to.not.have.property("saveUrl");
  });
});

describe("[unit] interfaces/dms-base — edit grant under a module's onFilter", () => {
  before(registerTargetsPage);
  after(unregisterTargetsPage);

  it("runs a module's onFilter on a Calendar after its edit grant (fails when the module's filter replaces the grant)", async () => {
    const served = componentOptions(
      await servedLayout([RENAMED_CALENDAR_PERMISSION]),
      "renamedCalendar",
      Saving,
    );

    expect(served.source).to.not.have.property("saveUrl");
    expect(served.title).to.equal(MODULE_TITLE);
  });

  it("runs a module's onFilter on a Matrix after its edit grant (fails when the module's filter replaces the grant)", async () => {
    const served = componentOptions(
      await servedLayout([
        RENAMED_GRID_PERMISSION,
        `${RENAMED_GRID_PERMISSION}.${LIST}`,
      ]),
      "renamedGrid",
      Saving,
    );

    expect(served).to.not.have.property("saveUrl");
    expect(served.searchPlaceholder).to.equal(MODULE_TITLE);
  });

  it("runs the filters dms-saas chains through _userOnFilter on a Matrix once each, after its edit grant (fails when _userOnFilter is gone, or when onFilter appends instead of replacing it)", async () => {
    const served = componentOptions(
      await servedLayout([
        CHAINED_GRID_PERMISSION,
        `${CHAINED_GRID_PERMISSION}.${LIST}`,
      ]),
      "chainedGrid",
      Saving,
    );

    expect(served).to.not.have.property("saveUrl");
    expect(served.searchPlaceholder).to.equal("ab");
  });

  it("runs the filters chainFilter adds on a Matrix once each, in order, after its edit grant (fails when a chained filter runs before the grant, runs twice, or replaces the one before it)", async () => {
    const served = componentOptions(
      await servedLayout([
        METHOD_CHAINED_GRID_PERMISSION,
        `${METHOD_CHAINED_GRID_PERMISSION}.${LIST}`,
      ]),
      "methodChainedGrid",
      Saving,
    );

    expect(served).to.not.have.property("saveUrl");
    expect(served.searchPlaceholder).to.equal("ab");
  });
});
