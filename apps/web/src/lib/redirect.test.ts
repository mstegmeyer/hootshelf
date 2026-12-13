import { expect, it } from "vitest";
import { loginRedirectSearch, sanitizeRedirect } from "./redirect";

it("accepts safe same-origin relative paths with search and hash", () => {
  expect(sanitizeRedirect("/loans")).toBe("/loans");
  expect(sanitizeRedirect("/books/123")).toBe("/books/123");
  expect(sanitizeRedirect("/library?q=dune&format=ebook#top")).toBe(
    "/library?q=dune&format=ebook#top",
  );
});

it("rejects external, protocol-relative, backslash, and control-char URLs", () => {
  expect(sanitizeRedirect("https://evil.example/phish")).toBeUndefined();
  expect(sanitizeRedirect("http://evil.example/")).toBeUndefined();
  expect(sanitizeRedirect("//evil.example/phish")).toBeUndefined();
  expect(sanitizeRedirect("/\\evil.example")).toBeUndefined();
  expect(sanitizeRedirect("javascript:alert(1)")).toBeUndefined();
  expect(
    sanitizeRedirect("/loans\r\nLocation: https://evil.example"),
  ).toBeUndefined();
  expect(sanitizeRedirect("")).toBeUndefined();
  expect(sanitizeRedirect(null)).toBeUndefined();
  expect(sanitizeRedirect(42)).toBeUndefined();
});

it("rejects auth routes as redirect targets", () => {
  expect(sanitizeRedirect("/login")).toBeUndefined();
  expect(sanitizeRedirect("/login?redirect=/loans")).toBeUndefined();
  expect(sanitizeRedirect("/setup")).toBeUndefined();
});

it("omits redirect when already heading to the default library route", () => {
  expect(loginRedirectSearch("/")).toEqual({});
  expect(loginRedirectSearch("/library")).toEqual({});
  expect(loginRedirectSearch("/login")).toEqual({});
  expect(loginRedirectSearch("/library?q=dune")).toEqual({
    redirect: "/library?q=dune",
  });
  expect(loginRedirectSearch("/books/abc")).toEqual({
    redirect: "/books/abc",
  });
});
