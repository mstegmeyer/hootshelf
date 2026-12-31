import type { ActionPhase } from "@hootshelf/core";
import { resources } from "@hootshelf/locales/web";
import { createInstance } from "i18next";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { I18nextProvider, initReactI18next } from "react-i18next";
import { describe, expect, it } from "vitest";
import { ActionButton, ActionReason } from "./action-button";

const render = (
  phase: ActionPhase,
  about?: string,
  lng = "en",
  errorMessage?: (error: Error) => string,
) => {
  const i18n = createInstance();
  i18n.use(initReactI18next).init({
    resources,
    lng,
    defaultNS: "common",
    interpolation: { escapeValue: false },
  });
  const action = {
    phase,
    error: phase === "failed" ? new Error("offline") : null,
    press: () => {},
    leave: () => {},
    undoMs: 6000,
    errorMessage,
  };
  const words = { idle: "Mark returned", done: "Returned" };
  const markup = renderToStaticMarkup(
    createElement(
      I18nextProvider,
      { i18n },
      createElement(ActionButton, { action, words, about }),
      createElement(ActionReason, { action }),
    ),
  );
  const textOf = (role: string) =>
    markup.match(new RegExp(`role="${role}"[^>]*>([^<]*)<`))?.[1];
  return {
    name: markup.match(/<button[^>]* aria-label="([^"]*)"/)?.[1],
    status: textOf("status"),
    alert: textOf("alert"),
  };
};

describe("an ActionButton", () => {
  it.each<[ActionPhase, string]>([
    ["idle", "Mark returned"],
    ["pressed", "Mark returned"],
    ["working", "Mark returned"],
    ["done", "Returned"],
    ["undo", "Undo"],
    ["undone", "Undone"],
    ["failed", "Try again"],
  ])("says in %s what it is about", (phase, word) => {
    expect(render(phase, "Der Schwarm").name).toBe(`${word}: Der Schwarm`);
    expect(render(phase).name).toBeUndefined();
  });

  it("puts the word and the thing together as the language does", () => {
    expect(render("undo", "Der Schwarm", "fr").name).toBe(
      "Annuler\u00a0: Der Schwarm",
    );
  });

  it("tells what went well in its status, and only then", () => {
    expect(render("done", "Der Schwarm").status).toBe("Returned: Der Schwarm");
    expect(render("undone", "Der Schwarm").status).toBe("Undone: Der Schwarm");
    expect(render("done").status).toBe("Returned");
    for (const phase of ["idle", "pressed", "working", "undo"] as const)
      expect(render(phase, "Der Schwarm").status).toBe("");
  });

  it("leaves a failure to its reason, so that it is said once", () => {
    expect(render("failed", "Der Schwarm")).toMatchObject({
      status: "",
      alert: "The server cannot be reached.",
    });
  });

  it("gives the reason in the action's own words", () => {
    const own = ({ message }: Error) => `Own words for ${message}`;
    expect(render("failed", "Der Schwarm", "en", own).alert).toBe(
      "Own words for offline",
    );
  });
});
