// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import {
  computed,
  createApp,
  defineComponent,
  h,
  nextTick,
  onBeforeUnmount,
  onMounted,
  reactive,
  ref,
  watch,
  watchEffect,
  type App,
} from "vue";
import { useHead, useSeoMeta } from "@unhead/vue";
import { createHead, renderSSRHead } from "@unhead/vue/server";
import { z } from "zod";
import { useAuthFormError } from "../layers/dms-auth/app/entries/composables/useAuthFormError";
import SignupPage from "../layers/dms-auth/app/custom-pages/auth/signup.vue";
import Sidebar from "../layers/dms-layout/app/entries/components/layout/DashboardSidebar";
import {
  applyMenuRouteState,
  translateMenuItems,
} from "../layers/dms-core/app/utils/menu";
import { browserRuntime, stubApiData } from "./helpers/api-data-runtime";
import { dmsAppContext } from "./fixtures/dmsAppContext";
import { stubModuleReads } from "./helpers/installed-modules-runtime";
import { freshDmsState, sharedDmsCookie } from "./state-stub";

describe("seo plugin head tags", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("sets titleTemplate and description meta via useSeoMeta and skips /dms-preview", async () => {
    const metaTitle = ref("Acme Portal");
    const metaDescription = ref("Customer workspace");
    const refresh = vi.fn(async () => {});
    const route = reactive({ path: "/dashboard" });

    vi.stubGlobal("defineDmsPlugin", (plugin: () => Promise<void>) => plugin);
    vi.stubGlobal("useDmsRoute", () => route);
    vi.stubGlobal("useSystemState", () => ({
      metaTitle,
      metaDescription,
      refresh,
    }));
    vi.stubGlobal("useSeoMeta", useSeoMeta);
    vi.stubGlobal("useHead", useHead);

    const { default: seoPlugin } =
      await import("../layers/dms-layout/app/plugins/seo");

    const head = createHead();
    const app = createApp({ render: () => null });
    app.use(head);
    await app.runWithContext(() => seoPlugin(dmsAppContext(app)));
    app.runWithContext(() => useHead({ title: "Invoices" }));

    const rendered = await renderSSRHead(head);
    expect(rendered.headTags).toContain(
      "<title>Invoices | Acme Portal</title>",
    );
    expect(rendered.headTags).toContain(
      '<meta name="description" content="Customer workspace">',
    );
    expect(rendered.headTags).toContain(
      '<meta property="og:description" content="Customer workspace">',
    );
    expect(rendered.headTags).toContain(
      '<meta name="twitter:card" content="summary_large_image">',
    );

    const untitledHead = createHead();
    const untitledApp = createApp({ render: () => null });
    untitledApp.use(untitledHead);
    await untitledApp.runWithContext(() =>
      seoPlugin(dmsAppContext(untitledApp)),
    );
    const untitledRendered = await renderSSRHead(untitledHead);
    expect(untitledRendered.headTags).toContain("<title>Acme Portal</title>");
    expect(untitledRendered.headTags).toContain(
      '<meta name="description" content="Customer workspace">',
    );

    const previewHead = createHead();
    const previewApp = createApp({ render: () => null });
    previewApp.use(previewHead);
    route.path = "/dms-preview";
    await previewApp.runWithContext(() => seoPlugin(dmsAppContext(previewApp)));
    const previewRendered = await renderSSRHead(previewHead);
    expect(previewRendered.headTags).not.toContain("Acme Portal");
  });
});

describe("useAuthFormError", () => {
  afterEach(() => {
    document.body.innerHTML = "";
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("sets field errors and focuses the first errored control after timeout", async () => {
    vi.useFakeTimers();
    vi.stubGlobal("useApiErrorPresenter", () => ({
      resolveError: (message: string) => ({ message, severity: "error" }),
    }));
    vi.stubGlobal("getPluginI18n", () => ({
      i18n: {
        locale: ref("en-GB"),
        te: () => true,
        setLocale: vi.fn(async () => {}),
      },
    }));

    document.body.innerHTML =
      '<input id="field-email"><input id="field-password">';
    const setErrors = vi.fn();
    const form = ref({
      setErrors,
      getErrors: () => [{ id: "field-password" }, { id: "field-email" }],
      validate: vi.fn(async () => undefined),
    });

    const { formError, showError } = useAuthFormError();
    const handled = await showError(
      { statusCode: 400, data: { field: "email", message: "Invalid email" } },
      "page.auth.error_title",
      { fields: ["email", "password"], form },
    );

    expect(handled).toBe(true);
    expect(formError.value).toBeNull();
    expect(setErrors).toHaveBeenCalledWith([
      { name: "email", message: "Invalid email" },
    ]);

    vi.runAllTimers();
    expect(document.activeElement?.id).toBe("field-email");
  });
});

describe("DashboardSidebar toggle prop", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host?.remove();
    vi.unstubAllGlobals();
  });

  it("passes toggle=false to UDashboardSidebar so Nuxt UI renders no sidebar toggle", () => {
    Object.entries({
      computed,
      ref,
      watch,
      onMounted,
      onBeforeUnmount,
    }).forEach(([key, value]) => vi.stubGlobal(key, value));
    vi.stubGlobal("useI18n", () => ({
      t: (key: string) => key,
      locale: ref("en"),
    }));
    stubModuleReads();
    vi.stubGlobal("useDmsAppConfig", () => ({}));
    vi.stubGlobal("useTranslation", () => ({
      processI18n: (value: string) => value,
    }));
    vi.stubGlobal("useDmsRoute", () =>
      reactive({ path: "/settings", query: {} }),
    );
    vi.stubGlobal("useDmsState", freshDmsState);
    vi.stubGlobal("isDmsHydrating", () => false);
    vi.stubGlobal("useDmsCookie", sharedDmsCookie(new Map()));
    vi.stubGlobal("useSiteLayout", () => ({
      siteLayout: ref({}),
      siteLayoutTree: ref(),
      findMatchingRoute: () => null,
      findMatchingRouteOrCategory: () => null,
    }));
    vi.stubGlobal("useFavoritePages", () => ({
      cleanupInvalidFavorites: vi.fn(),
      sortedFavorites: ref([]),
    }));
    vi.stubGlobal("useIsOwner", () => ref(true));
    vi.stubGlobal("useCurrentModule", () => computed(() => null));
    vi.stubGlobal("useSidebarWidgets", () => ({ widgets: ref([]) }));
    vi.stubGlobal("useHomepage", () => "/settings");
    vi.stubGlobal("collectOpenItemIds", () => []);
    vi.stubGlobal("translateMenuItems", translateMenuItems);
    vi.stubGlobal("applyMenuRouteState", applyMenuRouteState);

    let receivedToggle: boolean | undefined;
    host = document.createElement("div");
    app = createApp(Sidebar);
    app.component(
      "UDashboardSidebar",
      defineComponent({
        props: { toggle: { type: Boolean, default: true } },
        setup(props) {
          receivedToggle = props.toggle;
          return () => h("aside");
        },
      }),
    );
    for (const name of [
      "DmsLink",
      "DmsNavigationMenu",
      "DmsDashboardSearch",
      "UDashboardSearchButton",
      "UButton",
      "UIcon",
    ]) {
      app.component(name, defineComponent({ render: () => null }));
    }
    app.mount(host);
    expect(receivedToggle).toBe(false);
  });
});

describe("signup closed invitation on login refusal", () => {
  let app: App | undefined;
  let host: HTMLDivElement;

  afterEach(() => {
    app?.unmount();
    app = undefined;
    host?.remove();
    vi.unstubAllGlobals();
  });

  it("shows the closed-invitation card when InvitationLoginForm emits refused", async () => {
    const route = reactive({
      query: { token: "tok-1", email: "user@example.com" },
    });
    const authFetch = vi.fn(async () => ({
      joinBy: "login",
      hasAccount: true,
    }));
    const loginFetch = vi.fn().mockRejectedValue({
      statusCode: 400,
      data: "error.invite_expired",
    });

    Object.entries({ computed, ref, reactive, watch, watchEffect }).forEach(
      ([key, value]) => vi.stubGlobal(key, value),
    );
    vi.stubGlobal("useI18n", () => ({
      locale: ref("en"),
      locales: ref([{ code: "en" }]),
      setLocale: vi.fn(),
    }));
    vi.stubGlobal("useHomepage", () => "/");
    vi.stubGlobal("useDmsApp", () => ({
      runWithContext: <T>(fn: () => T) => fn(),
    }));
    vi.stubGlobal("useDmsRoute", () => route);
    vi.stubGlobal("useApiErrorPresenter", () => ({
      resolveError: () => ({
        message: "error",
        severity: "error",
      }),
    }));
    vi.stubGlobal("getPluginI18n", () => ({
      i18n: {
        locale: ref("en"),
        te: () => true,
        setLocale: vi.fn(async () => {}),
      },
    }));
    vi.stubGlobal("$fetch", loginFetch);
    vi.stubGlobal("passwordSchema", z.string());
    vi.stubGlobal("usePasswordStrength", () => ({
      strength: ref([]),
      score: ref(0),
      color: ref("error"),
    }));
    stubApiData(authFetch);

    host = document.createElement("div");
    app = createApp(SignupPage);
    app.config.globalProperties.$t = (key: string) => key;
    browserRuntime(app);

    const Pass = defineComponent({
      inheritAttrs: false,
      props: { title: String },
      setup:
        (props, { attrs, slots }) =>
        () =>
          h("div", attrs, [props.title, slots.default?.()]),
    });
    const Form = defineComponent({
      emits: ["submit"],
      setup:
        (_, { emit, slots }) =>
        () =>
          h(
            "form",
            {
              onSubmit: (event: Event) => {
                event.preventDefault();
                emit("submit");
              },
            },
            slots.default?.(),
          ),
    });
    for (const name of [
      "DmsCardPanel",
      "DmsIconWell",
      "UIcon",
      "UFormField",
      "UInput",
      "DmsOAuthButtons",
      "DmsPasswordStrength",
      "DmsLink",
      "UCheckbox",
      "UAlert",
    ]) {
      app.component(name, Pass);
    }
    app.component("UForm", Form);
    app.component(
      "UButton",
      defineComponent({
        props: { label: String },
        setup: (props) => () => h("button", props.label),
      }),
    );

    app.mount(host);
    for (let tick = 0; tick < 6; tick++) await nextTick();
    await new Promise((done) => setTimeout(done, 0));

    const loginForm = host.querySelector("form");
    expect(loginForm).not.toBeNull();
    loginForm?.dispatchEvent(new Event("submit"));
    for (let tick = 0; tick < 6; tick++) await nextTick();
    await new Promise((done) => setTimeout(done, 0));

    expect(
      host.querySelector('[data-testid="signup-invalid-invitation"]'),
    ).not.toBeNull();
    expect(host.textContent).toContain("page.signup.invitation_expired_title");
  });
});
