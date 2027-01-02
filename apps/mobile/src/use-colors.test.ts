import { afterEach, beforeEach, expect, it, vi } from "vitest";

type Scheme = "light" | "dark";

// React Native's own module, as far as it matters here: it keeps the last
// scheme it was told of and does not ask the system again.
const phone = vi.hoisted(() => ({
  system: "light" as Scheme,
  kept: "light" as Scheme,
  told: [] as Scheme[],
  listeners: {} as Record<string, ((value?: string) => void) | undefined>,
}));

vi.mock("react-native", () => ({
  Appearance: { getColorScheme: () => phone.kept },
  AppState: {
    addEventListener: (type: string, listener: (value?: string) => void) => {
      phone.listeners[type] = listener;
    },
  },
  DeviceEventEmitter: {
    emit: (name: string, { colorScheme }: { colorScheme: Scheme }) => {
      if (name !== "appearanceChanged") return;
      phone.kept = colorScheme;
      phone.told.push(colorScheme);
    },
  },
  TurboModuleRegistry: {
    get: (name: string) =>
      name === "Appearance" ? { getColorScheme: () => phone.system } : null,
  },
}));

async function startOn(os: "android" | "ios") {
  vi.stubEnv("EXPO_OS", os);
  await import("./use-colors.ts");
}

beforeEach(() => {
  vi.resetModules();
  Object.assign(phone, {
    system: "light",
    kept: "light",
    told: [],
    listeners: {},
  });
});

afterEach(() => vi.unstubAllEnvs());

it.each([
  ["comes back to the front", "change", "active"],
  ["gets the focus back from the quick settings", "focus", undefined],
])("hears of a missed change when the app %s", async (_, type, value) => {
  await startOn("android");
  phone.system = "dark";
  phone.listeners[type]?.(value);
  expect(phone.told).toEqual(["dark"]);

  phone.listeners[type]?.(value);
  expect(phone.told).toEqual(["dark"]);
});

it("does not ask when the app leaves the front", async () => {
  await startOn("android");
  phone.system = "dark";
  phone.listeners.change?.("background");
  expect(phone.told).toEqual([]);
});

it("leaves iOS alone, which reports every change itself", async () => {
  await startOn("ios");
  expect(phone.listeners).toEqual({});
});
