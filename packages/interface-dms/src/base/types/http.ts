/**
 * Methods of a request a block sends. An option typed `EnumOption<HttpMethod>`
 * also takes the text itself (`"POST"`).
 */
export enum HttpMethod {
  get = "GET",
  post = "POST",
  put = "PUT",
  delete = "DELETE",
  patch = "PATCH",
  head = "HEAD",
  options = "OPTIONS",
}
