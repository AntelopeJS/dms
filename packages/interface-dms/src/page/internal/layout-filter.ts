import { applyButtonAvailability } from "../../component-options/internal/button-availability";
import type {
  DefaultLayoutSerializedOptions,
  PageHeaderButtonDeclared,
  PageHeaderButtonSerialized,
} from "../../component-options/internal/page-layout";
import type { CustomButtonSerialized } from "../../component-options/button";
import type { RowActionConfigSerialized } from "../../component-options/row-action";
import type {
  ComponentInfo,
  ComponentFilterContext,
  ComponentInfoSerialized,
} from "../../component";
import { childComponentClientId } from "./component-target";
import { type PageRecordStatus, withPageRecord } from "./page-record";
import { serveConfirmBlock, serveTargetBlock } from "./embedded-blocks";
import { ResolveComponentSlots } from "../../internal/component-slots";
import {
  holdsPermissionGate,
  isPermissionGated,
} from "../../internal/permission-gate";
import { isObject } from "../../utils/internal/type-check";

async function serveHeaderButton(
  declared: PageHeaderButtonDeclared,
  permissions: () => Promise<Set<string>>,
  pagePermissionId: string | undefined,
  context: ComponentFilterContext,
  declaresRecord: boolean,
): Promise<PageHeaderButtonSerialized | undefined> {
  const resolved = {
    ...declared,
    ...(declared.target && {
      target: await ResolveComponentSlots(declared.target),
    }),
    ...(declared.confirm && {
      confirm: await ResolveComponentSlots(declared.confirm),
    }),
  };
  const button = withPageRecord(resolved, declaresRecord, context.record);
  if (!button) return undefined;
  const {
    permission: _permission,
    permissionId: _permissionId,
    requiresRecord: _requiresRecord,
    availability,
    opens,
    confirmBlock,
    ...served
  } = button;
  if (
    isPermissionGated(button) &&
    !(await holdsPermissionGate(await permissions(), button, pagePermissionId))
  ) {
    return undefined;
  }
  if (opens || confirmBlock) {
    if (pagePermissionId === undefined) return undefined;
    const held = await permissions();
    if (served.target) {
      served.target = await serveTargetBlock(
        opens,
        served.target,
        held,
        pagePermissionId,
        context,
      );
    }
    if (served.confirm) {
      served.confirm = await serveConfirmBlock(
        confirmBlock,
        served.confirm,
        held,
        pagePermissionId,
        context,
      );
    }
  }
  return applyButtonAvailability(availability, served, context);
}

/**
 * The options of a page layout as it was declared, its header buttons with
 * the blocks they open.
 *
 * @internal
 */
export function declaredLayoutOptions<T>(
  layout: ComponentInfo<T> | undefined,
): DefaultLayoutSerializedOptions | undefined {
  // SAFETY: The options are DefaultLayoutSerializedOptions exactly when the page's layout is one DefaultLayout, FormPageLayout or SettingsLayout built, EmptyLayout's options (their one shared key, fillHeight, has the declared type), or a custom ComponentInfo given to PageController or a category whose options hold each key DefaultLayoutSerializedOptions declares with its declared type. A custom layout whose options use one of those keys otherwise is read as if it were one.
  return layout?.options as DefaultLayoutSerializedOptions | undefined;
}

/**
 * The page layout (the frame around the components) as one caller may see it:
 * the header buttons whose gate the caller fails are left out — a `permission`
 * names an action of the page, relative to `pagePermissionId` — and those
 * whose `availability` refuses the request are disabled with its reason, or
 * left out when it hides them. The block a drawer, modal or side panel button
 * opens, and the block its confirmation draws, are filtered for the caller
 * (`serveEmbeddedBlock`); without a `pagePermissionId` such a button is left
 * out, as one naming an action is.
 * The buttons acting on the page's record take
 * its fields, or are left out without it (`context.record`, which
 * `readPageRecord` read); the layout's `record` loader is not served.
 * `loadPermissions` is only called when a button declares a permission,
 * opens a block or confirms with one. When
 * one declares an `availability`, or the layout reads a record, the layout
 * says which page query it was served for (`headerActionsQuery`,
 * `headerActionsParams`), so the header asks again for another. A layout
 * reading a record also says how it read it (`recordStatus`), so the page
 * leaves a record deleted under it.
 *
 * @internal
 */
export async function filterLayoutHeaderActions<T>(
  layout: ComponentInfo<T> | undefined,
  loadPermissions: () => Promise<Set<string>>,
  context: ComponentFilterContext,
  pagePermissionId: string | undefined,
  recordStatus?: PageRecordStatus,
): Promise<ComponentInfo<T> | undefined> {
  const options = declaredLayoutOptions(layout);
  if (!layout || !options) return layout;
  const { record: _record, headerActions: buttons = [], ...frame } = options;
  const declaresRecord = recordStatus !== undefined;
  let loaded: Promise<Set<string>> | undefined;
  const permissions = () => (loaded ??= loadPermissions());
  const served = await Promise.all(
    buttons.map((button) =>
      serveHeaderButton(
        button,
        permissions,
        pagePermissionId,
        context,
        declaresRecord,
      ),
    ),
  );
  const servedOptions: DefaultLayoutSerializedOptions = { ...frame };
  if (options.headerActions) {
    servedOptions.headerActions = served.filter(
      (button) => button !== undefined,
    );
  }
  if (declaresRecord || buttons.some((button) => button.availability)) {
    servedOptions.headerActionsQuery = context.query ?? {};
    servedOptions.headerActionsParams = context.params ?? {};
  }
  if (declaresRecord) servedOptions.recordStatus = recordStatus;
  // SAFETY: The result is a T exactly when T admits these served options, a DefaultLayoutSerializedOptions without its record: so for T unknown, which the one caller instantiates (filterPageHeader passes PageLayout's ComponentInfo), and for T DefaultLayoutSerializedOptions, but not for another T a caller names.
  return { ...layout, options: servedOptions as T };
}

/** What a component's options carry of the buttons it may place in the header. */
interface HeaderPlacingOptions {
  customButtons?: CustomButtonSerialized[];
  rowActions?: { add?: boolean | RowActionConfigSerialized };
}

const HEADER_PLACEMENT = "header";
const ADD_BUTTON_LABEL = "$dms.table.new_row";
const ADD_BUTTON_ICON = "i-ph-plus";
const ADD_BUTTON_COLOR = "primary";

/** The header buttons one component of the page places there. */
function componentHeaderButtons(
  componentId: string,
  component: ComponentInfoSerialized,
): PageHeaderButtonSerialized[] {
  const options: HeaderPlacingOptions = component.options ?? {};
  const buttons: PageHeaderButtonSerialized[] = (options.customButtons ?? [])
    .filter((button) => button.placement === HEADER_PLACEMENT)
    .map(
      ({ id, target: _target, placement: _placement, ...button }, index) => ({
        ...button,
        id: `${componentId}:${id ?? index}`,
        componentId,
        buttonId: id,
      }),
    );
  const add = options.rowActions?.add;
  if (isObject(add) && add.placement === HEADER_PLACEMENT) {
    if (add.isEnabled === false) return buttons;
    buttons.push({
      id: `${componentId}:add`,
      label: add.label ?? ADD_BUTTON_LABEL,
      icon: add.icon ?? ADD_BUTTON_ICON,
      color: ADD_BUTTON_COLOR,
      componentId,
    });
  }
  return buttons;
}

/**
 * The header buttons a component and its descendants place there, each named
 * by the id the frontend renders it under: a table view nested in a tab or a
 * card runs its buttons as one at the root of the page does.
 */
function treeHeaderButtons(
  clientId: string,
  component: ComponentInfoSerialized,
): PageHeaderButtonSerialized[] {
  const nested = (component.children ?? []).flatMap((child) =>
    treeHeaderButtons(
      childComponentClientId(clientId, child.id),
      child.component,
    ),
  );
  return [...componentHeaderButtons(clientId, component), ...nested];
}

/**
 * The layout with, after its own header buttons, those the components of the
 * page place in the header (`placement: "header"`): served as the components
 * were, so a button whose permission the caller lacks is already gone, and a
 * disabled one keeps its reason. The component still runs them: the header
 * names it.
 *
 * @internal
 */
export function withComponentHeaderButtons<T>(
  layout: ComponentInfo<T> | undefined,
  components: Record<string, ComponentInfoSerialized>,
): ComponentInfo<T> | undefined {
  const placed = Object.entries(components).flatMap(([id, component]) =>
    treeHeaderButtons(id, component),
  );
  if (!layout || placed.length === 0) return layout;
  const options: {
    headerActions?: PageHeaderButtonSerialized[];
  } = layout.options ?? {};
  return {
    ...layout,
    // SAFETY: The result is a T exactly when T admits the layout's options with headerActions extended by PageHeaderButtonSerialized entries: so for T unknown, which the one caller instantiates (prepareLayoutResponse passes PageLayout's ComponentInfo), and for T DefaultLayoutSerializedOptions, but not for another T a caller names.
    options: {
      ...options,
      headerActions: [...(options.headerActions ?? []), ...placed],
    } as T,
  };
}
