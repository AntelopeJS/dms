import { randomUUID } from "node:crypto";
import { MILLISECONDS_PER_SECOND } from "@antelopejs/interface-dms/utils/internal/time";
import { getHtmlRenderConfig } from "../../config";
import { signToken } from "../../utils";
import { HTML_RENDER_NAMESPACE } from "./constants";

export function generateServiceToken(): string {
  const config = getHtmlRenderConfig();

  const expiresInSeconds = Math.floor(
    config.serviceTokenLifetime / MILLISECONDS_PER_SECOND,
  );

  return signToken(
    { namespace: HTML_RENDER_NAMESPACE, purpose: "html-render" },
    config.serviceSecret,
    {
      audience: "dms-frontend",
      expiresIn: expiresInSeconds,
      jwtid: randomUUID(),
    },
  );
}
