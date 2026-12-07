/**
 * Every operation reaches the template registry (compiling a query, or
 * recognizing one already written), so the built-in query templates are
 * registered as this module loads.
 *
 * @packageDocumentation
 */
import type {
  Operations as BuilderOperations,
  AddBlockInput,
  BlockWriteOpts,
  AnalyseDatabaseInput,
  AnalysisState,
  MappedRelation,
  MapResourcesInput,
  MapResourcesPreview,
  MapResourcesResult,
  ModuleEntryInput,
  ConfigureProjectOpts,
  CreateLocalModuleOpts,
  ProjectConfigOpts,
  ProjectConfigResult,
  ProjectConfigStep,
  AddQueryInput,
  BlockCatalog,
  ComposePageData,
  ComposePageInput,
  BlockPath,
  CategoryRef,
  CategorySummary,
  ConfigureBlock as ConfigureBlockContract,
  ConfigureBlockOpts,
  ConfigureTableViewOpts,
  TableViewSettings,
  CreateCategoryInput,
  CreatePageInput,
  CreateResourceInput,
  DataSourceDescriptor,
  DeleteResourceOpts,
  DesignDraft,
  DesignEdits,
  DesignOverlapChoices,
  DesignStructure,
  DesignTarget,
  DesignUpdate,
  DesignUpdated,
  EditableCategoryMeta,
  EditablePageMeta,
  EditableResourceMeta,
  ColumnGroupsPatch,
  FieldAspectsPatch,
  FieldPath,
  FieldSpec,
  FrontendLayer,
  MoveDest,
  MutationOpts,
  OpResult,
  PageDraft,
  PageLayoutPreview,
  PageRef,
  PageStructure,
  PageSummary,
  QueryPreview,
  QueryPreviewRequest,
  QueryRef,
  QueryTemplateDescriptor,
  RefreshScope,
  ResourceFiles,
  ResourceRef,
  ResourceStructure,
  ResourceSummary,
} from "@antelopejs/interface-dms-builder";
import { analysisState, startAnalysis } from "./engine/analysis-job";
import { withConnectionAccess } from "./engine/connection-access-config";
import { mapResources, previewMapResources } from "./engine/map-resources";
import { mappedChoices } from "./engine/mapped-choices";
import { configureProject } from "./engine/project-config-ops";
import { configureProjectWithVariables } from "./engine/project-env";
import {
  CheckDatabaseConnection,
  GetDatabaseConnection,
  GetDatabaseProject,
  GetLatestAnalysis,
  ListDatabaseConnections,
  ListEntryConnections,
  RemoveDatabaseConnection,
  RepairDatabaseConnections,
  SetDatabaseConnectionUrl,
} from "./database";

export * from "./database";
import {
  buildCatalog,
  invalidateCatalog,
  listDeclaredDataSources,
} from "./engine/catalog";
import { composePage } from "./engine/compose-page";
import { addBlock, configureBlock } from "./engine/ops";
import {
  configureCategory,
  createCategory,
  deleteCategory,
} from "./engine/ops-categories";
import {
  configurePage,
  createPage,
  moveBlock,
  removeBlock,
} from "./engine/ops-blocks";
import { deletePage } from "./engine/page-delete";
import { configureTableView } from "./engine/table-view-settings";
import { setPageBlocks } from "./engine/page-draft";
import { buildPageStructure } from "./engine/page-structure";
import { previewLayout } from "./engine/preview";
import { runQueryPreview } from "./engine/query-preview";
import { addQuery, configureQuery, removeQuery } from "./engine/query-ops-emit";
import { listQueryTemplates } from "./engine/query-template";
import { registerBuiltinQueryTemplates } from "./engine/query-template-emit";
import { listResourceSummaries } from "./engine/resource-index";
import { createResource } from "./engine/resource-ops";
import {
  addField,
  configureField,
  configureResource,
  deleteResource,
  removeField,
} from "./engine/resource-ops-delete";
import { buildResourceStructure } from "./engine/resource-structure";
import { configureColumnGroups } from "./engine/column-groups-write";
import { getDesign, updateDesign } from "./engine/design";
import {
  applyDesignDraft,
  designEdits,
  discardDesignDraft,
  getDesignDraft,
  restoreDesignDraft,
  setDesignEdits,
  updateDesignDraft,
} from "./engine/design-draft";
import { designDirectory } from "./engine/design-layout";
import { createFrontendLayer } from "./engine/frontend-layer";
import {
  invalidateSourceIndex,
  listCategorySummaries,
  listPageSummaries,
} from "./engine/source-index";

registerBuiltinQueryTemplates();

export async function ListPages(): Promise<PageSummary[]> {
  return listPageSummaries();
}

export async function ListCategories(): Promise<CategorySummary[]> {
  return listCategorySummaries();
}

export async function GetCatalog(): Promise<BlockCatalog> {
  return buildCatalog();
}

export async function ListDataSources(
  response?: string,
): Promise<DataSourceDescriptor[]> {
  return listDeclaredDataSources(response);
}

export async function GetPageStructure(
  ref: PageRef,
): Promise<OpResult<PageStructure>> {
  return buildPageStructure(ref);
}

export async function SetPageBlocks(
  page: PageRef,
  draft: PageDraft,
  opts?: MutationOpts,
): Promise<OpResult<{ version: string }>> {
  return withConnectionAccess(() => setPageBlocks(page, draft, opts));
}

export async function PreviewQuery(
  request: QueryPreviewRequest,
): Promise<OpResult<QueryPreview>> {
  return runQueryPreview(request);
}

export async function PreviewLayout(
  page: PageRef,
  draft: PageDraft,
): Promise<OpResult<PageLayoutPreview>> {
  return previewLayout(page, draft);
}

export async function RefreshSourceIndex(scope?: RefreshScope): Promise<void> {
  invalidateSourceIndex();
  if (!scope?.page) {
    invalidateCatalog();
  }
}

export async function CreatePage(
  input: CreatePageInput,
): Promise<OpResult<{ ref: PageRef; filepath: string }>> {
  return createPage(input);
}

export async function ConfigurePage(
  ref: PageRef,
  patch: Partial<EditablePageMeta>,
  opts?: MutationOpts,
): Promise<OpResult<{ ref: PageRef; version: string }>> {
  return configurePage(ref, patch, opts);
}

export async function DeletePage(
  ref: PageRef,
  opts?: MutationOpts,
): Promise<OpResult> {
  return deletePage(ref, opts);
}

export async function CreateCategory(
  input: CreateCategoryInput,
): Promise<OpResult<{ ref: CategoryRef }>> {
  return createCategory(input);
}

export async function ConfigureCategory(
  ref: CategoryRef,
  patch: Partial<EditableCategoryMeta>,
): Promise<OpResult<{ ref: CategoryRef }>> {
  return configureCategory(ref, patch);
}

export async function DeleteCategory(ref: CategoryRef): Promise<OpResult> {
  return deleteCategory(ref);
}

export async function AddBlock(
  input: AddBlockInput,
  opts?: BlockWriteOpts,
): Promise<OpResult<{ path: BlockPath }>> {
  return withConnectionAccess(() => addBlock(input, opts));
}

export async function ConfigureBlock(
  path: BlockPath,
  patch: Parameters<typeof ConfigureBlockContract>[1],
  opts?: ConfigureBlockOpts,
): Promise<OpResult> {
  return withConnectionAccess(() => configureBlock(path, patch, opts));
}

export async function MoveBlock(
  path: BlockPath,
  dest: MoveDest,
  opts?: MutationOpts,
): Promise<OpResult> {
  return moveBlock(path, dest, opts);
}

export async function RemoveBlock(
  path: BlockPath,
  opts?: MutationOpts,
): Promise<OpResult> {
  return removeBlock(path, opts);
}

export async function MapResources(
  input: MapResourcesInput,
): Promise<OpResult<MapResourcesResult>> {
  return withConnectionAccess(() => mapResources(input));
}

export async function PreviewMapResources(
  input: MapResourcesInput,
): Promise<OpResult<MapResourcesPreview>> {
  return withConnectionAccess(() => previewMapResources(input));
}

export async function AnalyseDatabase(
  input: AnalyseDatabaseInput,
): Promise<OpResult<AnalysisState>> {
  return startAnalysis(input);
}

export async function GetAnalysis(
  id: string,
): Promise<OpResult<AnalysisState>> {
  return analysisState(id);
}

export async function GetMapping(
  connection: string,
  module: string,
): Promise<OpResult<MappedRelation[]>> {
  return mappedChoices(connection, module);
}

/**
 * Applies configuration steps to `antelope.config.ts`.
 *
 * The owner path for a connection's access: owner-authenticated routes grant `read-write` through
 * it, dms-database's `PUT /api/database/connections/<id>/access` and dms-assistant's
 * `POST /database/project`. Agents reach it through the MCP tool `builder_configure_project`,
 * which refuses a step that raises an access before it calls this, and through
 * `builder_set_connection_access`, which writes one access once the person confirmed it.
 */
export async function ConfigureProject(
  steps: ProjectConfigStep[],
  opts: ConfigureProjectOpts = {},
): Promise<OpResult<ProjectConfigResult>> {
  const { variables, ...configOpts } = opts;
  if (!variables?.length || configOpts.dryRun) {
    return configureProject(steps, configOpts);
  }
  return configureProjectWithVariables(steps, variables);
}

/**
 * Adds a module entry to `antelope.config.ts`.
 *
 * The owner path for a connection's access: owner-authenticated routes grant `read-write` through
 * it, dms-database's `PUT /api/database/connections/<id>/access` and dms-assistant's
 * `POST /database/project`. Agents reach it through the MCP tool `builder_configure_project`,
 * which refuses a step that raises an access before it calls this, and through
 * `builder_set_connection_access`, which writes one access once the person confirmed it.
 */
export async function AddModule(
  id: string,
  entry: ModuleEntryInput,
  opts?: ProjectConfigOpts,
): Promise<OpResult<ProjectConfigResult>> {
  return configureProject([{ op: "AddModule", id, entry }], opts);
}

/**
 * Merges into a module entry of `antelope.config.ts`.
 *
 * The owner path for a connection's access: owner-authenticated routes grant `read-write` through
 * it, dms-database's `PUT /api/database/connections/<id>/access` and dms-assistant's
 * `POST /database/project`. Agents reach it through the MCP tool `builder_configure_project`,
 * which refuses a step that raises an access before it calls this, and through
 * `builder_set_connection_access`, which writes one access once the person confirmed it.
 */
export async function ConfigureModule(
  id: string,
  entry: ModuleEntryInput,
  opts?: ProjectConfigOpts,
): Promise<OpResult<ProjectConfigResult>> {
  return configureProject([{ op: "ConfigureModule", id, entry }], opts);
}

/**
 * Scaffolds a local module and adds its entry to `antelope.config.ts`.
 *
 * The owner path for a connection's access: owner-authenticated routes grant `read-write` through
 * it, dms-database's `PUT /api/database/connections/<id>/access` and dms-assistant's
 * `POST /database/project`. Agents reach it through the MCP tool `builder_configure_project`,
 * which refuses a step that raises an access before it calls this, and through
 * `builder_set_connection_access`, which writes one access once the person confirmed it.
 */
export async function CreateLocalModule(
  id: string,
  path: string,
  entry?: ModuleEntryInput,
  opts: CreateLocalModuleOpts = {},
): Promise<OpResult<ProjectConfigResult>> {
  const { connection, root, ...configOpts } = opts;
  return configureProject(
    [{ op: "CreateLocalModule", id, path, entry, connection, root }],
    configOpts,
  );
}

export async function CreateResource(
  input: CreateResourceInput,
): Promise<OpResult<{ ref: ResourceRef; files: ResourceFiles }>> {
  return createResource(input);
}

export async function ConfigureTableView(
  page: PageRef,
  settings: TableViewSettings,
  opts?: ConfigureTableViewOpts,
): Promise<OpResult<{ path: BlockPath }>> {
  return configureTableView(page, settings, opts);
}

export async function ConfigureResource(
  ref: ResourceRef,
  patch: EditableResourceMeta,
  opts?: MutationOpts,
): Promise<OpResult> {
  return withConnectionAccess(() => configureResource(ref, patch, opts));
}

export async function DeleteResource(
  ref: ResourceRef,
  opts?: DeleteResourceOpts,
): Promise<OpResult> {
  return deleteResource(ref, opts);
}

export async function AddField(
  ref: ResourceRef,
  field: FieldSpec,
  opts?: MutationOpts,
): Promise<OpResult<{ path: FieldPath }>> {
  return addField(ref, field, opts);
}

export async function ConfigureField(
  path: FieldPath,
  patch: FieldAspectsPatch,
  opts?: MutationOpts,
): Promise<OpResult> {
  return configureField(path, patch, opts);
}

export async function ConfigureColumnGroups(
  ref: ResourceRef,
  groups: ColumnGroupsPatch,
  opts?: MutationOpts,
): Promise<OpResult> {
  return configureColumnGroups(ref, groups, opts);
}

export async function RemoveField(
  path: FieldPath,
  opts?: MutationOpts,
): Promise<OpResult> {
  return removeField(path, opts);
}

export async function ListResources(): Promise<ResourceSummary[]> {
  return listResourceSummaries();
}

export async function GetResourceStructure(
  ref: ResourceRef,
): Promise<OpResult<ResourceStructure>> {
  return buildResourceStructure(ref);
}

export async function ListQueryTemplates(
  resourceType?: string,
): Promise<QueryTemplateDescriptor[]> {
  return listQueryTemplates(resourceType);
}

export async function AddQuery(
  page: PageRef,
  input: AddQueryInput,
  opts?: MutationOpts,
): Promise<OpResult<{ query: QueryRef; route: string }>> {
  return addQuery(page, input, opts);
}

export async function RemoveQuery(
  query: QueryRef,
  opts?: MutationOpts,
): Promise<OpResult> {
  return removeQuery(query, opts);
}

export async function ConfigureQuery(
  query: QueryRef,
  patch: Partial<AddQueryInput>,
  opts?: MutationOpts,
): Promise<OpResult> {
  return configureQuery(query, patch, opts);
}

export async function ComposePage(
  input: ComposePageInput,
  opts?: BlockWriteOpts,
): Promise<OpResult<ComposePageData>> {
  return withConnectionAccess(() => composePage(input, opts));
}

export async function GetDesign(
  target?: DesignTarget,
): Promise<OpResult<DesignStructure>> {
  return target?.mockup === undefined
    ? getDesign(designDirectory(), { edits: designEdits() })
    : getDesignDraft(target.mockup);
}

export async function UpdateDesign(
  update: DesignUpdate,
  opts?: MutationOpts & DesignTarget,
): Promise<OpResult<DesignUpdated>> {
  const { mockup, ...mutation } = opts ?? {};
  return mockup === undefined
    ? updateDesign(designDirectory(), "design/", update, mutation)
    : updateDesignDraft(mockup, update, mutation);
}

export async function ApplyDesignDraft(
  mockup: string,
  opts?: MutationOpts & { keep?: DesignOverlapChoices },
): Promise<OpResult<DesignUpdated>> {
  return applyDesignDraft(mockup, opts);
}

export async function DiscardDesignDraft(
  mockup: string,
): Promise<OpResult<DesignDraft>> {
  return discardDesignDraft(mockup);
}

export async function RestoreDesignDraft(
  mockup: string,
): Promise<OpResult<DesignDraft>> {
  return restoreDesignDraft(mockup);
}

export async function SetDesignEdits(
  edits: DesignEdits,
): Promise<OpResult<DesignEdits>> {
  return setDesignEdits(edits);
}

export async function CreateFrontendLayer(): Promise<OpResult<FrontendLayer>> {
  return createFrontendLayer();
}

/**
 * The map the interface declares next to its flat exports. The core attaches an implementation to every
 * path of the declaration, so each operation is answered here as well, by the same function.
 */
export const Operations = {
  AddBlock,
  AddField,
  AddModule,
  AddQuery,
  AnalyseDatabase,
  ApplyDesignDraft,
  CheckDatabaseConnection,
  ComposePage,
  ConfigureBlock,
  ConfigureCategory,
  ConfigureColumnGroups,
  ConfigureField,
  ConfigureModule,
  ConfigurePage,
  ConfigureProject,
  ConfigureQuery,
  ConfigureResource,
  ConfigureTableView,
  CreateCategory,
  CreateFrontendLayer,
  CreateLocalModule,
  CreatePage,
  CreateResource,
  DeleteCategory,
  DeletePage,
  DeleteResource,
  DiscardDesignDraft,
  GetAnalysis,
  GetCatalog,
  GetDatabaseConnection,
  GetDatabaseProject,
  GetDesign,
  GetLatestAnalysis,
  GetMapping,
  GetPageStructure,
  GetResourceStructure,
  ListCategories,
  ListDatabaseConnections,
  ListDataSources,
  ListEntryConnections,
  ListPages,
  ListQueryTemplates,
  ListResources,
  MapResources,
  PreviewMapResources,
  MoveBlock,
  PreviewLayout,
  PreviewQuery,
  RefreshSourceIndex,
  RemoveBlock,
  RemoveDatabaseConnection,
  RemoveField,
  RemoveQuery,
  RepairDatabaseConnections,
  RestoreDesignDraft,
  SetDatabaseConnectionUrl,
  SetDesignEdits,
  SetPageBlocks,
  UpdateDesign,
} satisfies typeof BuilderOperations;
