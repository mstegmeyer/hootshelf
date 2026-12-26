import { describe, expect, it } from "vitest";
import {
  fadeVolume,
  placeOf,
  playerActionOnSession,
  sleepLeft,
  timeOfPlace,
} from "./player-rules.ts";
import { createSessionStore } from "./session-store.ts";

describe("placeOf", () => {
  it("keeps the time as text and the share of the book", () => {
    expect(placeOf(2500, 5000)).toEqual({ locator: "2500", fraction: 0.5 });
  });
  it("names the place in whole milliseconds, which it can read back", () => {
    const place = placeOf(2500.7, 5000);
    expect(place.locator).toBe("2501");
    expect(timeOfPlace(place)).toBe(2501);
  });
  it("never goes above 1 or below 0, and survives an empty book", () => {
    expect(placeOf(9000, 5000).fraction).toBe(1);
    expect(placeOf(-5, 5000).fraction).toBe(0);
    expect(placeOf(10, 0).fraction).toBe(0);
  });
});

describe("timeOfPlace", () => {
  it("reads a whole number of milliseconds", () => {
    expect(timeOfPlace({ locator: "2500" })).toBe(2500);
    expect(timeOfPlace({ locator: "0" })).toBe(0);
  });
  it("reads anything else, and no position, as null", () => {
    expect(timeOfPlace(null)).toBeNull();
    expect(timeOfPlace({ locator: "" })).toBeNull();
    expect(timeOfPlace({ locator: "12.5" })).toBeNull();
    expect(timeOfPlace({ locator: "-3" })).toBeNull();
    expect(
      timeOfPlace({ locator: "epubcfi(/6/4[chap01ref]!/4/2/1:0)" }),
    ).toBeNull();
    expect(
      timeOfPlace({ locator: '{"href":"c1.xhtml","progression":0.4}' }),
    ).toBeNull();
  });
});

describe("playerActionOnSession", () => {
  it("pauses a playing audiobook when the token is cleared", () => {
    expect(playerActionOnSession({ token: null }, { playing: true })).toBe(
      "pause",
    );
  });

  it("does nothing when already paused or closed", () => {
    expect(playerActionOnSession({ token: null }, { playing: false })).toBe(
      "none",
    );
    expect(playerActionOnSession({ token: null }, null)).toBe("none");
  });

  it("does nothing while signed in", () => {
    expect(playerActionOnSession({ token: "tok" }, { playing: true })).toBe(
      "none",
    );
    expect(playerActionOnSession({ token: "tok" }, { playing: false })).toBe(
      "none",
    );
    expect(playerActionOnSession({ token: "tok" }, null)).toBe("none");
  });

  it("pauses on session expiry and keeps the player until a reset", () => {
    const anna = { id: "anna" };
    const ben = { id: "ben" };
    const server = "https://books.example";
    const store = createSessionStore({
      read: () => JSON.stringify({ server, token: "tok-1", user: anna }),
      save: () => {},
      emptyCopy: () => {},
    });

    const events: string[] = [];
    let player: { playing: boolean } | null = { playing: true };

    store.onReset(() => {
      events.push("reset");
      player = null;
    });
    store.subscribe(() => {
      if (playerActionOnSession(store.get(), player) === "pause") {
        events.push("pause");
        player = { playing: false };
      }
    });

    // Changing server address keeps playback going.
    store.changeServer("https://books-new.example");
    expect(events).toEqual([]);
    expect(player).toEqual({ playing: true });

    // Session expiry pauses without resetting.
    store.expired();
    expect(events).toEqual(["pause"]);
    expect(player).toEqual({ playing: false });

    // Same person signing in again keeps the paused player.
    store.signedIn("https://books-new.example", "tok-2", anna);
    expect(events).toEqual(["pause"]);
    expect(player).toEqual({ playing: false });

    // Signing in as someone else resets the player without a duplicate pause.
    store.expired();
    store.signedIn("https://books-new.example", "tok-3", ben);
    expect(events).toEqual(["pause", "reset"]);
    expect(player).toBeNull();
  });
});

describe("sleepLeft", () => {
  it("counts minutes by the clock, whatever the speed", () => {
    const timer = { kind: "time", until: 60_000 } as const;
    expect(sleepLeft(timer, 45_000, 0, 1)).toBe(15_000);
    expect(sleepLeft(timer, 45_000, 0, 2)).toBe(15_000);
  });
  it("counts the rest of a chapter as it is heard", () => {
    const timer = { kind: "chapter", end: 60_000 } as const;
    expect(sleepLeft(timer, 0, 40_000, 1)).toBe(20_000);
    expect(sleepLeft(timer, 0, 40_000, 2)).toBe(10_000);
    expect(sleepLeft(timer, 0, 40_000, 0.5)).toBe(40_000);
  });
  it("never ends without a timer", () => {
    expect(sleepLeft(null, 0, 0, 1)).toBe(Number.POSITIVE_INFINITY);
  });
});

describe("fadeVolume", () => {
  it("is full before the fading and nothing at its end", () => {
    expect(fadeVolume(Number.POSITIVE_INFINITY, 10_000)).toBe(1);
    expect(fadeVolume(10_000, 10_000)).toBe(1);
    expect(fadeVolume(0, 10_000)).toBe(0);
    expect(fadeVolume(-300, 10_000)).toBe(0);
  });
  it("falls all the way", () => {
    expect(fadeVolume(5000, 10_000)).toBe(0.25);
    expect(fadeVolume(2000, 4000)).toBe(0.25);
  });
});
