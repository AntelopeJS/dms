import { GetModel } from "@antelopejs/interface-database-decorators";
import { OAuthClientModel } from "../../../db/models";
import type { OAuthClient } from "../../../db/tables";
import { clientIdUrlRefusal, isClientIdUrl } from "./client-id-url";
import { fetchMetadataDocument } from "./metadata-document-fetch";
import {
  type DocumentMetadata,
  validateMetadataDocument,
} from "./metadata-document";

/**
 * The same sentence for every reason a document could not be fetched, so a
 * caller cannot tell which names resolve inside the DMS's network or which
 * ports answer there.
 */
export const DOCUMENT_NOT_FETCHED =
  "The client's metadata document could not be fetched";

/** What the authorization request needs of its client. */
export type ResolvedClient = Pick<OAuthClient, "_id" | "redirectUris">;

/** The client a `client_id` names, or why the authorization request is refused. */
export type ClientResolution =
  | { found: true; client: ResolvedClient }
  | { found: false; refusal: string };

function notFound(refusal: string): ClientResolution {
  return { found: false, refusal };
}

function isFresh(client: OAuthClient | undefined, now: Date): boolean {
  return (
    client?.metadataExpiresAt !== undefined &&
    client.metadataExpiresAt.getTime() > now.getTime()
  );
}

async function updateClient(
  clientId: string,
  metadata: DocumentMetadata,
  expiresAt: Date,
): Promise<void> {
  await GetModel(OAuthClientModel).update(clientId, {
    clientName: metadata.clientName,
    redirectUris: metadata.redirectUris,
    metadataExpiresAt: expiresAt,
  });
}

/**
 * Keeps what a document said: updates the stored row, or inserts it. The
 * database has no upsert, so an insert that loses to a concurrent first
 * authorization of the same URL falls back to the update.
 */
async function storeDocumentClient(
  clientId: string,
  metadata: DocumentMetadata,
  expiresAt: Date,
  stored: OAuthClient | undefined,
  now: Date,
): Promise<void> {
  if (stored !== undefined) {
    await updateClient(clientId, metadata, expiresAt);
    return;
  }
  const model = GetModel(OAuthClientModel);
  try {
    await model.insert({
      _id: clientId,
      ...metadata,
      metadataExpiresAt: expiresAt,
      createdAt: now,
      lastUsedAt: now,
    });
  } catch (error) {
    if ((await model.get(clientId)) === undefined) throw error;
    await updateClient(clientId, metadata, expiresAt);
  }
}

async function documentClient(
  clientId: string,
  now: Date,
): Promise<ClientResolution> {
  const rule = clientIdUrlRefusal(clientId);
  if (rule !== undefined) return notFound(rule);
  const stored = await GetModel(OAuthClientModel).get(clientId);
  if (stored !== undefined && isFresh(stored, now)) {
    return { found: true, client: stored };
  }
  const fetched = await fetchMetadataDocument(clientId);
  if (fetched === undefined) return notFound(DOCUMENT_NOT_FETCHED);
  const validation = validateMetadataDocument(clientId, fetched.document);
  if (!validation.valid) return notFound(validation.refusal);
  const expiresAt = new Date(now.getTime() + fetched.freshForMs);
  await storeDocumentClient(
    clientId,
    validation.metadata,
    expiresAt,
    stored,
    now,
  );
  return {
    found: true,
    client: { _id: clientId, redirectUris: validation.metadata.redirectUris },
  };
}

/**
 * The client an authorization request names. A `client_id` that parses as a
 * URL names a client metadata document: its stored copy while that is fresh,
 * otherwise the document fetched again. Any other `client_id` names a
 * registered client.
 */
export async function resolveClient(
  clientId: string,
  now: Date,
): Promise<ClientResolution> {
  if (isClientIdUrl(clientId)) return documentClient(clientId, now);
  const client = await GetModel(OAuthClientModel).get(clientId);
  return client ? { found: true, client } : notFound("Unknown client_id");
}
