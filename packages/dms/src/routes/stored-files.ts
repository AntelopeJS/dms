import {
  Context,
  Controller,
  Postfix,
  type RequestContext,
} from "@antelopejs/interface-api";
import { isScriptableType } from "../attachments";

/** What a stored page may still do, on an origin of its own: it reaches no cookie, storage or answer of the dashboard. */
const OWN_ORIGIN =
  "sandbox allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox allow-downloads";

/**
 * The files `@antelopejs/file-storage-local` serves, on the dashboard's own
 * address behind the frontend server. One a browser opens as a page (HTML, SVG
 * and other XML) opens on an origin of its own, so its scripts do not act in
 * the session of whoever opens it.
 */
export class StoredFileController extends Controller("/file-storage") {
  @Postfix("get", "/files")
  giveOwnOrigin(@Context() { response }: RequestContext): void {
    if (isScriptableType(response.getContentType()))
      response.addHeader("Content-Security-Policy", OWN_ORIGIN);
  }
}
