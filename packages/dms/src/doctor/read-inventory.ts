import type { ControllerClass, RouteHandler } from "@antelopejs/interface-api";
import { prototypeOf } from "@antelopejs/interface-dms/utils/internal/decorated-class";
import { internal as saasMode } from "../implementations/dms/saas-mode";
import type { DoctorSource } from "./findings";
import { isFrameworkScript } from "./framework-code";
import type {
  DataControllerRecord,
  Inventory,
  PublicBy,
  RouteRecord,
} from "./inventory";
import {
  type DataControllerFacts,
  readDataController,
} from "./read-data-controllers";
import { type PageRoutes, readPageRoutes, readPages } from "./read-pages";
import { guardsOf, defaultRouteOf, servingRoutes } from "./read-routes";
import { type Located, locateDeclarations } from "./source-location";

const PAGE_ROUTE_ROOT = "/dms/pages";

type Callback = RouteHandler["callback"];

function controllerKey(controller: ControllerClass): string {
  return `${controller.name}@${controller.location}`;
}

/** The member of the controller, or of one of its ancestors, that holds `callback`. */
function memberNameOf(
  controller: ControllerClass,
  callback: Callback,
): string | undefined {
  let prototype: object | null = prototypeOf(controller);
  while (prototype !== null && prototype !== Object.prototype) {
    const owner = prototype;
    const found = Object.getOwnPropertyNames(owner).find(
      (name) =>
        Object.getOwnPropertyDescriptor(owner, name)?.value === callback,
    );
    if (found !== undefined) return found;
    prototype = Reflect.getPrototypeOf(owner);
  }
  return undefined;
}

function classSource(
  located: Located | undefined,
  symbol: string,
): DoctorSource {
  const position = located?.position;
  return position
    ? { symbol, file: position.file, line: position.line }
    : { symbol };
}

/**
 * The route's callback when the project wrote it, else its controller class: a
 * library's handler is no place to make the fix.
 */
function routeSource(
  handler: RouteHandler,
  locations: ReadonlyMap<unknown, Located | undefined>,
): DoctorSource {
  const { controller, callback } = handler;
  const member = memberNameOf(controller, callback);
  const own = locations.get(callback);
  if (own?.position && !isFrameworkScript(own.scriptPath)) {
    return classSource(
      own,
      member === undefined ? controller.name : `${controller.name}.${member}`,
    );
  }
  return classSource(locations.get(controller), controller.name);
}

function ownerPageOf(
  location: string,
  pages: readonly PageRoutes[],
): string | undefined {
  const owner = pages
    .filter(
      ({ routePath }) =>
        routePath !== PAGE_ROUTE_ROOT &&
        (location === routePath || location.startsWith(`${routePath}/`)),
    )
    .sort((left, right) => right.routePath.length - left.routePath.length)[0];
  return owner?.fullId;
}

function publicByOf(
  handler: RouteHandler,
  publicControllers: ReadonlySet<string>,
): PublicBy | undefined {
  return publicControllers.has(controllerKey(handler.controller))
    ? "public-page"
    : undefined;
}

/**
 * Reads the registries once and answers plain data. This and the readers it
 * calls are the only code that touches the route, page and data registries,
 * the guard stamps and the inspector.
 *
 * @param projectPath Root the sources' files are relative to
 */
export async function readInventory(projectPath: string): Promise<Inventory> {
  const serving = servingRoutes();
  const pageRoutes = readPageRoutes();
  const publicControllers = new Set(
    pageRoutes
      .filter((page) => page.publicAccess)
      .map((page) => controllerKey(page.controller)),
  );
  const controllers = new Map<string, ControllerClass>(
    serving.map(({ handler }) => [
      controllerKey(handler.controller),
      handler.controller,
    ]),
  );
  const facts: { controller: ControllerClass; record: DataControllerFacts }[] =
    [];
  for (const controller of controllers.values()) {
    const record = await readDataController(controller);
    if (record) facts.push({ controller, record });
  }
  const targets = [
    ...serving.map(({ handler }) => handler.callback),
    ...controllers.values(),
  ];
  const locations = new Map(
    locateDeclarations(targets, projectPath).map(
      (located, index) => [targets[index], located] as const,
    ),
  );
  const routes: RouteRecord[] = serving.map(({ handler }) => ({
    subject: `${handler.method.toUpperCase()} ${handler.location}`,
    method: handler.method.toUpperCase(),
    location: handler.location,
    source: routeSource(handler, locations),
    guards: guardsOf(handler),
    publicBy: publicByOf(handler, publicControllers),
    defaultRoute: defaultRouteOf(handler),
    ownerPage: ownerPageOf(handler.location, pageRoutes),
  }));
  const dataControllers: DataControllerRecord[] = facts.map(
    ({ controller, record }) => ({
      ...record,
      source: classSource(locations.get(controller), controller.name),
    }),
  );
  return {
    saasMode: saasMode.IsSaasModeRegistered(),
    routes,
    pages: readPages(),
    dataControllers,
  };
}
