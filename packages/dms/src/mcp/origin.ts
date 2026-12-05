import type { IncomingMessage } from "node:http";
import { Logging } from "@antelopejs/interface-core/logging";
import { getConfig } from "../config";
import { isLoopbackUrl } from "./backend-url";

const IPV4_MAPPED_PREFIX = "::ffff:";

let warnedBackendUrl: string | undefined;

function warnIgnoredBackendUrl(backendUrl: string): void {
  if (warnedBackendUrl === backendUrl) return;
  warnedBackendUrl = backendUrl;
  Logging.Warn(
    `[DMS] mcp.backendUrl (${backendUrl}) is not on this machine, so the MCP data tools ignore it and call the DMS on the address each member call arrives on: they send a member's credential only to this machine. Set it to a loopback URL, or remove it.`,
  );
}

function configuredBackendOrigin(): string | undefined {
  const backendUrl = getConfig().mcp?.backendUrl;
  if (backendUrl === undefined) return undefined;
  if (isLoopbackUrl(backendUrl)) return new URL(backendUrl).origin;
  warnIgnoredBackendUrl(backendUrl);
  return undefined;
}

/**
 * The origin of the backend a member's tools call the DMS's routes on, and the
 * only one the member's credential is sent to: `mcp.backendUrl` when it is set
 * on this machine, else the address of the socket that received the request,
 * with one warning per value that names a `mcp.backendUrl` it ignores. None
 * for a request that arrived on no TCP address, such as a unix socket,
 * without `mcp.backendUrl`.
 */
export function receivingOrigin(request: IncomingMessage): string | undefined {
  const configured = configuredBackendOrigin();
  if (configured !== undefined) return configured;
  const { localAddress, localPort } = request.socket;
  if (localAddress === undefined || localPort === undefined) return undefined;
  const protocol =
    "encrypted" in request.socket && request.socket.encrypted === true
      ? "https"
      : "http";
  const address = localAddress.replace(IPV4_MAPPED_PREFIX, "");
  const host = address.includes(":") ? `[${address}]` : address;
  return `${protocol}://${host}:${localPort}`;
}
