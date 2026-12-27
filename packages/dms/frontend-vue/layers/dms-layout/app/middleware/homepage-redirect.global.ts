export default defineDmsMiddleware((to, from) => {
  if (to.path !== "/") {
    return;
  }

  const homepage = useHomepage();

  if (homepage !== "/") {
    if (from.path === to.path) {
      return navigateDms(homepage, { replace: true });
    }
    return homepage;
  }
});
