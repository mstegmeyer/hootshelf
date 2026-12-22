import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { announce } from "./announce.tsx";

const spoken = vi.hoisted(() => [] as string[]);

vi.mock("react-native", () => {
  // As VoiceOver does: a message that is not queued cuts off the one before it.
  const speak = (message: string, options?: { queue: boolean }) => {
    if (!options?.queue) spoken.length = 0;
    spoken.push(message);
  };
  return {
    AccessibilityInfo: {
      announceForAccessibility: speak,
      announceForAccessibilityWithOptions: speak,
    },
  };
});

beforeEach(() => {
  spoken.length = 0;
});

afterEach(() => vi.unstubAllEnvs());

test.each(["ios", "android"])(
  "two messages that appear together are both spoken on %s",
  (os) => {
    vi.stubEnv("EXPO_OS", os);
    const messages = ["The server cannot be reached.", "The book is unknown."];
    for (const message of messages) announce(message);
    expect(spoken).toEqual(messages);
  },
);
