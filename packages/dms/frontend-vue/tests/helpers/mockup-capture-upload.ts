import type { FakeRequest } from "./mockup-notes-backend";

/** One `PUT` of the stored image of a mockup's first page. */
export interface CaptureUpload {
  page: string | undefined;
  drawing: string | undefined;
  design: string | undefined;
  scheme: string | undefined;
  locale: string | undefined;
  image: unknown;
}

/** The upload a `PUT` of a first page's image sent. */
export function uploadOf(init: FakeRequest): CaptureUpload {
  return {
    page: init.query?.page,
    drawing: init.query?.drawing,
    design: init.query?.design,
    scheme: init.query?.scheme,
    locale: init.query?.locale,
    image: init.body,
  };
}
