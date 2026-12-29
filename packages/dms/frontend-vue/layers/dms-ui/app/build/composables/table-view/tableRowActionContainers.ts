import type {
  TableRowActionsConfig,
  TableRowActionServices,
} from "./tableRowActionTypes";
import type { FormProps } from "../../../composables/form/types";
import {
  TableRowAction,
  FormContainerType,
  DEFAULT_FORM_CONTAINER_TYPE,
  DEFAULT_FORM_DRAWER_DIRECTION,
} from "./types";
import { get } from "@nuxt/ui/runtime/utils/index.js";
import {
  resolveFormContainerTexts,
  type TableViewFormKind,
} from "./utils/formTexts";
import { dmsOwnDrawer } from "../containers/context";
import { publicComponent } from "../../registry/publicComponent";
const DEFAULT_MODAL_SIZE = "xl";
export interface FormContainerConfig<T extends Data> {
  action: TableRowAction;
  item?: T;
  itemId?: string;
  fetchUrl?: string;
  submitDefaults?: FormProps["submitDefaults"];
}

interface ResolvedFormContainer {
  title: string;
  description: string;
  containerId: string;
  componentIdSuffix: string;
  pageIdSuffix: string;
  processedOptions: FormProps | undefined;
}
/** The form a row action opens: a duplicate opens the add form. */
const formKindOf = (action: TableRowAction): TableViewFormKind => {
  if (action === TableRowAction.edit) return "edit";
  if (action === TableRowAction.view) return "view";
  return "new";
};
const buildContainerIds = (
  config: TableRowActionsConfig,
  action: TableRowAction,
  itemId?: string,
) => {
  const containerId = itemId
    ? `${config.pageId}-${config.componentId}-${action}-${itemId}`
    : `${config.pageId}-${config.componentId}-${action}`;
  const componentIdSuffix = action === "duplicate" ? "new" : action;
  const pageIdSuffix = itemId
    ? `${config.pageId}-${itemId}`
    : `${config.pageId}-new`;
  return { containerId, componentIdSuffix, pageIdSuffix };
};

const processFormOptions = (
  formComponent: ComponentInfo<FormProps>,
  itemId?: string,
) => {
  if (!itemId || !formComponent.options) return formComponent.options;
  const urlId = encodeURIComponent(itemId);
  return {
    ...formComponent.options,
    ...(formComponent.options.fetchUrl && {
      fetchUrl: formComponent.options.fetchUrl.replace("{{params.id}}", urlId),
    }),
    ...(formComponent.options.submitUrl && {
      submitUrl: formComponent.options.submitUrl.replace(
        "{{params.id}}",
        urlId,
      ),
    }),
  };
};

type FormContainerOverrides = Pick<
  FormContainerConfig<Data>,
  "fetchUrl" | "submitDefaults"
>;

const createContainerOpeners = (
  config: TableRowActionsConfig,
  services: TableRowActionServices,
) => {
  const { openModal, openDrawer } = services;
  const formContainerOptions = (
    resolved: ResolvedFormContainer,
    { fetchUrl, submitDefaults }: FormContainerOverrides,
    close: () => void,
  ) => ({
    title: resolved.title,
    description: resolved.description,
    containerId: resolved.containerId,
    component: publicComponent("DmsFormBlock"),
    componentOptions: {
      ...resolved.processedOptions,
      ...(fetchUrl && { fetchUrl }),
      ...(submitDefaults && { submitDefaults }),
      componentId: `${config.componentId}-${resolved.componentIdSuffix}`,
      pageId: resolved.pageIdSuffix,
      containerId: resolved.containerId,
      onSuccessCallback: () => {
        close();
        config.refreshCallback?.();
      },
    },
  });

  const openModalContainer = (
    resolved: ResolvedFormContainer,
    overrides: FormContainerOverrides,
  ) => {
    const size =
      config.formContainer?.type === FormContainerType.modal &&
      config.formContainer.size
        ? config.formContainer.size
        : DEFAULT_MODAL_SIZE;

    const modal = openModal({
      ...formContainerOptions(resolved, overrides, () => modal.close()),
      size,
    });
    return modal;
  };

  const openDrawerContainer = (
    resolved: ResolvedFormContainer,
    overrides: FormContainerOverrides,
  ) => {
    const drawer = openDrawer(
      dmsOwnDrawer({
        ...formContainerOptions(resolved, overrides, () => drawer.close()),
        direction:
          config.formContainer?.direction ?? DEFAULT_FORM_DRAWER_DIRECTION,
      }),
    );
    return drawer;
  };

  const containerHandlers: Partial<
    Record<
      FormContainerType,
      typeof openModalContainer | typeof openDrawerContainer
    >
  > = {
    [FormContainerType.modal]: openModalContainer,
    [FormContainerType.drawer]: openDrawerContainer,
  };

  return containerHandlers;
};

export const createTableRowFormContainer = <T extends Data>(
  config: TableRowActionsConfig,
  services: TableRowActionServices,
) => {
  const { locale, processI18n, t } = services;
  const containerHandlers = createContainerOpeners(config, services);
  const getContainerType = () =>
    config.formContainer?.type ?? DEFAULT_FORM_CONTAINER_TYPE;

  const buildContainerTexts = (action: TableRowAction, item: T | undefined) => {
    const kind = formKindOf(action);
    return resolveFormContainerTexts(
      {
        kind,
        pages: config.formContainer?.pages,
        caption: config.caption,
        recordLabel:
          item && config.labelKey && kind !== "new"
            ? get(item, config.labelKey)
            : undefined,
        locale: locale.value,
      },
      processI18n,
      t,
    );
  };

  const resolveFormComponent = (action: TableRowAction) => {
    const mode =
      action === TableRowAction.duplicate ? TableRowAction.new : action;
    return config.formComponents[mode];
  };

  const buildResolvedFormContainer = (
    action: TableRowAction,
    item: T | undefined,
    itemId: string | undefined,
    formComponent: ComponentInfo<FormProps>,
  ): ResolvedFormContainer => {
    const { containerId, componentIdSuffix, pageIdSuffix } = buildContainerIds(
      config,
      action,
      itemId,
    );
    return {
      ...buildContainerTexts(action, item),
      containerId,
      componentIdSuffix,
      pageIdSuffix,
      processedOptions: processFormOptions(formComponent, itemId),
    };
  };

  const createFormContainer = (containerConfig: FormContainerConfig<T>) => {
    const formComponent = resolveFormComponent(containerConfig.action);
    if (!formComponent) {
      return;
    }

    const resolved = buildResolvedFormContainer(
      containerConfig.action,
      containerConfig.item,
      containerConfig.itemId,
      formComponent,
    );

    return containerHandlers[getContainerType()]?.(resolved, {
      fetchUrl: containerConfig.fetchUrl,
      submitDefaults: containerConfig.submitDefaults,
    });
  };

  return createFormContainer;
};
