/** An ofetch `FetchError` as a refused or unreachable request throws it. */
export function fetchError<Data = undefined>(
  status: number | undefined,
  data?: Data,
) {
  return Object.assign(new Error(`FetchError: ${status ?? "<no response>"}`), {
    name: "FetchError",
    statusCode: status,
    data,
  });
}
