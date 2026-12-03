import type { PreviewBlockRect } from "../../layers/dms-ui/app/entries/utils/blockPreview";
import type { FakeRequest } from "./mockup-notes-backend";

/** The body of a `PUT` of the image the Overview captured of a page. */
export interface PageCaptureBody {
  key: string;
  /** The image as a data URL. */
  image: string;
  height?: number;
  blocks?: PreviewBlockRect[];
}

/** A request the viewer sends the fake backend's page captures. */
export interface PageCaptureRequest {
  method?: string;
  body?: PageCaptureBody;
}

/** One capture as `GET /captures` answers it. */
export interface StoredPageCapture {
  key: string;
  /** The image as a data URL. */
  src: string;
  height?: number;
  blocks?: PreviewBlockRect[];
}

/** How the fake backend's captures start. */
export interface FakePageCapturesOptions {
  /** What the server holds, by page id. */
  stored?: Record<string, StoredPageCapture>;
  /** Whether every read waits for {@link FakePageCaptures.releaseReads}. */
  isHeld?: boolean;
  /** Whether every read fails. */
  isReadFailing?: boolean;
}

/** One `PUT` the viewer sent. */
export interface PageCaptureUpload {
  page: string;
  body: PageCaptureBody;
}

function isCaptureRequest(
  init: FakeRequest | PageCaptureRequest | undefined,
): init is PageCaptureRequest {
  return init?.body !== undefined && "image" in init.body;
}

/**
 * The fake backend's captures of a mockup's pages: what `GET /captures`
 * answers, kept as the real one keeps them, and every `PUT` it was sent.
 */
export class FakePageCaptures {
  /** What the server holds, by page id. */
  stored: Record<string, StoredPageCapture>;
  readonly uploads: PageCaptureUpload[] = [];
  /** The requests that read the captures. */
  reads = 0;
  /** Whether a `PUT` fails, as a server that refuses it does. */
  isFailing = false;
  /** Whether the read fails, as a server without the route does. */
  isReadFailing: boolean;
  private release: () => void = () => undefined;
  private readonly held: Promise<void> | undefined;

  constructor(
    private readonly base: string,
    options: FakePageCapturesOptions = {},
  ) {
    this.stored = { ...options.stored };
    this.isReadFailing = options.isReadFailing ?? false;
    this.held = options.isHeld
      ? new Promise((resolve) => {
          this.release = resolve;
        })
      : undefined;
  }

  /** Lets the reads a slow server held answer. */
  releaseReads(): void {
    this.release();
  }

  /** Whether `url` is one of the captures' routes: asked first, so a request to any other route is answered in the same turn as before. */
  handles(url: string): boolean {
    return url === this.base || url.startsWith(`${this.base}/`);
  }

  /** The answer to a request of one of the captures' routes. */
  async answer(
    url: string,
    init: FakeRequest | PageCaptureRequest | undefined,
  ): Promise<{ stored: true } | Record<string, StoredPageCapture>> {
    if (url === this.base) {
      this.reads += 1;
      await this.held;
      if (this.isReadFailing) throw new Error("The server has no such route");
      return { ...this.stored };
    }
    if (!isCaptureRequest(init) || !init.body) {
      throw new Error("The request is not a capture");
    }
    if (this.isFailing) throw new Error("The server refused the capture");
    const page = decodeURIComponent(url.slice(this.base.length + 1));
    this.uploads.push({ page, body: init.body });
    const { key, image, height, blocks } = init.body;
    this.stored[page] = {
      key,
      src: image,
      ...(height !== undefined && { height }),
      ...(blocks && { blocks }),
    };
    return { stored: true };
  }
}
