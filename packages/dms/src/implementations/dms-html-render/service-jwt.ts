import { createHash, randomUUID } from "node:crypto";
import { MILLISECONDS_PER_SECOND } from "@antelopejs/interface-dms/utils/internal/time";
import { getHtmlRenderConfig } from "../../config";
import { signToken } from "../../utils";
import { HTML_RENDER_NAMESPACE } from "./constants";

/** A token that lets the frontend server render `body`, the exact text of the request, and no other. */
export function generateServiceToken(body: string): string {
  const config = getHtmlRenderConfig();

  const expiresInSeconds = Math.floor(
    config.serviceTokenLifetime / MILLISECONDS_PER_SECOND,
  );

  return signToken(
    {
      namespace: HTML_RENDER_NAMESPACE,
      purpose: "html-render",
      bodyHash: createHash("sha256").update(body).digest("base64url"),
    },
    config.serviceSecret,
    {
      audience: "dms-frontend",
      expiresIn: expiresInSeconds,
      jwtid: randomUUID(),
    },
  );
}
