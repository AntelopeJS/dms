import {
  InterfaceFunction,
  RegisteringProxy,
} from "@antelopejs/interface-core";
import type { HtmlTemplateInfo, HtmlTemplateRef } from "./types";

export * from "./types";

/**
 * @internal
 */
export namespace internal {
  export const RegisterHtmlTemplate = new RegisteringProxy<
    (info: HtmlTemplateInfo) => void
  >();
}

/**
 * Renders a template to HTML by calling the frontend render endpoint.
 *
 * It does not look the name up in the registry: the render endpoint refuses a
 * name it does not know.
 * @param template The reference `RegisterHtmlTemplate` returned
 * @param props The data of the template, sent as JSON. The render endpoint
 * refuses anything but an object, and the compiler does not check it against
 * the props type of `template`
 * @param language The language to render in, of which the first two letters
 * count. English when it is left out or has no translation
 * @throws Error if the render endpoint is unreachable or returns an error, if it
 * answers no HTML, if it takes longer than `htmlRender.renderTimeout` (10
 * seconds by default), or if neither `htmlRender.renderEndpoint` nor
 * `clientBaseUrl` is set. The message starts with `Failed to render HTML
 * template:`, except for an unreachable endpoint and a timeout, which reject
 * with the error of `fetch`
 */
export const GenerateHtml =
  InterfaceFunction<
    <TProps = unknown>(
      template: HtmlTemplateRef<TProps>,
      props: TProps,
      language?: string,
    ) => Promise<string>
  >();

/** Returns template info by name, or undefined if not registered. */
export const GetHtmlTemplate =
  InterfaceFunction<(key: string) => HtmlTemplateInfo | undefined>();

/**
 * Returns all registered templates as a Record<name, info>. The object is a
 * copy: changing it leaves the registry as it is.
 */
export const GetAllHtmlTemplates =
  InterfaceFunction<() => Record<string, HtmlTemplateInfo>>();

/**
 * Registers an HTML template and returns a typed reference for use with GenerateHtml.
 *
 * Registering a name again replaces its entry. The DMS registers the names of
 * its own emails: `EmailUserValidation`, `EmailResetPassword`, `EmailTwoFactor`,
 * `EmailAdminInvite`, `EmailChangeVerification`, `EmailChangeNotice` and
 * `EmailExportReady`.
 * @example
 * const WelcomeEmail = RegisterHtmlTemplate<{ userName: string }>("welcome-email");
 * const html = await GenerateHtml(WelcomeEmail, { userName: "John" });
 */
export function RegisterHtmlTemplate<TProps = unknown>(
  name: string,
): HtmlTemplateRef<TProps> {
  internal.RegisterHtmlTemplate.register({
    name,
  });

  return { name };
}
