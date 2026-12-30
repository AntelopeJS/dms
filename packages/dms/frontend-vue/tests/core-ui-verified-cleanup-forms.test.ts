// @vitest-environment jsdom
import {
  type App,
  type Component,
  type VNode,
  computed,
  createApp,
  defineComponent,
  h,
  inject,
  nextTick,
  onBeforeUnmount,
  onScopeDispose,
  ref,
  shallowReactive,
  useAttrs,
  useId,
  watch,
} from "vue";
import { DialogRoot } from "reka-ui";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CalendarDate } from "@internationalized/date";
import ConfirmModal from "../layers/dms-ui/app/components/confirm/ConfirmModal.vue";
import DisplayValue from "../layers/dms-ui/app/components/form/components/DisplayValue.vue";
import InputImage from "../layers/dms-ui/app/components/form/components/InputImage.vue";
import type { EmittedCalendarValue } from "../layers/dms-ui/app/components/form/components/calendarValue";
import { isFunction, isObject } from "../layers/dms-core/app/utils/type-check";
import { provideControlField } from "./helpers/control-field";
import { browserRuntime, stubApiData } from "./helpers/api-data-runtime";
import { defined } from "./helpers/defined";

type ComponentAttrs = NonNullable<VNode["props"]>;

let app: App | undefined;
let host: HTMLDivElement;

async function flush(ticks = 4): Promise<void> {
  for (let tick = 0; tick < ticks; tick++) await nextTick();
  await new Promise((resolve) => setTimeout(resolve));
}

function hasPropsObject(
  value: Component,
): value is Component & { props: object } {
  return "props" in value && isObject(value.props) && value.props !== null;
}

function propNamesOf(component: Component): string[] {
  return hasPropsObject(component) ? Object.keys(component.props) : [];
}

function stubCoreGlobals() {
  for (const [name, value] of Object.entries({
    computed,
    ref,
    watch,
    inject,
    useAttrs,
    useId,
    onBeforeUnmount,
    onScopeDispose,
    shallowReactive,
  })) {
    vi.stubGlobal(name, value);
  }
  vi.stubGlobal("useDmsCookie", () => ref(null));
  vi.stubGlobal("useI18n", () => ({
    t: (key: string, params?: Record<string, string | number>) =>
      params ? `${key}:${JSON.stringify(params)}` : key,
    locale: ref("en-GB"),
  }));
  vi.stubGlobal("useApiErrorPresenter", () => ({
    resolveError: (error: Error | string) => ({
      message: error instanceof Error ? error.message : error,
      severity: "error",
    }),
  }));
  vi.stubGlobal("useDmsUserSession", () => ({ user: ref(null) }));
}

beforeEach(() => {
  stubCoreGlobals();
  host = document.createElement("div");
  document.body.append(host);
});

afterEach(() => {
  app?.unmount();
  app = undefined;
  host.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("InputCalendar value conversions (S4-23)", () => {
  it("converts ISO strings, Date ranges, arrays, and bounds, and emits ISO strings", async () => {
    let seenProps: ComponentAttrs = {};
    let triggerModelUpdate: (
      value: Parameters<typeof isObject>[0],
    ) => void = () => {};
    let triggerPlaceholderUpdate: (value: CalendarDate) => void = () => {};
    const emitted: EmittedCalendarValue[] = [];
    const emittedPlaceholders: CalendarDate[] = [];
    const CalendarStub = defineComponent({
      inheritAttrs: false,
      setup(_, { attrs }) {
        seenProps = attrs;
        triggerModelUpdate = (value) => {
          const listener = attrs["onUpdate:modelValue"];
          if (!isFunction(listener))
            throw new Error("Expected update:modelValue listener");
          listener(value);
        };
        triggerPlaceholderUpdate = (value) => {
          const listener = attrs["onUpdate:placeholder"];
          if (!isFunction(listener))
            throw new Error("Expected update:placeholder listener");
          listener(value);
        };
        return () => h("div", { "data-calendar": "" });
      },
    });
    const { default: InputCalendar } =
      await import("../layers/dms-ui/app/components/form/components/InputCalendar.vue");
    const CalendarComponent: Component = InputCalendar;
    app = createApp({
      render: () =>
        h(CalendarComponent, {
          modelValue: {
            start: new Date("2026-05-01T12:00:00Z"),
            end: "2026-05-10T08:00:00Z",
          },
          minDate: "2026-05-01",
          maxDate: "2026-05-31T23:59:59Z",
          "onUpdate:modelValue": (value: EmittedCalendarValue) =>
            emitted.push(value),
          "onUpdate:placeholder": (value: CalendarDate) =>
            emittedPlaceholders.push(value),
        }),
    });
    app.config.globalProperties.$t = (key: string) => key;
    app.component("UCalendar", CalendarStub);
    app.mount(host);
    await flush();

    expect(seenProps.modelValue).toEqual({
      start: new CalendarDate(2026, 5, 1),
      end: new CalendarDate(2026, 5, 10),
    });
    expect(String(seenProps["min-value"])).toBe("2026-05-01");
    expect(String(seenProps["max-value"])).toBe("2026-05-31");

    triggerModelUpdate(new CalendarDate(2026, 5, 12));
    triggerModelUpdate([
      new CalendarDate(2026, 5, 12),
      new CalendarDate(2026, 5, 14),
    ]);
    triggerModelUpdate({
      start: new CalendarDate(2026, 5, 1),
      end: new CalendarDate(2026, 5, 9),
    });
    triggerModelUpdate(null);
    triggerPlaceholderUpdate(new CalendarDate(2026, 6, 1));
    expect(emitted).toEqual([
      "2026-05-12",
      ["2026-05-12", "2026-05-14"],
      { start: "2026-05-01", end: "2026-05-09" },
      null,
    ]);
    expect(String(emittedPlaceholders[0])).toBe("2026-06-01");
  });
});

describe("DatePicker calendar value conversions (S4-23)", () => {
  it("converts range array modelValue and bounds in DatePicker and emits ISO values", async () => {
    let seenProps: ComponentAttrs = {};
    let triggerModelUpdate: (
      value: Parameters<typeof isObject>[0],
    ) => void = () => {};
    const emitted: EmittedCalendarValue[] = [];
    const { default: DatePicker } =
      await import("../layers/dms-ui/app/components/form/components/DatePicker.vue");
    const PickerComponent: Component = DatePicker;
    app = createApp({
      render: () =>
        h(PickerComponent, {
          id: "range-field",
          range: true,
          minDate: "2026-01-01",
          maxDate: "2026-12-31",
          modelValue: ["2026-03-04T00:00:00Z", "2026-03-09T00:00:00Z"],
          "onUpdate:modelValue": (value: EmittedCalendarValue) =>
            emitted.push(value),
        }),
    });
    provideControlField(app, "range-field", new Map());
    app.component(
      "UPopover",
      defineComponent({
        setup:
          (_, { slots }) =>
          () =>
            h("div", [slots.default?.(), slots.content?.()]),
      }),
    );
    app.component(
      "UButton",
      defineComponent({
        props: { label: String },
        setup: (props) => () => h("button", props.label),
      }),
    );
    app.component(
      "UCalendar",
      defineComponent({
        inheritAttrs: false,
        setup(_, { attrs }) {
          seenProps = attrs;
          triggerModelUpdate = (value) => {
            const listener = attrs["onUpdate:modelValue"];
            if (!isFunction(listener))
              throw new Error("Expected update listener");
            listener(value);
          };
          return () => h("div");
        },
      }),
    );
    app.mount(host);
    await flush();

    expect(seenProps.modelValue).toEqual({
      start: new CalendarDate(2026, 3, 4),
      end: new CalendarDate(2026, 3, 9),
    });
    expect(String(seenProps["min-value"])).toBe("2026-01-01");
    expect(String(seenProps["max-value"])).toBe("2026-12-31");

    triggerModelUpdate({
      start: new CalendarDate(2026, 4, 1),
      end: new CalendarDate(2026, 4, 3),
    });
    expect(emitted).toEqual([{ start: "2026-04-01", end: "2026-04-03" }]);
  });
});

describe("ConfirmModal props contract (S2-27)", () => {
  it("exposes all ConfirmOptions props and confirms cleanly", async () => {
    const propNames = propNamesOf(ConfirmModal);
    for (const key of [
      "title",
      "description",
      "confirmLabel",
      "cancelLabel",
      "initialFocus",
      "color",
      "confirmIcon",
      "blocked",
      "icon",
      "impact",
      "body",
      "confirmText",
      "confirmTextCaseInsensitive",
      "fields",
      "component",
      "secondaryAction",
      "validate",
      "onConfirm",
    ]) {
      expect(propNames).toContain(key);
    }

    const closed: boolean[] = [];
    const onConfirm = vi.fn().mockResolvedValue(true);
    vi.stubGlobal("resolveDmsComponent", () => null);
    app = createApp({
      render: () =>
        h(ConfirmModal, {
          title: "Delete record",
          description: "Cannot be undone",
          color: "error",
          icon: false,
          onConfirm,
          onClose: (value: boolean) => closed.push(value),
        }),
    });
    app.config.globalProperties.$t = (key: string) => key;
    app.component(
      "UModal",
      defineComponent({
        setup:
          (_, { slots }) =>
          () =>
            h(DialogRoot, { open: true }, () =>
              h("div", [slots.header?.(), slots.body?.(), slots.footer?.()]),
            ),
      }),
    );
    app.component(
      "UButton",
      defineComponent({
        props: { label: String },
        setup:
          (props, { attrs }) =>
          () =>
            h("button", attrs, props.label),
      }),
    );
    app.component(
      "DmsIconWell",
      defineComponent({ setup: () => () => h("i", { "data-well": "" }) }),
    );
    app.mount(host);
    await flush();

    expect(host.querySelector("[data-well]")).toBeNull();
    defined(
      host.querySelector<HTMLButtonElement>('[data-confirm-action="confirm"]'),
    ).click();
    await flush();
    expect(onConfirm).toHaveBeenCalledWith({});
    expect(closed).toEqual([true]);
  });
});

interface ReceivedDisplayProps {
  modelValue?: string;
  customProp?: string;
}

describe("DisplayValue fallthrough attributes (S3-22)", () => {
  it("forwards attrs once to a dedicated display component without duplicating classes", async () => {
    const received: ReceivedDisplayProps = {};
    const Dedicated = defineComponent({
      props: {
        modelValue: { type: String, default: "" },
        customProp: { type: String, default: "" },
      },
      setup(props) {
        received.modelValue = props.modelValue;
        received.customProp = props.customProp;
        return () => h("span", { "data-dedicated": "" }, `${props.modelValue}`);
      },
    });
    vi.stubGlobal("useDataTypes", () => ({
      getDataType: (id: string) =>
        id === "badge" ? { displayComponent: Dedicated } : undefined,
    }));

    app = createApp({
      render: () =>
        h(DisplayValue, {
          type: "badge",
          modelValue: "active",
          customProp: "extra",
          class: "custom-display",
          "data-marker": "ok",
        }),
    });
    app.mount(host);
    await flush();

    const span = defined(host.querySelector("[data-dedicated]"));
    expect(received).toEqual({ modelValue: "active", customProp: "extra" });
    expect(span.getAttribute("data-marker")).toBe("ok");
    expect(
      span.className.split(/\s+/).filter((c) => c === "custom-display"),
    ).toEqual(["custom-display"]);
  });
});

describe("InputImage file constraint checks (S4-11)", () => {
  function mountImage(
    props: Partial<InstanceType<typeof InputImage>["$props"]>,
    presignMock = vi.fn(),
  ) {
    stubApiData(presignMock);
    vi.stubGlobal("useUploadWithProgress", () => ({
      uploadWithProgress: vi.fn().mockResolvedValue(undefined),
    }));
    vi.stubGlobal("useFormField", () => ({
      emitFormChange: vi.fn(),
      color: ref(undefined),
      ariaAttrs: ref({}),
    }));
    vi.stubGlobal("CONTENT_LANGUAGE_HEADER", "x-content-language");
    vi.stubGlobal("URL", {
      ...URL,
      createObjectURL: () => "blob:preview",
      revokeObjectURL: () => {},
    });

    app = createApp({
      render: () => h(InputImage, props),
    });
    browserRuntime(app);
    app.component("UIcon", defineComponent({ setup: () => () => h("i") }));
    app.component(
      "UButton",
      defineComponent({ setup: () => () => h("button") }),
    );
    app.component("UInput", defineComponent({ setup: () => () => h("input") }));
    app.component("UModal", defineComponent({ setup: () => () => h("div") }));
    app.component(
      "DmsFieldError",
      defineComponent({
        props: { message: String },
        setup: (p) => () => h("p", { "data-rejection": "" }, p.message),
      }),
    );
    app.mount(host);
  }

  function dropFile(file: File) {
    const zone = defined(host.querySelector("button"));
    const event = new Event("drop", { bubbles: true, cancelable: true });
    Object.defineProperty(event, "dataTransfer", {
      value: { files: [file] },
    });
    zone.dispatchEvent(event);
  }

  it("checks size before mimetype, rejects non-images and disallowed mimetypes, and lifts pick-time size cap when resize is set", async () => {
    const presign = vi.fn().mockResolvedValue({
      uploadUrl: "https://upload.test/img",
      resourceKey: "img-1",
      headers: {},
    });
    mountImage(
      {
        constraints: {
          maxSize: 10,
          allowedMimetypes: ["image/png"],
        },
      },
      presign,
    );
    await flush();

    dropFile(new File(["x".repeat(20)], "doc.txt", { type: "text/plain" }));
    await flush();
    expect(host.querySelector("[data-rejection]")?.textContent).toContain(
      "dms.form.image.rejected_size",
    );

    dropFile(new File(["abc"], "doc.txt", { type: "text/plain" }));
    await flush();
    expect(host.querySelector("[data-rejection]")?.textContent).toContain(
      "dms.form.image.rejected_type",
    );

    dropFile(new File(["abc"], "photo.jpg", { type: "image/jpeg" }));
    await flush();
    expect(host.querySelector("[data-rejection]")?.textContent).toContain(
      "dms.form.image.rejected_type",
    );
    expect(presign).not.toHaveBeenCalled();

    dropFile(new File(["abc"], "ok.png", { type: "image/png" }));
    await flush();
    expect(presign).toHaveBeenCalledTimes(1);
  });

  it("still rejects non-images even when resize lifts pick-time maxSize", async () => {
    const presign = vi.fn();
    mountImage(
      {
        constraints: { maxSize: 10 },
        resize: { maxWidth: 100, maxHeight: 100 },
      },
      presign,
    );
    await flush();

    dropFile(new File(["x".repeat(50)], "big.txt", { type: "text/plain" }));
    await flush();
    expect(host.querySelector("[data-rejection]")?.textContent).toContain(
      "dms.form.image.rejected_type",
    );
    expect(presign).not.toHaveBeenCalled();
  });
});
