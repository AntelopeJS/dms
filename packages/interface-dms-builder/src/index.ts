/**
 * Creates and edits the pages, blocks, resources and queries of a DMS project
 * from a backend module or a tool. The operations write TypeScript into the
 * project; no database holds page definitions. `@antelopejs/dms` implements
 * them when its `builder.enabled` option is on, which it is by default in
 * development only. Otherwise every operation rejects at once.
 *
 * Each operation is saved on its own. It edits the source in memory and
 * typechecks the whole project before it writes, so a type error anywhere
 * outside `node_modules` can refuse it. `ConfigureProject` checks only the
 * modules it scaffolds. The backend then reloads. An expected failure comes
 * back as an `OpResult` with `ok: false`.
 *
 * @packageDocumentation
 */
export * from "./addressing";
export * from "./analysis";
export * from "./catalog";
export * from "./compose";
export * from "./database";
export * from "./design";
export * from "./drafts";
export * from "./mapping";
export * from "./operation-map";
export * from "./operations";
export * from "./project";
export * from "./queries";
export * from "./resources";
export * from "./results";
export * from "./structure";
export * from "./table-view";
export * from "./values";
