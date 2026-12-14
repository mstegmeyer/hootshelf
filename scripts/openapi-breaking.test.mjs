import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import { checkOpenApiBreaking } from "./check-openapi-breaking.mjs";

const REPO_ROOT = resolve(import.meta.dirname, "..");

function baseSpec() {
  return {
    openapi: "3.1.0",
    info: { title: "Test API", version: "1.0" },
    components: {
      schemas: {
        Book: {
          type: "object",
          required: ["id", "title", "status"],
          properties: {
            id: { type: "string" },
            title: { type: "string" },
            pages: { type: "integer", nullable: true },
            rating: { type: "number" },
            status: { type: "string", enum: ["want", "reading", "read"] },
          },
        },
        Error: {
          type: "object",
          required: ["error"],
          properties: {
            error: {
              type: "object",
              required: ["code", "message"],
              properties: {
                code: {
                  type: "string",
                  enum: ["bad_request", "not_found"],
                },
                message: { type: "string" },
              },
            },
          },
        },
      },
    },
    paths: {
      "/api/v1/books": {
        get: {
          parameters: [
            {
              name: "limit",
              in: "query",
              required: false,
              schema: { type: "integer", minimum: 1, maximum: 100 },
            },
            {
              name: "sort",
              in: "query",
              required: false,
              schema: { type: "string", enum: ["added", "title"] },
            },
          ],
          responses: {
            200: {
              description: "Books",
              content: {
                "application/json": {
                  schema: {
                    type: "object",
                    required: ["items"],
                    properties: {
                      items: {
                        type: "array",
                        items: { $ref: "#/components/schemas/Book" },
                      },
                    },
                  },
                },
              },
            },
            400: {
              description: "Bad request",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
        post: {
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  required: ["title"],
                  properties: {
                    title: { type: "string", minLength: 1, maxLength: 200 },
                    subtitle: { type: "string", nullable: true },
                    format: {
                      type: "string",
                      enum: ["paperback", "hardcover"],
                    },
                    weight: { type: "number" },
                    pages: { type: "integer" },
                  },
                },
              },
            },
          },
          responses: {
            201: {
              description: "Created",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Book" },
                },
              },
            },
            409: {
              description: "Conflict",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Error" },
                },
              },
            },
          },
        },
      },
      "/api/v1/books/{id}": {
        get: {
          parameters: [
            {
              name: "id",
              in: "path",
              required: true,
              schema: { type: "string" },
            },
          ],
          responses: {
            200: {
              description: "Book",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Book" },
                },
              },
            },
          },
        },
      },
    },
  };
}

function clone(doc) {
  return structuredClone(doc);
}

describe("checkOpenApiBreaking", () => {
  it("passes on the committed server OpenAPI snapshot against itself", () => {
    const snapshot = JSON.parse(
      readFileSync(resolve(REPO_ROOT, "apps/server/openapi.json"), "utf8"),
    );
    const result = checkOpenApiBreaking(snapshot, snapshot);
    assert.equal(result.ok, true, result.breaking.join("\n"));
  });

  describe("breaking changes", () => {
    it("fails when a path is removed", () => {
      const base = baseSpec();
      const head = clone(base);
      delete head.paths["/api/v1/books/{id}"];
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(result.breaking[0], /Removed path \/api\/v1\/books\/\{id\}/);
    });

    it("fails when an HTTP method is removed", () => {
      const base = baseSpec();
      const head = clone(base);
      delete head.paths["/api/v1/books"].post;
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(
        result.breaking[0],
        /Removed operation POST \/api\/v1\/books/,
      );
    });

    it("fails when a query parameter is removed", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/books"].get.parameters.pop();
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(result.breaking[0], /removed query parameter "sort"/);
    });

    it("fails when an optional parameter becomes required", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/books"].get.parameters[0].required = true;
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(
        result.breaking[0],
        /query parameter "limit" became required/,
      );
    });

    it("fails when a newly required parameter is added", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/books"].get.parameters.push({
        name: "today",
        in: "query",
        required: true,
        schema: { type: "string" },
      });
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(
        result.breaking[0],
        /added required query parameter "today"/,
      );
    });

    it("fails when a parameter enum is narrowed", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/books"].get.parameters[1].schema.enum = ["added"];
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(result.breaking[0], /removed request enum value "title"/);
    });

    it("fails when a required request field is added", () => {
      const base = baseSpec();
      const head = clone(base);
      const schema =
        head.paths["/api/v1/books"].post.requestBody.content["application/json"]
          .schema;
      schema.properties.author = { type: "string" };
      schema.required.push("author");
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(
        result.breaking[0],
        /added required request property "author"/,
      );
    });

    it("fails when an optional request field becomes required", () => {
      const base = baseSpec();
      const head = clone(base);
      const schema =
        head.paths["/api/v1/books"].post.requestBody.content["application/json"]
          .schema;
      schema.required.push("subtitle");
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(
        result.breaking[0],
        /request property "subtitle" became required/,
      );
    });

    it("fails when a request field type or constraint is narrowed", () => {
      const base = baseSpec();
      const head = clone(base);
      const schema =
        head.paths["/api/v1/books"].post.requestBody.content["application/json"]
          .schema;
      schema.properties.weight.type = "integer";
      schema.properties.title.maxLength = 100;
      schema.properties.subtitle.nullable = false;
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.ok(result.breaking.some((m) => /request type changed/.test(m)));
      assert.ok(result.breaking.some((m) => /decreased maxLength/.test(m)));
      assert.ok(result.breaking.some((m) => /no longer nullable/.test(m)));
    });

    it("fails when a 2xx response status or media type is removed", () => {
      const base = baseSpec();
      const head = clone(base);
      delete head.paths["/api/v1/books"].post.responses[201];
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.match(result.breaking[0], /removed 201 response/);
    });

    it("fails when a response field is removed", () => {
      const base = baseSpec();
      const head = clone(base);
      delete head.components.schemas.Book.properties.title;
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.ok(
        result.breaking.some((m) =>
          /removed response property "title"/.test(m),
        ),
      );
    });

    it("fails when a required response field becomes optional", () => {
      const base = baseSpec();
      const head = clone(base);
      head.components.schemas.Book.required = ["id", "status"];
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.ok(
        result.breaking.some((m) =>
          /response property "title" became optional/.test(m),
        ),
      );
    });

    it("fails when a non-nullable response field becomes nullable", () => {
      const base = baseSpec();
      const head = clone(base);
      head.components.schemas.Book.properties.title = {
        type: ["string", "null"],
      };
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.ok(
        result.breaking.some((m) => /response schema became nullable/.test(m)),
      );
    });

    it("fails when a response field type changes incompatibly", () => {
      const base = baseSpec();
      const head = clone(base);
      head.components.schemas.Book.properties.pages.type = "string";
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, false);
      assert.ok(
        result.breaking.some((m) =>
          /response type changed from integer to string/.test(m),
        ),
      );
    });
  });

  describe("non-breaking (allowed) changes", () => {
    it("allows adding a new route and HTTP method", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/genres"] = {
        get: { responses: { 200: { description: "Genres" } } },
      };
      head.paths["/api/v1/books/{id}"].delete = {
        responses: { 204: { description: "Deleted" } },
      };
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });

    it("allows adding an optional query parameter and optional request field", () => {
      const base = baseSpec();
      const head = clone(base);
      head.paths["/api/v1/books"].get.parameters.push({
        name: "search",
        in: "query",
        required: false,
        schema: { type: "string" },
      });
      head.paths["/api/v1/books"].post.requestBody.content[
        "application/json"
      ].schema.properties.notes = { type: "string" };
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });

    it("allows widening request enums, types, nullability, and constraints", () => {
      const base = baseSpec();
      const head = clone(base);
      const req =
        head.paths["/api/v1/books"].post.requestBody.content["application/json"]
          .schema;
      req.properties.format.enum.push("audiobook");
      req.properties.pages.type = "number";
      req.properties.title.nullable = true;
      req.properties.title.maxLength = 500;
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });

    it("allows adding new response fields and narrowing response nullability/types", () => {
      const base = baseSpec();
      const head = clone(base);
      head.components.schemas.Book.properties.coverUrl = {
        type: "string",
        nullable: true,
      };
      head.components.schemas.Book.required.push("coverUrl");
      head.components.schemas.Book.properties.pages.nullable = false;
      head.components.schemas.Book.properties.rating.type = "integer";
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });

    it("allows adding new error codes to ErrorCode enum and new error responses", () => {
      const base = baseSpec();
      const head = clone(base);
      head.components.schemas.Error.properties.error.properties.code.enum.push(
        "new_domain_rule",
      );
      head.paths["/api/v1/books"].post.responses[429] = {
        description: "Too many requests",
        content: {
          "application/json": {
            schema: { $ref: "#/components/schemas/Error" },
          },
        },
      };
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });

    it("handles recursive $ref schemas without looping", () => {
      const base = baseSpec();
      base.components.schemas.Node = {
        type: "object",
        required: ["id"],
        properties: {
          id: { type: "string" },
          parent: { $ref: "#/components/schemas/Node", nullable: true },
        },
      };
      base.paths["/api/v1/tree"] = {
        get: {
          responses: {
            200: {
              description: "Tree",
              content: {
                "application/json": {
                  schema: { $ref: "#/components/schemas/Node" },
                },
              },
            },
          },
        },
      };
      const head = clone(base);
      head.components.schemas.Node.properties.label = { type: "string" };
      const result = checkOpenApiBreaking(base, head);
      assert.equal(result.ok, true, result.breaking.join("\n"));
    });
  });
});
