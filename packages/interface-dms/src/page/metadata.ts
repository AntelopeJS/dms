import type { DecoratorTarget } from "@antelopejs/interface-core/decorators";
import {
  type Component,
  type ComponentInfo,
  type ComponentInfoSerialized,
} from "../component";
import { type TenantGuardOptions } from "../guards";
import type { NativeUploadFieldRegistration } from "../internal/uploads";
import type { ComponentTreeNode } from "./component-tree";
import { registerNativeUploadField } from "./internal/metadata-upload-registration";
import type { PageExtensionEntry } from "./internal/extension-assembly";
import type { ComponentNodeMap } from "./layout-filter";
import {
  type MenuOptions,
  type PageExtensionInfo,
  type PageInfo,
  type PageLayout,
  type PageLayoutRequest,
} from "./types";
import * as metadata from "./internal/metadata-lifecycle";
import { installPageMetadata } from "./internal/category-resolution";
import { pageController } from "./internal/page-controller";
import { isObject } from "../utils/internal/type-check";

/**
 * The page a controller class carries: its info, its layout and its components.
 * `GetMetadata(ThePageClass, PageMetadata)` reads it, and `onCreated` receives
 * it. `PageController` and `@RegisterPage()` fill it in. Call its methods only
 * to generate pages from code: `SetInfo`, `SetComponent`, then `Register`.
 */
export class PageMetadata {
  public static key = Symbol();

  static {
    installPageMetadata(PageMetadata);
    metadata.installMetadataOwner((page: PageMetadata) => ({
      get registration() {
        return page.registration;
      },
      get componentMap() {
        return page.componentMap;
      },
      get componentTrees() {
        return page.componentTrees;
      },
      get nativeUploadFields() {
        return page.nativeUploadFields;
      },
      get notifiedComponents() {
        return page.notifiedComponents;
      },
      get extensionEntries() {
        return page.extensionEntries;
      },
      get layoutRef() {
        return page.layoutRef;
      },
      get ownComponents() {
        return page.ownComponents;
      },
      set ownComponents(value) {
        page.ownComponents = value;
      },
      get detached() {
        return page.detached;
      },
      set detached(value) {
        page.detached = value;
      },
      get moduleScoped() {
        return page.moduleScoped;
      },
      set moduleScoped(value) {
        page.moduleScoped = value;
      },
      get skipComponentPermissions() {
        return page.skipComponentPermissions;
      },
      set skipComponentPermissions(value) {
        page.skipComponentPermissions = value;
      },
      get pagePermissionId() {
        return page.pagePermissionId;
      },
      set pagePermissionId(value) {
        page.pagePermissionId = value;
      },
      get registeredPagePermission() {
        return page.registeredPagePermission;
      },
      set registeredPagePermission(value) {
        page.registeredPagePermission = value;
      },
      registerPermission: (info) => metadata.registerPermission(page, info),
      ownsPermissions: () => metadata.ownsPagePermissions(page),
      ownProperties: () => metadata.ownRouteProperties(page.target),
      auth: (info) => metadata.applyAuthDecorators(page, info),
      route: (info) => page.registerLayoutRoute(info),
      permissionId: (key) => page.componentPermissionId(key),
      registersPermissions: () => page.registersComponentPermissions(),
      bind: (serialized, key) =>
        page.bindNativeUploadFields(
          serialized,
          page.componentPermissionId(key),
        ),
      releaseGate: () => page.releaseOwnComponentsGate(),
    }));
  }

  /** Undefined until `SetInfo` runs, as is `layout`. */
  public pageInfo?: PageInfo;
  public layout?: ComponentInfo;
  /** The page's own components by key, without the ones extensions add. */
  public components: Record<string, Component> = {};
  /**
   * Tenant guard options the page's layout route was registered with. Recorded
   * at registration so the page's `bypassTenantAccessGate` can be asserted
   * without issuing a request.
   */
  public guardOptions?: TenantGuardOptions;

  private layoutRef?: PageLayout;
  private ownComponents: Record<string, ComponentInfoSerialized> = {};
  private componentMap: ComponentNodeMap = new Map();
  private nativeUploadFields = new Map<
    string,
    NativeUploadFieldRegistration[]
  >();

  /**
   * Permission ids of every position the component holds on this page, none
   * when the page does not hold it. `GetComponentPermissionIds` answers for
   * every page.
   */
  public ComponentPermissionIds(component: Component): string[] {
    return metadata.componentPermissionIds(this, component);
  }
  private componentTrees = new Map<string, ComponentTreeNode[]>();
  private notifiedComponents = new Set<Component>();
  private extensionEntries = new Map<PageExtensionInfo, PageExtensionEntry[]>();
  private extensionSyncQueue: Promise<void> = Promise.resolve();
  /**
   * Being in the page registry and being ready to be extended are two facts:
   * the page is published before its first await, while `ownComponents` is
   * only filled after it. An extension grafted in between resolves its anchors
   * against a key set that stops wherever the serialization loop had reached,
   * so anchors on later fields silently fall to the end of the page. This gate
   * carries the second fact — extensions wait on it instead of racing it.
   */
  private ownComponentsReady = false;
  private ownComponentsGate: Promise<void> = Promise.resolve();
  private releaseOwnComponentsGate: () => void = () => undefined;
  private detached = false;
  private registration = new metadata.PageRegistration();
  private pagePermissionId = "";
  private registeredPagePermission = false;
  private skipComponentPermissions = false;
  private moduleScoped = false;

  /** @param target The page's controller class */
  constructor(public readonly target: DecoratorTarget) {}

  /**
   * Merges the info, layout and components of `parent` into this page, one
   * level deep. A value `parent` holds wins over this page's.
   */
  inherit(parent: PageMetadata) {
    metadata.inherit(this, parent);
  }

  /**
   * Adds a component under the key `id`, which ends its permission id. It
   * replaces the one already there. Takes effect at the next `Register()`.
   */
  public SetComponent(id: string, component: Component) {
    this.components[id] = component;
  }

  /**
   * Computes `pageInfo` and `layout` from the options, with what the page
   * inherits from its category.
   *
   * @param fullSlug The whole path of the page, its parents' included
   * @param pageLayout Wins over the `layout` of the options and of the
   * ancestors
   */
  public SetInfo(
    id: string,
    fullSlug: string,
    menuOptions: MenuOptions,
    pageLayout?: ComponentInfo,
  ) {
    metadata.setPageInfo(this, id, fullSlug, menuOptions, pageLayout);
  }

  /**
   * Registers the page: its menu entry, its permissions and those of its
   * components, its layout route and the check on its controller's routes. It
   * runs the `onCreated` of each component, then applies the extensions waiting
   * for the page. It replaces a page registered under the same `fullId`.
   *
   * It rejects, and takes down what it registered, when `SetInfo` was not
   * called or when a component fails.
   */
  public async Register() {
    const pageInfo = this.pageInfo;
    if (!pageInfo) {
      throw new Error("PageMetadata not properly initialized");
    }

    this.Dispose();
    this.registration = new metadata.PageRegistration();
    this.layoutRef = { layout: this.layout, components: {} };
    this.ownComponents = {};
    this.componentMap = new Map();
    this.componentTrees = new Map();
    this.notifiedComponents = new Set();
    this.extensionEntries = new Map();
    this.detached = false;
    this.closeOwnComponentsGate();

    try {
      metadata.publish(this, pageInfo);
      const prepared = metadata.prepareOwnComponents(this);
      metadata.claimEmbeddedBlocks(this);
      for (const prepare of prepared) {
        const { key, serialized } = await prepare();
        this.ownComponents[key] = serialized;
      }
      this.ownComponentsReady = true;
      metadata.rebuildLayoutComponents(this);
    } catch (error) {
      this.detached = true;
      this.registration.dispose();
      throw error;
    } finally {
      this.releaseOwnComponentsGate();
    }

    if (metadata.pageExtensions.has(pageInfo.fullId)) {
      await metadata.syncTargetExtensions(pageInfo.fullId);
    }
  }

  /**
   * Take down everything this registration created. Idempotent, and safe to
   * call on a metadata that has already been replaced: each step only undoes
   * what it still owns.
   *
   * @internal
   */
  public Dispose(): void {
    metadata.dispose(this);
  }

  /**
   * Bring the page's injected components in line with the extensions currently
   * registered against it: components of extensions that went away are torn
   * down, new ones are processed exactly like the page's own components, and
   * the layout order is rebuilt.
   *
   * Runs are serialized, so two modules registering back to back never process
   * the same extension twice.
   *
   * @internal
   */
  public SyncExtensions(): Promise<void> {
    const run = this.extensionSyncQueue
      .then(() => this.awaitOwnComponents())
      .then(() => this.applyRegisteredExtensions());
    this.extensionSyncQueue = run.catch(() => undefined);
    return run;
  }

  /**
   * Whether an extension grafting onto this page right now would resolve its
   * anchors against the page's full component set.
   *
   * @internal
   */
  public AcceptsExtensions(): boolean {
    return this.ownComponentsReady && !this.detached;
  }

  /**
   * Whether the page declares blocks and `permissions` grants none of them:
   * the layout it serves would then be `allComponentsHidden`, by the same
   * per-block check. A page declaring none (a module page rendering its own
   * content), or serving its blocks to whoever opens it, hides nothing.
   *
   * @internal Read by the menu, which leaves such a page out.
   */
  public async HidesEveryComponent(permissions: Set<string>): Promise<boolean> {
    const keys = metadata.permissionKeys(this);
    if (!keys) return false;
    for (const key of keys) {
      const permissionId = this.componentPermissionId(key);
      if (await metadata.HasPermission(permissions, permissionId)) return false;
    }
    return true;
  }

  /**
   * Wait until the page has serialized its own components — and until the
   * registration that ends up owning them is the current one: a registration
   * starting while this waits installs its own gate, and a run released by the
   * old one would resolve its anchors against components the new one has yet
   * to write.
   */
  private async awaitOwnComponents() {
    let gate = this.ownComponentsGate;
    await gate;
    while (gate !== this.ownComponentsGate) {
      gate = this.ownComponentsGate;
      await gate;
    }
  }

  private closeOwnComponentsGate() {
    this.ownComponentsReady = false;
    this.releaseOwnComponentsGate();
    this.ownComponentsGate = new Promise<void>((resolve) => {
      this.releaseOwnComponentsGate = resolve;
    });
  }

  /** A declaration conflict is thrown once the other extensions are in place. */
  private async applyRegisteredExtensions() {
    const infos = this.detached
      ? []
      : (metadata.pageExtensions.get(this.pageInfo?.fullId ?? "") ?? []);
    metadata.removeStaleExtensions(this, infos);
    const conflicts: unknown[] = [];
    for (const info of infos) {
      if (!this.extensionEntries.has(info)) {
        await this.addExtension(info).catch((error: unknown) => {
          conflicts.push(error);
        });
      }
    }
    metadata.rebuildLayoutComponents(this);
    if (conflicts.length > 0) throw conflicts[0];
  }

  private registerLayoutRoute(pageInfo: PageInfo) {
    metadata.registerLayoutRoute(
      () => pageController(this.target),
      pageInfo,
      () => this.registration,
      (request, options) => this.resolvePageLayout(request, options),
    );
  }

  private async resolvePageLayout(
    request: PageLayoutRequest,
    { enforceTenantAccessGate = false } = {},
  ) {
    const layout = metadata.registeredLayout(this);
    if (
      metadata.tenantGateRequired(this, enforceTenantAccessGate, request.user)
    ) {
      await metadata.AssertTenantAccess(request.user._id, request.tenantId);
    }
    const components = await metadata.ResolveComponentSlots(layout.components);
    const { loadPermissions, context } = metadata.prepareLayoutContext(request);
    const read = await metadata.readPageRecord(layout.layout, context);
    context.record = read?.record;
    if (this.pageInfo?.publicAccess === true || this.skipComponentPermissions) {
      return metadata.layoutResponse(
        layout,
        await metadata.filterPageHeader(
          this,
          layout,
          loadPermissions,
          context,
          read,
        ),
        components,
      );
    }
    const permissions = await loadPermissions();
    const served = await metadata.filterPageComponents(
      this,
      components,
      permissions,
      context,
    );
    return metadata.layoutResponse(
      layout,
      await metadata.filterPageHeader(
        this,
        layout,
        async () => permissions,
        context,
        read,
      ),
      served,
      components,
    );
  }

  private registersComponentPermissions() {
    return !this.skipComponentPermissions && !this.moduleScoped;
  }

  private componentPermissionId(key: string) {
    return `${this.pagePermissionId}.${key}`;
  }

  private async bindNativeUploadFields(
    serialized: ComponentInfoSerialized,
    id: string,
  ) {
    if (!metadata.prepareUploadOptions(this, serialized, id)) return;
    await this.bindUploadOptions(
      serialized.options,
      serialized.componentName,
      id,
      [],
    );
    for (const child of serialized.children ?? []) {
      await this.bindNativeUploadFields(child.component, `${id}.${child.id}`);
    }
  }

  private async bindUploadOptions(
    value: ComponentInfoSerialized["options"],
    name: string,
    id: string,
    path: string[],
  ) {
    if (!value || !isObject(value)) return;
    if (metadata.isNativeUploadField(value)) {
      await registerNativeUploadField(this, value, name, id, path);
    }
    for (const [key, child] of Object.entries(value)) {
      await this.bindUploadOptions(child, name, id, [...path, key]);
    }
  }

  private async addExtension(info: PageExtensionInfo) {
    const entries = metadata.prepareExtensionEntries(this, info);
    if (!entries) return;
    for (const [declarationIndex, contribution] of info.components.entries()) {
      if (!metadata.isPageExtensionRegistered(info)) break;
      entries.push({
        ...contribution,
        extensionName: info.extensionName,
        declarationIndex,
      });
      try {
        const prepare = metadata.prepareExtensionComponent(
          this,
          info,
          contribution,
        );
        const { serialized } = await metadata.runAsPageExtensionOwner(
          info,
          prepare,
        );
        entries[entries.length - 1].serialized = serialized;
      } catch (error) {
        metadata.reportExtensionFailure(
          this,
          entries,
          info,
          contribution,
          error,
        );
      }
    }
    if (this.detached) {
      metadata.dropExtension(this, info);
    }
  }
}
