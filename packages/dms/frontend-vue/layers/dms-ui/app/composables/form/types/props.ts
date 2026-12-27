import type { z } from "zod";
import type { FormFieldOrGroup, FormSection, FormSectionNav } from "./field";
import type { FormSubmitResponse } from "./api";
import type { FormData } from "./value";
import type {
  FormKind,
  FormSaveMode,
} from "../../../build/composables/form/formFooter";

interface FormComponentProps {
  componentId: string;
  pageId: string;
  routeParams?: Record<string, string>;
  watchActions?: WatchAction[];
  childCount?: number;
}

export interface FormProps extends FormComponentProps {
  title?: string;
  description?: string;
  /** Every entry of the form, the sections' included; none when absent. */
  fields?: FormFieldOrGroup[];
  /**
   * Titled cards splitting the fields, reached from a navigation that marks
   * the ones holding unsaved changes or errors. Entries in no section come
   * first.
   */
  sections?: FormSection[];
  /**
   * `side`: a list beside the sections following the scroll (chips on a
   * narrow form); `jump`: chips above them; `none`. Defaults to `side` from
   * three sections.
   */
  sectionNav?: FormSectionNav;
  fetchUrl?: string;
  fetchUrlMethod?: HttpMethod;
  submitUrl?: string;
  submitUrlMethod?: HttpMethod;
  submitLabel?: string;
  /**
   * How the form offers to save: `bar` (default), a sticky bar shown while
   * there are unsaved changes; `footer`, the footer buttons; `none`;
   * `instant`, no buttons, each change saved on its own. In a drawer or a
   * modal, `bar` and `footer` both use the container's footer.
   */
  saveMode?: FormSaveMode;
  /**
   * `record` (default): keeps its values once saved, Cancel while clean when
   * it has somewhere to go back to. `action` (send, invite, run): Reset and
   * its submit label once a value changes, emptied after a submit.
   */
  kind?: FormKind;
  /** Where Cancel leads a record form on a page; no Cancel without it. */
  backTo?: string;
  successMessage?: string;
  errorMessage?: string;
  schema?: z.core.JSONSchema.BaseSchema;
  watchActions?: WatchAction[];
  onSuccessCallback?: (response?: FormSubmitResponse, data?: FormData) => void;
  fieldsOrientation?: "horizontal" | "vertical";
  submitDefaults?: FormData;
  containerId?: string;
  redirectOnSuccess?: string;
  /** Field of the loaded row a page form names in the breadcrumb. */
  labelKey?: string;
  /** Without the record `fetchUrl` names, "No entry selected", no fields. */
  requiresRecord?: boolean;
}
