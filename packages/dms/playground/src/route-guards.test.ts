import assert from "node:assert/strict";
import { IncomingMessage, ServerResponse } from "node:http";
import { Socket } from "node:net";
import { test } from "node:test";
import {
  computeParameter,
  getRegisteredRouteHandlers,
  HTTPResult,
  IsHTTPResult,
  type RequestContext,
  type RouteHandler,
} from "@antelopejs/interface-api";
import { GetMetadata, ImplementInterface } from "@antelopejs/interface-core";
import { DataAPIMeta } from "@antelopejs/interface-data-api/metadata";
import { internal as authInternal } from "@antelopejs/interface-dms/auth";
import { WEBHOOKS_API } from "./hooks/webhook-route";
import "./index";

const HTTP_UNAUTHORIZED = 401;
/** Routes that write nothing but answer the rows of a demo table. */
const ROW_READS = new Set([
  "/api/tasks/custom-row-actions/export",
  "/api/tasks/custom-row-actions/removal-confirm",
  "/api/playground/quick-actions",
  "/api/playground/request-log/",
  "/api/playground/request-log/route",
  "/api/playground/request-log-server/",
  "/api/playground/request-log-server/rows/:id",
]);

ImplementInterface(
  { AuthUserAuthenticator: authInternal.AuthUserAuthenticator },
  {
    AuthUserAuthenticator: () => {
      throw new HTTPResult(
        HTTP_UNAUTHORIZED,
        "$dms.refusals.auth.no_token_provided",
      );
    },
  },
);

/** Whether a data controller generated the route: the DMS then checks the session in its handler. */
function isGenerated({ controller, callback }: RouteHandler): boolean {
  return Object.values(GetMetadata(controller, DataAPIMeta).endpoints).some(
    (endpoint) => endpoint.callback.func === callback,
  );
}

/** A request that carries no credential. */
function anonymousRequest({ method, location }: RouteHandler): RequestContext {
  const rawRequest = new IncomingMessage(new Socket());
  rawRequest.method = method;
  rawRequest.push(null);
  return {
    rawRequest,
    rawResponse: new ServerResponse(rawRequest),
    url: new URL(location, "http://localhost"),
    routeParameters: {},
    response: new HTTPResult(),
  };
}

/** Whether a parameter or a property of the route's handler refuses the request with a 401. */
async function refusesAnonymous(route: RouteHandler): Promise<boolean> {
  const controller = new route.controller();
  const providers = [...route.parameters, ...Object.values(route.properties)];
  const outcomes = await Promise.allSettled(
    providers.map((provider) =>
      computeParameter(anonymousRequest(route), provider, controller),
    ),
  );
  return outcomes.some(
    (outcome) =>
      outcome.status === "rejected" &&
      IsHTTPResult(outcome.reason) &&
      outcome.reason.getStatus() === HTTP_UNAUTHORIZED,
  );
}

/** Resolves when every case has run. */
export const settled =
  test("every demo route that writes, or answers the rows of a table, refuses a request without a session, a webhook excepted, which checks a signature; fails when a route is added to a controller without its guard", async () => {
    const guarded = getRegisteredRouteHandlers()
      .map(({ handler }) => handler)
      .filter((route) => route.mode === "handler" && !isGenerated(route))
      .filter(
        ({ method, location }) =>
          (method.toLowerCase() !== "get" &&
            !location.startsWith(WEBHOOKS_API)) ||
          ROW_READS.has(location),
      );
    const open: string[] = [];
    for (const route of guarded) {
      if (!(await refusesAnonymous(route)))
        open.push(`${route.method} ${route.location}`);
    }
    assert.deepEqual(open, []);
    const reads = guarded.filter(({ location }) => ROW_READS.has(location));
    assert.equal(reads.length, ROW_READS.size);
  });
