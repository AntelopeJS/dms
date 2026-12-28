import type { DmsServerEvent } from "#dms/server";
import { privateSecret } from "../../../server/private-options";
import { readJsonObject } from "../../../server/request-body";
import { readRenderToken, spendRenderToken } from "./render-token";
import { isObject, isString } from "../../dms-core/app/utils/type-check";

const SERVICE_TOKEN_HEADER = "x-dms-service-token";

function failure(status: number, message: string): Response {
  return Response.json({ message }, { status });
}

function renderSecret(event: DmsServerEvent): string | undefined {
  return privateSecret(
    event,
    "htmlRender",
    "serviceSecret",
    "DMS_HTML_RENDER_SECRET",
  );
}

/**
 * `POST /api/html/render`: renders one of the application's email templates
 * for the DMS backend (`GenerateHtml`), which authenticates with a service
 * token signed for the body it sends, rather than a browser session.
 */
export async function renderHtml(event: DmsServerEvent): Promise<Response> {
  const token = readRenderToken(
    event.request.headers.get(SERVICE_TOKEN_HEADER),
    renderSecret(event),
  );
  if (!token) return failure(401, "Invalid service token");
  const sent = event.request.clone();
  const input = await readJsonObject(event);
  if (!spendRenderToken(token, Buffer.from(await sent.arrayBuffer())))
    return failure(401, "Invalid service token");
  if (
    !input ||
    !isString(input.templateName) ||
    input.templateName.trim() === "" ||
    !isObject(input.props)
  )
    return failure(400, "Invalid request body");
  try {
    const html = await event.renderEmail(
      input.templateName,
      input.props ?? {},
      { locale: event.request.headers.get("x-content-language") ?? undefined },
    );
    return Response.json({ html });
  } catch (error) {
    console.error(
      `[dms] Render of the e-mail template "${input.templateName}" failed:`,
      error,
    );
    return failure(
      404,
      `Template "${input.templateName}" not found or render failed`,
    );
  }
}
