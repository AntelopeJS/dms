/**
 * Events a frontend component sends once it calls
 * `useComponentEvent(componentId)`, as the DMS forms, tables, charts and cards
 * do. Name one as the `event` of a watch, or in the `on` of a page setup
 * function.
 */
export namespace ComponentEvents {
  /** Sent once the component is mounted. */
  export const LOAD = "DmsComponent.Load";
  /** Sent just before the component unmounts. */
  export const UNLOAD = "DmsComponent.Unload";
}
