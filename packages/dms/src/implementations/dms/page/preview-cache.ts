import { PreviewScopeCache } from "../permission-preview";
import type { PageLayout } from "@antelopejs/interface-dms/page";

export const PREVIEW_LOSS_TTL_MS = 30_000;

export const PREVIEW_LOSS_MAX_SCOPES = 16;

export const PREVIEW_PAGE_CONCURRENCY = 4;

export const viewerLayoutCache = new PreviewScopeCache<PageLayout>(
  PREVIEW_LOSS_TTL_MS,
  PREVIEW_LOSS_MAX_SCOPES,
);

export const previewLossCache = new PreviewScopeCache<boolean>(
  PREVIEW_LOSS_TTL_MS,
  PREVIEW_LOSS_MAX_SCOPES,
);
