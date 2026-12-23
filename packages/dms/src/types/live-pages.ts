import type { JsonValue } from "@antelopejs/interface-dms/json";

/** A JSON object, keyed by property name. */
export interface LiveJsonObject {
  [key: string]: JsonValue;
}

/** A component a registered page serves, as plain JSON: the name of its block and its options. */
export interface LiveComponent {
  componentName: string;
  options?: LiveJsonObject;
  children?: LiveChild[];
}

/** A component under another one, with the placement the page gives it. */
export interface LiveChild extends LiveComponent {
  id: string;
  slot?: string;
  colSpan?: number;
  /** Set on a block the page does not declare: an extension injected it, or a slot resolved it. No `before` or `after` anchor of a running extension can name it. */
  injected?: true;
}

/** A page the project registers, as the real dashboard serves it. */
export interface RegisteredPage {
  /** The page's full id, such as `settings.workspace.billing`. */
  id: string;
  /** As registered, an i18n key (`$…`) included. */
  title: string;
  icon?: string;
  description?: string;
  /** The full id of the category the page is filed under. */
  category?: string;
  order?: number;
  /** The path its block routes are served under, `/dms/pages/<slug>`. */
  api: string;
  /** The component name of the layout the page is served in, such as `dms-settings-layout`. */
  layout?: string;
  /** The page's own and injected components, in the order the page draws them; `id` is the component's key. */
  components: LiveChild[];
}

/** A button of a registered page's header, as the header draws it. */
export interface ServedHeaderButton {
  /** As registered, an i18n key (`$…`) included. */
  label: string;
  icon?: string;
  color?: string;
  variant?: string;
}

/** A registered page with what its layout draws around its blocks. */
export interface ServedPage extends RegisteredPage {
  /** The options of the page's layout that say how it frames the page. */
  frame: {
    fullWidth?: boolean;
    hideHeader?: boolean;
    fillHeight?: boolean;
    hideBrand?: boolean;
    hideFooter?: boolean;
  };
  /** The buttons right of the page's title, in order. */
  headerActions: ServedHeaderButton[];
}

/** An entry of the real dashboard's menu: a category, or a page it opens. */
export interface RegisteredMenuNode {
  id: string;
  fullId: string;
  fullSlug: string;
  /** As registered, an i18n key (`$…`) included. */
  displayName: string;
  description?: string;
  icon?: string;
  /** Set on a page, the path it is served at; a category has none. */
  layoutUrl?: string;
  children: Record<string, RegisteredMenuNode>;
  /** The ids of `children` in the order the menu lists them. */
  childrenOrders: string[];
}

/** The settings of the real dashboard: its menu under the settings root, and the pages that menu opens. */
export interface RegisteredSettings {
  /** The settings root and everything the menu lists under it. */
  menu: RegisteredMenuNode;
  /** The root's own page, the overview, and every page the menu lists under it, as served. */
  pages: RegisteredPage[];
}
