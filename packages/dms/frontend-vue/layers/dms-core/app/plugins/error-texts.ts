import { defineDmsPlugin, useDmsUserSession } from "#dms/frontend-module";
import { getPluginI18n } from "../composables/translation/useTranslation";

const CORE_ERRORS = "error";
const MODULE_ERRORS = "errors";

/**
 * Reads every error text on the server render of a visitor who is not signed
 * in. Such a page carries only the messages its render read, and a failed
 * call names its reason later, in the browser: the texts of `error` and of
 * each module's `errors` must already be there for `useApiErrorPresenter`.
 */
export default defineDmsPlugin(() => {
  if (useDmsUserSession().loggedIn.value) return;
  const { i18n } = getPluginI18n();
  const modules = Object.keys(i18n.getLocaleMessage(i18n.locale.value));
  for (const group of [
    CORE_ERRORS,
    ...modules.map((module) => `${module}.${MODULE_ERRORS}`),
  ]) {
    JSON.stringify(i18n.tm(group));
  }
});
