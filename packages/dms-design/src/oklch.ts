import type { ColorComponent, ColorSpace, ColorValue } from "./color";

export type Vector = readonly [number, number, number];
type Matrix = readonly [Vector, Vector, Vector];

export interface Oklch {
  readonly l: number;
  readonly c: number;
  readonly h: number;
}

function multiply(matrix: Matrix, [x, y, z]: Vector): Vector {
  const [a, b, c] = matrix;
  return [
    a[0] * x + a[1] * y + a[2] * z,
    b[0] * x + b[1] * y + b[2] * z,
    c[0] * x + c[1] * y + c[2] * z,
  ];
}

function signed(value: number, transfer: (magnitude: number) => number) {
  return Math.sign(value) * transfer(Math.abs(value));
}

export function srgbToLinear(value: number): number {
  return signed(value, (magnitude) =>
    magnitude <= 0.04045
      ? magnitude / 12.92
      : ((magnitude + 0.055) / 1.055) ** 2.4,
  );
}

export function linearToSrgb(value: number): number {
  return signed(value, (magnitude) =>
    magnitude > 0.0031308
      ? 1.055 * magnitude ** (1 / 2.4) - 0.055
      : 12.92 * magnitude,
  );
}

const SRGB_TO_XYZ: Matrix = [
  [0.41239079926595934, 0.357584339383878, 0.1804807884018343],
  [0.21263900587151027, 0.715168678767756, 0.07219231536073371],
  [0.01933081871559182, 0.11919477979462598, 0.9505321522496607],
];
const XYZ_TO_SRGB: Matrix = [
  [3.2409699419045226, -1.537383177570094, -0.4986107602930034],
  [-0.9692436362808796, 1.8759675015077202, 0.04155505740717559],
  [0.05563007969699366, -0.20397695888897652, 1.0569715142428786],
];
const P3_TO_XYZ: Matrix = [
  [0.4865709486482162, 0.26566769316909306, 0.1982172852343625],
  [0.2289745640697488, 0.6917385218365064, 0.079286914093745],
  [0, 0.04511338185890264, 1.043944368900976],
];
const A98_TO_XYZ: Matrix = [
  [0.5766690429101305, 0.1855582379065463, 0.1882286462349947],
  [0.29734497525053605, 0.6273635662554661, 0.07529145849399788],
  [0.02703136138641234, 0.07068885253582723, 0.9913375368376388],
];
const REC2020_TO_XYZ: Matrix = [
  [0.6369580483012914, 0.14461690358620832, 0.1688809751641721],
  [0.2627002120112671, 0.6779980715188708, 0.05930171646986196],
  [0, 0.028072693049087428, 1.060985057710791],
];
const PROPHOTO_TO_XYZ_D50: Matrix = [
  [0.7977666449006423, 0.13518129740053308, 0.0313477341283922],
  [0.2880748288194013, 0.711835234241873, 0.00008993693872564],
  [0, 0, 0.8251046025104602],
];
const D50_TO_D65: Matrix = [
  [0.955473421488075, -0.02309845494876471, 0.06325924320057072],
  [-0.0283697093338637, 1.0099953980813041, 0.021041441191917323],
  [0.012314014864481998, -0.020507649298898964, 1.330365926242124],
];
const XYZ_TO_LMS: Matrix = [
  [0.819022437996703, 0.3619062600528904, -0.1288737815209879],
  [0.0329836539323885, 0.9292868615863434, 0.0361446663506424],
  [0.0481771893596242, 0.2642395317527308, 0.6335478284694309],
];
const LMS_TO_OKLAB: Matrix = [
  [0.210454268309314, 0.7936177747023054, -0.0040720430116193],
  [1.9779985324311684, -2.42859224204858, 0.450593709617411],
  [0.0259040424655478, 0.7827717124575296, -0.8086757549230774],
];
const OKLAB_TO_LMS: Matrix = [
  [1, 0.3963377773761749, 0.2158037573099136],
  [1, -0.1055613458156586, -0.0638541728258133],
  [1, -0.0894841775298119, -1.2914855480194092],
];
const LMS_TO_XYZ: Matrix = [
  [1.2268798758459243, -0.5578149944602171, 0.2813910456659647],
  [-0.0405757452148008, 1.112286803280317, -0.0717110580655164],
  [-0.0763729366746601, -0.4214933324022432, 1.5869240198367816],
];
const D50_WHITE: Vector = [0.3457 / 0.3585, 1, (1 - 0.3457 - 0.3585) / 0.3585];
const LAB_KAPPA = 24389 / 27;
const LAB_EPSILON = 216 / 24389;

function a98ToLinear(value: number): number {
  return signed(value, (magnitude) => magnitude ** (563 / 256));
}

function prophotoToLinear(value: number): number {
  return signed(value, (magnitude) =>
    magnitude <= 16 / 512 ? magnitude / 16 : magnitude ** 1.8,
  );
}

function rec2020ToLinear(value: number): number {
  const alpha = 1.09929682680944;
  const beta = 0.018053968510807;
  return signed(value, (magnitude) =>
    magnitude < beta * 4.5
      ? magnitude / 4.5
      : ((magnitude + alpha - 1) / alpha) ** (1 / 0.45),
  );
}

function labToXyzD65([lightness, a, b]: Vector): Vector {
  const f1 = (lightness + 16) / 116;
  const f0 = a / 500 + f1;
  const f2 = f1 - b / 200;
  const x = f0 ** 3 > LAB_EPSILON ? f0 ** 3 : (116 * f0 - 16) / LAB_KAPPA;
  const y =
    lightness > LAB_KAPPA * LAB_EPSILON ? f1 ** 3 : lightness / LAB_KAPPA;
  const z = f2 ** 3 > LAB_EPSILON ? f2 ** 3 : (116 * f2 - 16) / LAB_KAPPA;
  return multiply(D50_TO_D65, [
    x * D50_WHITE[0],
    y * D50_WHITE[1],
    z * D50_WHITE[2],
  ]);
}

export function polar([lightness, chroma, hue]: Vector): Vector {
  const radians = (hue * Math.PI) / 180;
  return [lightness, chroma * Math.cos(radians), chroma * Math.sin(radians)];
}

function oklabToXyz(lab: Vector): Vector {
  const [l, m, s] = multiply(OKLAB_TO_LMS, lab);
  return multiply(LMS_TO_XYZ, [l ** 3, m ** 3, s ** 3]);
}

export function hslToSrgb([hue, saturation, lightness]: Vector): Vector {
  const s = saturation / 100;
  const l = lightness / 100;
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return l - s * Math.min(l, 1 - l) * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [channel(0), channel(8), channel(4)];
}

export function hwbToSrgb([hue, whiteness, blackness]: Vector): Vector {
  const w = whiteness / 100;
  const b = blackness / 100;
  if (w + b >= 1) return [w / (w + b), w / (w + b), w / (w + b)];
  const [r, g, blue] = hslToSrgb([hue, 100, 50]);
  const scale = 1 - w - b;
  return [r * scale + w, g * scale + w, blue * scale + w];
}

export function each(
  vector: Vector,
  transfer: (value: number) => number,
): Vector {
  return [transfer(vector[0]), transfer(vector[1]), transfer(vector[2])];
}

export const TO_XYZ: Readonly<
  Record<ColorSpace, (components: Vector) => Vector>
> = {
  srgb: (rgb) => multiply(SRGB_TO_XYZ, each(rgb, srgbToLinear)),
  "srgb-linear": (rgb) => multiply(SRGB_TO_XYZ, rgb),
  hsl: (hsl) => multiply(SRGB_TO_XYZ, each(hslToSrgb(hsl), srgbToLinear)),
  hwb: (hwb) => multiply(SRGB_TO_XYZ, each(hwbToSrgb(hwb), srgbToLinear)),
  lab: labToXyzD65,
  lch: (lch) => labToXyzD65(polar(lch)),
  oklab: oklabToXyz,
  oklch: (oklch) => oklabToXyz(polar(oklch)),
  "display-p3": (rgb) => multiply(P3_TO_XYZ, each(rgb, srgbToLinear)),
  "a98-rgb": (rgb) => multiply(A98_TO_XYZ, each(rgb, a98ToLinear)),
  "prophoto-rgb": (rgb) =>
    multiply(
      D50_TO_D65,
      multiply(PROPHOTO_TO_XYZ_D50, each(rgb, prophotoToLinear)),
    ),
  rec2020: (rgb) => multiply(REC2020_TO_XYZ, each(rgb, rec2020ToLinear)),
  "xyz-d65": (xyz) => xyz,
  "xyz-d50": (xyz) => multiply(D50_TO_D65, xyz),
};

export function numeric(component: ColorComponent): number {
  return component === "none" ? 0 : component;
}

const ACHROMATIC = 1e-6;

function xyzToOklab(xyz: Vector): Vector {
  const [l, m, s] = multiply(XYZ_TO_LMS, xyz);
  return multiply(LMS_TO_OKLAB, [Math.cbrt(l), Math.cbrt(m), Math.cbrt(s)]);
}

export function xyzToLinearSrgb(xyz: Vector): Vector {
  return multiply(XYZ_TO_SRGB, xyz);
}

export function linearSrgbToOklab(linear: Vector): Vector {
  return xyzToOklab(multiply(SRGB_TO_XYZ, linear));
}

export function oklabToLinearSrgb(lab: Vector): Vector {
  return multiply(XYZ_TO_SRGB, oklabToXyz(lab));
}

export function toOklch({ colorSpace, components }: ColorValue): Oklch {
  const [first, second, third] = components.map(numeric);
  if (colorSpace === "oklch") return { l: first, c: second, h: third };
  const [lightness, a, b] = xyzToOklab(
    TO_XYZ[colorSpace]([first, second, third]),
  );
  const chroma = Math.hypot(a, b);
  const hue =
    chroma < ACHROMATIC ? 0 : ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
  return { l: lightness, c: chroma, h: hue };
}

function linearSrgb({ l, c, h }: Oklch): Vector {
  return oklabToLinearSrgb(polar([l, c, h]));
}

const GAMUT_TOLERANCE = 1e-6;

function inSrgbGamut(color: Oklch): boolean {
  return linearSrgb(color).every(
    (channel) => channel >= -GAMUT_TOLERANCE && channel <= 1 + GAMUT_TOLERANCE,
  );
}

export function fitSrgb(color: Oklch): Oklch {
  if (inSrgbGamut(color)) return color;
  let low = 0;
  let high = color.c;
  for (let step = 0; step < 24; step++) {
    const middle = (low + high) / 2;
    if (inSrgbGamut({ ...color, c: middle })) low = middle;
    else high = middle;
  }
  return { ...color, c: low };
}
