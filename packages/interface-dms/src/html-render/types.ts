/** A template as the registry holds it. */
export interface HtmlTemplateInfo {
  /** The name of the Vue component the frontend renders. */
  name: string;
}

/**
 * A registered template with the type of its props, as `RegisterHtmlTemplate`
 * returns it and `GenerateHtml` takes it.
 */
export interface HtmlTemplateRef<TProps = unknown> {
  /** The name of the Vue component the frontend renders. */
  name: string;
  /** Never set. It carries the type of the props for the compiler only. */
  _propsType?: TProps;
}

/** The `htmlRender` settings of the DMS, which `GenerateHtml` reads. */
export interface HtmlRenderConfig {
  /**
   * Signs the tokens the backend calls the render endpoint with. The frontend
   * server must hold the same value. The default, `dev`, is for development: a
   * production start is refused with it or with an empty value.
   */
  serviceSecret: string;
  /**
   * Lifetime of each render-service token, in milliseconds. The frontend
   * render server rejects tokens valid for more than five minutes. Five minutes
   * by default. The server accepts each token once.
   */
  serviceTokenLifetime: number;
  /**
   * The URL `GenerateHtml` posts to. Without it, `/api/html/render` on the
   * dashboard's origin (`clientBaseUrl`).
   */
  renderEndpoint: string;
}
