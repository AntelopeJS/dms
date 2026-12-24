const REPORT_ENDPOINT = "/api/unknown-components";

const reported = new Set<string>();

export function useUnknownComponentReport(name: () => string): void {
  const { loggedIn } = useDmsUserSession();
  const { $authFetch } = useAuthFetch();
  const route = useDmsRoute();

  onMounted(() => {
    const page = findPageRoute(route.path)?.metadata.fullId;
    if (!page || !loggedIn.value) return;
    const body = { page, component: name() };
    const report = JSON.stringify(body);
    if (reported.has(report)) return;
    reported.add(report);
    void $authFetch(REPORT_ENDPOINT, { method: "POST", body }).catch(() => {});
  });
}
