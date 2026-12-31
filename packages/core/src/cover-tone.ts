type Rgb = [red: number, green: number, blue: number];

/** A colour in OKLab, where the length of `a` and `b` is how strong it is. */
type Lab = { lightness: number; a: number; b: number };

const white = "#ffffff";
const darkInk = "#14201b";

/**
 * How many degrees of the colour circle count as one hue. Neighbouring hues
 * overlap by half: a colour on the edge of one lies in the middle of the next,
 * or its shades would compete as two smaller halves.
 */
const hueWidth = 24;
const hueStep = hueWidth / 2;

/** How much of a cover one hue has to fill, so that stray pixels do not count. */
const leastShare = 0.012;

const linear = (channel: number) => {
  const share = channel / 255;
  return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
};

const unlinear = (light: number) => {
  const share =
    light <= 0.0031308 ? 12.92 * light : 1.055 * light ** (1 / 2.4) - 0.055;
  return Math.round(255 * Math.min(1, Math.max(0, share)));
};

function channelsOf(hex: string): Rgb {
  const value = Number.parseInt(hex.slice(1), 16);
  return [value >> 16, (value >> 8) & 255, value & 255];
}

function toLab(channels: Rgb): Lab {
  const [red, green, blue] = channels.map(linear) as Rgb;
  const l = Math.cbrt(
    0.4122214708 * red + 0.5363325363 * green + 0.0514459929 * blue,
  );
  const m = Math.cbrt(
    0.2119034982 * red + 0.6806995451 * green + 0.1073969566 * blue,
  );
  const s = Math.cbrt(
    0.0883024619 * red + 0.2817188376 * green + 0.6299787005 * blue,
  );
  return {
    lightness: 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    a: 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    b: 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  };
}

function toLinearRgb({ lightness, a, b }: Lab): Rgb {
  const l = (lightness + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m = (lightness - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s = (lightness - 0.0894841775 * a - 1.291485548 * b) ** 3;
  return [
    4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s,
    -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s,
    -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s,
  ];
}

/** Whether a screen can show it, give or take the rounding. */
const isShowable = (light: number) => light >= -0.0005 && light <= 1.0005;

/** The colour as `#rrggbb`, duller where a screen cannot show it as strong. */
function toHex(colour: Lab): string {
  let shown = colour;
  let rgb = toLinearRgb(shown);
  while (!rgb.every(isShowable)) {
    shown = { ...shown, a: shown.a * 0.98, b: shown.b * 0.98 };
    rgb = toLinearRgb(shown);
  }
  const digits = rgb.map((light) =>
    unlinear(light).toString(16).padStart(2, "0"),
  );
  return `#${digits.join("")}`;
}

function luminance(hex: string): number {
  const [red, green, blue] = channelsOf(hex).map(linear) as Rgb;
  return 0.2126 * red + 0.7152 * green + 0.0722 * blue;
}

/** The contrast of two `#rrggbb` colours after WCAG, from 1 to 21. */
export function contrast(one: string, other: string): number {
  const [first, second] = [luminance(one), luminance(other)];
  return (Math.max(first, second) + 0.05) / (Math.min(first, second) + 0.05);
}

/** How much a pixel counts for a cover's tone: nothing if it has no colour. */
function weightOf({ lightness, a, b }: Lab): number {
  const strength = Math.hypot(a, b);
  if (strength < 0.035 || lightness < 0.16 || lightness > 0.96) return 0;
  const isShadow = lightness < 0.3;
  const isPaper = lightness > 0.78 && strength < 0.1;
  return strength ** 0.9 * (isShadow ? 0.6 : 1) * (isPaper ? 0.3 : 1);
}

function hueOf({ a, b }: Lab): number {
  return ((Math.atan2(b, a) * 180) / Math.PI + 360) % 360;
}

type Weighed = { colour: Lab; weight: number };

const totalWeight = (pixels: Weighed[]) =>
  pixels.reduce((sum, { weight }) => sum + weight, 0);

function average(pixels: Weighed[]): Lab {
  const total = totalWeight(pixels);
  const mean = (part: keyof Lab) =>
    pixels.reduce((sum, { colour, weight }) => sum + colour[part] * weight, 0) /
    total;
  return { lightness: mean("lightness"), a: mean("a"), b: mean("b") };
}

/**
 * The colour a cover is remembered by, as `#rrggbb`, from the RGB triples of a
 * small picture of it. Null for a cover in black, white and grey.
 */
export function coverTone(pixels: Uint8Array): string | null {
  const steps: Weighed[][] = Array.from({ length: 360 / hueStep }, () => []);
  for (let at = 0; at < pixels.length; at += 3) {
    const [red = 0, green = 0, blue = 0] = pixels.subarray(at, at + 3);
    const colour = toLab([red, green, blue]);
    const weight = weightOf(colour);
    if (weight > 0) {
      steps[Math.floor(hueOf(colour) / hueStep)]?.push({ colour, weight });
    }
  }

  const [main] = steps
    .map((step, at) => step.concat(steps[(at + 1) % steps.length] ?? []))
    .filter((hue) => hue.length > (pixels.length / 3) * leastShare)
    .sort((one, other) => totalWeight(other) - totalWeight(one));
  if (!main) return null;

  main.sort((one, other) => other.weight - one.weight);
  return toHex(average(main.slice(0, Math.ceil(main.length * 0.6))));
}

/**
 * The colours made from a cover's tone: `spine` for the back of the book with
 * the `ink` to write on it, `deep` under white text and `tint` under dark text.
 */
export function coverTones(tone: string) {
  const { lightness, a, b } = toLab(channelsOf(tone));
  const strength = Math.hypot(a, b);
  const shade = (light: number, share = 1) =>
    toHex({ lightness: light, a: a * share, b: b * share });

  let spineLightness = Math.min(0.84, Math.max(0.36, lightness));
  let spine = shade(spineLightness);
  const isDark = contrast(white, spine) > contrast(darkInk, spine);
  const ink = isDark ? white : darkInk;
  while (contrast(ink, spine) < 4.6) {
    spineLightness += isDark ? -0.005 : 0.005;
    spine = shade(spineLightness);
  }

  // Text has a contrast of more than 11 on these two lightnesses in every hue.
  const deep = shade(0.33, Math.min(1, 0.1 / strength));
  const tint = shade(0.945, Math.min(0.45, 0.035 / strength));
  return { spine, deep, tint, ink };
}

/**
 * The tone in a cover's address, as `#rrggbb`. The address may come from
 * another server, so nothing but six hex digits is taken from it.
 */
export function toneOf(coverAddress: string | null): string | null {
  const digits = coverAddress?.match(
    /^[^?#]*\?(?:[^#]*&)?c=([0-9a-f]{6})(?:[&#]|$)/i,
  )?.[1];
  return digits ? `#${digits.toLowerCase()}` : null;
}
