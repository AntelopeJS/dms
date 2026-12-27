import type { VNode, VNodeChild } from "vue";
import type {
  DataType,
  DataTypeFormatter,
} from "#dms-core/app/composables/data-types/useDataType";
import { isString } from "#dms-core/app/utils/type-check";
import UIcon from "@nuxt/ui/runtime/vue/components/Icon.vue";
import { childOf, isSet, toneClass } from "./cellHelpers";
import { uiColorVar } from "../../utils/tone";
import { getAppTranslation } from "../../../../../dms-core/app/composables/translation/useTranslation";
import { publicComponent } from "../../registry/publicComponent";

const CELL_TEXT_CLASS = "text-xs";

type CellOptions = Parameters<DataTypeFormatter>[2];

type CellValue = Parameters<DataTypeFormatter>[0];

interface SelectItem {
  value: unknown;
  label: string;
  icon?: string;
  iconColor?: string;
  textColor?: string;
}

interface SelectOptions {
  items?: SelectItem[];
}

interface StatusOptions {
  onlineLabel?: string;
  offlineLabel?: string;
  onlineColor?: string;
  offlineColor?: string;
}

function statusLabel(isOnline: boolean, options: CellOptions): string {
  const { processI18n } = getAppTranslation();
  const opts: StatusOptions = options ?? {};
  return processI18n(
    isOnline
      ? opts.onlineLabel || "$common.status.online"
      : opts.offlineLabel || "$common.status.offline",
  );
}

const formatStatusFilter: DataTypeFormatter = (value, _locale, options) =>
  statusLabel(isSet(value), options);

function renderStatus(value: CellValue, options: CellOptions) {
  const opts: StatusOptions = options ?? {};
  const isOnline = Boolean(value);
  const onlineColor = opts.onlineColor || "primary";
  const offlineColor = opts.offlineColor || "neutral";

  return h(publicComponent("DmsStatusPill"), {
    tone: isOnline ? onlineColor : offlineColor,
    label: statusLabel(isOnline, options),
  });
}

/** v2 status pill: mono label on a tint of its color, led by a dot. */
function renderStatusPill(label: string, color: string) {
  return h(publicComponent("DmsStatusPill"), { tone: color, label });
}

function renderSelectItem(item: SelectItem) {
  const { processI18n } = getAppTranslation();
  const label = processI18n(item.label);
  if (!item.icon && !item.iconColor && !item.textColor) return label;

  const statusColor = item.textColor ?? item.iconColor;
  if (statusColor) return renderStatusPill(label, statusColor);

  const children: VNode[] = [];
  if (item.icon) {
    children.push(
      h(UIcon, {
        name: item.icon,
        class: "size-4 shrink-0",
        style: { color: uiColorVar(item.iconColor) },
      }),
    );
  }
  children.push(
    h(
      "span",
      {
        style: { color: uiColorVar(item.textColor) },
      },
      label,
    ),
  );

  return h("span", { class: "inline-flex items-center gap-1.5" }, children);
}

function renderSelect(value: CellValue, options?: CellOptions) {
  const opts: SelectOptions = options ?? {};
  const formatOne = (val: CellValue) => {
    const item = opts.items?.find((opt) => opt.value === val);
    return item ? renderSelectItem(item) : val;
  };

  if (!Array.isArray(value)) return formatOne(value);

  const rendered = value.map(formatOne);
  if (rendered.every((part) => isString(part))) {
    return rendered.join(", ");
  }
  const children: VNodeChild[] = [];
  rendered.forEach((part, index) => {
    if (index > 0) children.push(", ");
    children.push(childOf(part));
  });
  return h("span", { class: "inline-flex items-center gap-1" }, children);
}

interface IndicatorOptions {
  onLabel?: string;
  offLabel?: string;
  onIcon?: string;
  offIcon?: string;
  /** Defaults to `success`. */
  onTone?: string;
  /** Defaults to `dimmed`. */
  offTone?: string;
}

/**
 * `indicator`: an on/off state as an icon and a word ("On" with a shield),
 * on for a set flag or a non-empty list.
 */
export function renderIndicator(value: CellValue, options: CellOptions) {
  const { processI18n } = getAppTranslation();
  const opts: IndicatorOptions = options ?? {};
  const isOn = isSet(value);
  const icon = isOn ? opts.onIcon : opts.offIcon;
  const label = isOn
    ? (opts.onLabel ?? "$dms.table.filter.boolean.checked")
    : (opts.offLabel ?? "$dms.table.filter.boolean.unchecked");
  return h(
    "span",
    {
      class: [
        "inline-flex items-center gap-1.25",
        CELL_TEXT_CLASS,
        isOn
          ? toneClass(opts.onTone, "success")
          : toneClass(opts.offTone, "dimmed"),
      ],
    },
    [
      icon ? h(UIcon, { name: icon, class: "size-3.75 shrink-0" }) : null,
      processI18n(label),
    ],
  );
}

export const registerStatusType = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "status",
    formatter: {
      default: (value, _locale, options) => renderStatus(value, options),
      is: formatStatusFilter,
      is_not: formatStatusFilter,
    },
  });
};

export const registerSelectType = (
  registerDataType: (dataType: DataType) => void,
) => {
  registerDataType({
    id: "select",
    formatter: {
      default: (value, _locale, options) => renderSelect(value, options),
    },
  });
};
