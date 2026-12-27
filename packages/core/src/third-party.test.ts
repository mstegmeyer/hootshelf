import { expect, it } from "vitest";
import { softwareOf, withoutLineBreaks } from "./third-party.ts";

it("lists software by name, each with its licence", () => {
  const mit = { license: "MIT", text: "Permission is hereby granted" };
  const terms = { license: "ML Kit Terms of Service", closed: true };
  const at = (name: string) => ({ name, url: `https://example.com/${name}` });

  expect(
    softwareOf([
      { ...mit, packages: [at("react"), at("Hono")] },
      { ...terms, packages: [at("mlkit")] },
    ]),
  ).toEqual([
    { ...at("Hono"), ...mit },
    { ...at("mlkit"), ...terms },
    { ...at("react"), ...mit },
  ]);
});

it("joins the lines of a paragraph and leaves the rest of a licence alone", () => {
  expect(
    withoutLineBreaks(`Copyright (c) 2015-2020 Some Person and all the contributors to it
Copyright (c) 2021 Another Person

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE. This is subject to the following two conditions:
(a) The first condition, which is long enough to be followed by another line,
    indented like this one.
(b) The second.`),
  ).toBe(`Copyright (c) 2015-2020 Some Person and all the contributors to it
Copyright (c) 2021 Another Person

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated documentation files (the "Software"), to deal in the Software without restriction. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT HOLDERS BE LIABLE. This is subject to the following two conditions:
(a) The first condition, which is long enough to be followed by another line, indented like this one.
(b) The second.`);
});
