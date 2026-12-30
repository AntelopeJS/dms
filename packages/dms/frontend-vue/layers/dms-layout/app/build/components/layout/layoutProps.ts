import type { LayoutHeaderAction } from "./PageHeaderActionBar.vue";

export interface PageLayoutProps {
  hideHeader?: boolean;
  fillHeight?: boolean;
  icon?: string;
  title?: string;
  description?: string;
  /** Header buttons declared by the backend page (`headerActions`). */
  headerActions?: LayoutHeaderAction[];
  /**
   * The page query the server served the buttons for, set when one declares
   * an `availability` or the page reads a `record` (`headerActionsQuery`).
   */
  headerActionsQuery?: Record<string, string>;
  /** The route parameters (`:id`) they were resolved for, likewise. */
  headerActionsParams?: Record<string, string>;
}
