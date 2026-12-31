import type { MockupSidebarWorkspace } from "./page-model";

/** A sidebar widget as the viewer draws it: its markup checked, its height set. */
export interface MockupSidebarWidgetState {
  id: string;
  title?: string;
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
}

/** The sidebar widgets as the viewer draws them, in order. */
export interface MockupSidebarState {
  widgets: MockupSidebarWidgetState[];
  /** The workspace the sidebar header names, as the spec writes it; absent when it names none. */
  workspace?: MockupSidebarWorkspace;
}

/** A sketch a click opens in a popover, as the viewer draws it: its markup checked, its height set. */
export interface MockupPopoverState {
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
}

/** A top bar action as the viewer draws it. */
export interface MockupTopBarActionState {
  id: string;
  icon: string;
  label: string;
  badge?: "dot" | number;
  /** The id of the spec page the click opens: the `<id>` of the spec's `target.url`. */
  page?: string;
  popover?: MockupPopoverState;
}

/** The top bar's actions as the viewer draws them, in order. */
export interface MockupTopBarState {
  actions: MockupTopBarActionState[];
}

/** A dock widget as the viewer draws it: the card its chip unfolds, and the popover a click opens. */
export interface MockupDockWidgetState {
  id: string;
  icon: string;
  label: string;
  badge?: "dot";
  /** Empty when the spec's markup or CSS was refused. */
  html: string;
  css?: string;
  height: number;
  popover?: MockupPopoverState;
}

/** The dock's widgets as the viewer draws them, in order. */
export interface MockupDockState {
  widgets: MockupDockWidgetState[];
}
