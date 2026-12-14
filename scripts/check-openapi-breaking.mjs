import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";

const HTTP_METHODS = [
  "get",
  "put",
  "post",
  "delete",
  "options",
  "head",
  "patch",
  "trace",
];

function isObject(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

/** Resolves a local JSON Pointer (`#/...`) within `doc`. */
function resolvePointer(doc, ref) {
  if (typeof ref !== "string" || !ref.startsWith("#/")) return undefined;
  const parts = ref
    .slice(2)
    .split("/")
    .map((part) => part.replace(/~1/g, "/").replace(/~0/g, "~"));
  let current = doc;
  for (const part of parts) {
    if (!isObject(current) && !Array.isArray(current)) return undefined;
    current = current[part];
  }
  return current;
}

/** Resolves `$ref` chains, returning `{ value, ref }` while avoiding cycles. */
function deref(doc, node) {
  let current = node;
  let lastRef = null;
  const seen = new Set();
  while (isObject(current) && typeof current.$ref === "string") {
    if (seen.has(current.$ref)) break;
    seen.add(current.$ref);
    lastRef = current.$ref;
    const target = resolvePointer(doc, current.$ref);
    if (!target) break;
    // Preserve sibling keywords (OpenAPI 3.1 allows siblings alongside $ref).
    const { $ref: _, ...siblings } = current;
    current =
      Object.keys(siblings).length > 0 && isObject(target)
        ? { ...target, ...siblings }
        : target;
  }
  return { value: current, ref: lastRef };
}

function isNullOnlySchema(doc, schema) {
  const { value } = deref(doc, schema);
  if (!isObject(value)) return false;
  if (value.type === "null") return true;
  if (
    Array.isArray(value.type) &&
    value.type.length === 1 &&
    value.type[0] === "null"
  ) {
    return true;
  }
  if (
    Array.isArray(value.enum) &&
    value.enum.length === 1 &&
    value.enum[0] === null
  ) {
    return true;
  }
  return false;
}

/** Merges `allOf` branches into a single schema object. */
function mergeAllOf(doc, schema, seenRefs = new Set()) {
  const { value, ref } = deref(doc, schema);
  if (!isObject(value)) return value;
  if (ref) {
    if (seenRefs.has(ref)) return value;
    seenRefs = new Set(seenRefs);
    seenRefs.add(ref);
  }
  if (!Array.isArray(value.allOf)) return value;

  const { allOf, ...rest } = value;
  const merged = { ...rest };
  const mergedProps = isObject(rest.properties) ? { ...rest.properties } : null;
  const mergedRequired = new Set(
    Array.isArray(rest.required) ? rest.required : [],
  );
  let hasProps = mergedProps !== null;
  let nullable = rest.nullable === true;

  for (const branch of allOf) {
    const resolved = mergeAllOf(doc, branch, seenRefs);
    if (!isObject(resolved)) continue;
    if (resolved.nullable === true) nullable = true;
    if (resolved.type !== undefined && merged.type === undefined) {
      merged.type = resolved.type;
    }
    if (resolved.enum !== undefined && merged.enum === undefined) {
      merged.enum = resolved.enum;
    }
    if (resolved.items !== undefined && merged.items === undefined) {
      merged.items = resolved.items;
    }
    if (
      resolved.additionalProperties !== undefined &&
      merged.additionalProperties === undefined
    ) {
      merged.additionalProperties = resolved.additionalProperties;
    }
    if (isObject(resolved.properties)) {
      hasProps = true;
      if (!merged.properties) merged.properties = mergedProps ?? {};
      Object.assign(merged.properties, resolved.properties);
    }
    if (Array.isArray(resolved.required)) {
      for (const req of resolved.required) mergedRequired.add(req);
    }
    for (const key of [
      "format",
      "pattern",
      "minimum",
      "maximum",
      "exclusiveMinimum",
      "exclusiveMaximum",
      "minLength",
      "maxLength",
      "minItems",
      "maxItems",
      "uniqueItems",
      "anyOf",
      "oneOf",
    ]) {
      if (resolved[key] !== undefined && merged[key] === undefined) {
        merged[key] = resolved[key];
      }
    }
  }

  if (hasProps && !merged.properties) merged.properties = mergedProps;
  if (mergedRequired.size > 0) merged.required = [...mergedRequired];
  if (nullable) merged.nullable = true;
  return merged;
}

/**
 * Normalizes a schema by resolving `$ref` / `allOf`, extracting nullability,
 * and unwrapping single-branch nullable `anyOf`/`oneOf` wrappers.
 */
function normalizeSchema(doc, rawSchema) {
  const { value: derefed, ref } = deref(doc, rawSchema);
  if (!isObject(derefed)) {
    return { schema: {}, ref, nullable: false, union: null };
  }
  const merged = mergeAllOf(doc, derefed);
  let nullable =
    merged.nullable === true ||
    merged.type === "null" ||
    (Array.isArray(merged.type) && merged.type.includes("null")) ||
    (Array.isArray(merged.enum) && merged.enum.includes(null));

  const rawUnion = Array.isArray(merged.anyOf)
    ? merged.anyOf
    : Array.isArray(merged.oneOf)
      ? merged.oneOf
      : null;

  if (rawUnion) {
    const nonNullBranches = [];
    for (const branch of rawUnion) {
      if (isNullOnlySchema(doc, branch)) {
        nullable = true;
      } else {
        nonNullBranches.push(branch);
      }
    }
    if (nonNullBranches.length === 1) {
      const inner = normalizeSchema(doc, nonNullBranches[0]);
      return {
        schema: inner.schema,
        ref: inner.ref ?? ref,
        nullable: nullable || inner.nullable,
        union: inner.union,
      };
    }
    if (nonNullBranches.length > 1) {
      return {
        schema: merged,
        ref,
        nullable,
        union: nonNullBranches,
      };
    }
  }

  return { schema: merged, ref, nullable, union: null };
}

function getTypes(schema) {
  if (typeof schema.type === "string") {
    return schema.type === "null" ? new Set() : new Set([schema.type]);
  }
  if (Array.isArray(schema.type)) {
    return new Set(schema.type.filter((t) => t !== "null"));
  }
  const inferred = new Set();
  if (isObject(schema.properties)) inferred.add("object");
  if (schema.items !== undefined) inferred.add("array");
  return inferred;
}

function getNonNullEnum(schema) {
  if (Array.isArray(schema.enum)) {
    return schema.enum.filter((v) => v !== null);
  }
  if (schema.const !== undefined && schema.const !== null) {
    return [schema.const];
  }
  return null;
}

/** Returns true if a single type `narrow` is assignable to `wide`. */
function isTypeAssignable(narrow, wide) {
  if (narrow === wide) return true;
  if (narrow === "integer" && wide === "number") return true;
  return false;
}

/**
 * Checks whether every type in `narrowSet` is covered by at least one type in `wideSet`.
 * Empty sets are treated as unrestricted (any type).
 */
function typesCompatible(narrowSet, wideSet) {
  if (wideSet.size === 0) return true;
  if (narrowSet.size === 0) return false;
  for (const t of narrowSet) {
    let ok = false;
    for (const w of wideSet) {
      if (isTypeAssignable(t, w)) {
        ok = true;
        break;
      }
    }
    if (!ok) return false;
  }
  return true;
}

function formatTypeSet(types) {
  return types.size === 0 ? "any" : [...types].sort().join("|");
}

function enumValueKey(value) {
  return JSON.stringify(value);
}

/**
 * Compares two schemas in either `"request"` (contravariant: head must accept
 * everything base accepted) or `"response"` (covariant: everything head returns
 * must be valid for base clients) mode.
 */
function compareSchemas(
  baseDoc,
  headDoc,
  baseRaw,
  headRaw,
  direction,
  location,
  breaking,
  visited = new Set(),
) {
  const baseNorm = normalizeSchema(baseDoc, baseRaw);
  const headNorm = normalizeSchema(headDoc, headRaw);

  if (baseNorm.ref && headNorm.ref) {
    const key = `${direction}:${baseNorm.ref}->${headNorm.ref}`;
    if (visited.has(key)) return;
    visited = new Set(visited);
    visited.add(key);
  }

  // Nullability checks
  if (direction === "request") {
    if (baseNorm.nullable && !headNorm.nullable) {
      breaking.push(`${location}: request schema is no longer nullable`);
    }
  } else {
    if (!baseNorm.nullable && headNorm.nullable) {
      breaking.push(`${location}: response schema became nullable`);
    }
  }

  // Union handling (anyOf / oneOf)
  if (baseNorm.union || headNorm.union) {
    const baseBranches = baseNorm.union ?? [baseNorm.schema];
    const headBranches = headNorm.union ?? [headNorm.schema];

    if (direction === "request") {
      // Every base branch must be accepted by at least one head branch.
      for (let i = 0; i < baseBranches.length; i++) {
        const matched = headBranches.some((hb) => {
          const probe = [];
          compareSchemas(
            baseDoc,
            headDoc,
            baseBranches[i],
            hb,
            direction,
            location,
            probe,
            visited,
          );
          return probe.length === 0;
        });
        if (!matched) {
          breaking.push(
            `${location}: request union variant #${i + 1} is no longer accepted`,
          );
        }
      }
    } else {
      // Every head branch must be compatible with at least one base branch.
      for (let i = 0; i < headBranches.length; i++) {
        const matched = baseBranches.some((bb) => {
          const probe = [];
          compareSchemas(
            baseDoc,
            headDoc,
            bb,
            headBranches[i],
            direction,
            location,
            probe,
            visited,
          );
          return probe.length === 0;
        });
        if (!matched) {
          breaking.push(
            `${location}: response union variant #${i + 1} is incompatible with previous schema`,
          );
        }
      }
    }
    return;
  }

  const base = baseNorm.schema;
  const head = headNorm.schema;

  // Type compatibility
  const baseTypes = getTypes(base);
  const headTypes = getTypes(head);
  if (direction === "request") {
    if (!typesCompatible(baseTypes, headTypes)) {
      breaking.push(
        `${location}: request type changed from ${formatTypeSet(baseTypes)} to ${formatTypeSet(headTypes)}`,
      );
      return;
    }
  } else {
    if (!typesCompatible(headTypes, baseTypes)) {
      breaking.push(
        `${location}: response type changed from ${formatTypeSet(baseTypes)} to ${formatTypeSet(headTypes)}`,
      );
      return;
    }
  }

  // Enum checks
  const baseEnum = getNonNullEnum(base);
  const headEnum = getNonNullEnum(head);
  if (direction === "request") {
    if (baseEnum && headEnum) {
      const headSet = new Set(headEnum.map(enumValueKey));
      for (const value of baseEnum) {
        if (!headSet.has(enumValueKey(value))) {
          breaking.push(
            `${location}: removed request enum value ${JSON.stringify(value)}`,
          );
        }
      }
    } else if (!baseEnum && headEnum) {
      breaking.push(`${location}: restricted request field to an enum`);
    }
  } else {
    if (baseEnum && headEnum) {
      const baseSet = new Set(baseEnum.map(enumValueKey));
      for (const value of headEnum) {
        if (!baseSet.has(enumValueKey(value))) {
          breaking.push(
            `${location}: added unexpected response enum value ${JSON.stringify(value)}`,
          );
        }
      }
    } else if (baseEnum && !headEnum) {
      breaking.push(`${location}: removed enum restriction on response field`);
    }
  }

  // Constraint checks for requests (tightening breaks existing clients)
  if (direction === "request") {
    if (
      typeof head.minimum === "number" &&
      (typeof base.minimum !== "number" || head.minimum > base.minimum)
    ) {
      breaking.push(
        `${location}: increased minimum from ${base.minimum ?? "none"} to ${head.minimum}`,
      );
    }
    if (
      typeof head.maximum === "number" &&
      (typeof base.maximum !== "number" || head.maximum < base.maximum)
    ) {
      breaking.push(
        `${location}: decreased maximum from ${base.maximum ?? "none"} to ${head.maximum}`,
      );
    }
    if (
      typeof head.exclusiveMinimum === "number" &&
      (typeof base.exclusiveMinimum !== "number" ||
        head.exclusiveMinimum > base.exclusiveMinimum)
    ) {
      breaking.push(
        `${location}: increased exclusiveMinimum from ${base.exclusiveMinimum ?? "none"} to ${head.exclusiveMinimum}`,
      );
    }
    if (
      typeof head.exclusiveMaximum === "number" &&
      (typeof base.exclusiveMaximum !== "number" ||
        head.exclusiveMaximum < base.exclusiveMaximum)
    ) {
      breaking.push(
        `${location}: decreased exclusiveMaximum from ${base.exclusiveMaximum ?? "none"} to ${head.exclusiveMaximum}`,
      );
    }
    if (
      typeof head.minLength === "number" &&
      (typeof base.minLength !== "number" || head.minLength > base.minLength)
    ) {
      breaking.push(
        `${location}: increased minLength from ${base.minLength ?? "none"} to ${head.minLength}`,
      );
    }
    if (
      typeof head.maxLength === "number" &&
      (typeof base.maxLength !== "number" || head.maxLength < base.maxLength)
    ) {
      breaking.push(
        `${location}: decreased maxLength from ${base.maxLength ?? "none"} to ${head.maxLength}`,
      );
    }
    if (
      typeof head.minItems === "number" &&
      (typeof base.minItems !== "number" || head.minItems > base.minItems)
    ) {
      breaking.push(
        `${location}: increased minItems from ${base.minItems ?? "none"} to ${head.minItems}`,
      );
    }
    if (
      typeof head.maxItems === "number" &&
      (typeof base.maxItems !== "number" || head.maxItems < base.maxItems)
    ) {
      breaking.push(
        `${location}: decreased maxItems from ${base.maxItems ?? "none"} to ${head.maxItems}`,
      );
    }
    if (typeof head.pattern === "string" && head.pattern !== base.pattern) {
      breaking.push(
        `${location}: changed request pattern from ${JSON.stringify(base.pattern ?? null)} to ${JSON.stringify(head.pattern)}`,
      );
    }
    if (typeof head.format === "string" && head.format !== base.format) {
      breaking.push(
        `${location}: changed request format from ${JSON.stringify(base.format ?? null)} to ${JSON.stringify(head.format)}`,
      );
    }
    if (head.uniqueItems === true && base.uniqueItems !== true) {
      breaking.push(
        `${location}: added uniqueItems requirement on request array`,
      );
    }
  }

  // Object properties
  const baseProps = isObject(base.properties) ? base.properties : {};
  const headProps = isObject(head.properties) ? head.properties : {};
  const baseRequired = new Set(
    Array.isArray(base.required) ? base.required : [],
  );
  const headRequired = new Set(
    Array.isArray(head.required) ? head.required : [],
  );

  if (direction === "request") {
    for (const [prop, basePropSchema] of Object.entries(baseProps)) {
      if (!(prop in headProps)) {
        breaking.push(`${location}: removed request property "${prop}"`);
        continue;
      }
      if (!baseRequired.has(prop) && headRequired.has(prop)) {
        breaking.push(
          `${location}: request property "${prop}" became required`,
        );
      }
      compareSchemas(
        baseDoc,
        headDoc,
        basePropSchema,
        headProps[prop],
        direction,
        `${location}.${prop}`,
        breaking,
        visited,
      );
    }
    for (const prop of Object.keys(headProps)) {
      if (!(prop in baseProps) && headRequired.has(prop)) {
        breaking.push(`${location}: added required request property "${prop}"`);
      }
    }
    if (
      base.additionalProperties !== false &&
      head.additionalProperties === false
    ) {
      breaking.push(
        `${location}: request object no longer allows additionalProperties`,
      );
    } else if (
      isObject(base.additionalProperties) &&
      isObject(head.additionalProperties)
    ) {
      compareSchemas(
        baseDoc,
        headDoc,
        base.additionalProperties,
        head.additionalProperties,
        direction,
        `${location}[*]`,
        breaking,
        visited,
      );
    }
  } else {
    for (const [prop, basePropSchema] of Object.entries(baseProps)) {
      if (!(prop in headProps)) {
        breaking.push(`${location}: removed response property "${prop}"`);
        continue;
      }
      if (baseRequired.has(prop) && !headRequired.has(prop)) {
        breaking.push(
          `${location}: response property "${prop}" became optional`,
        );
      }
      compareSchemas(
        baseDoc,
        headDoc,
        basePropSchema,
        headProps[prop],
        direction,
        `${location}.${prop}`,
        breaking,
        visited,
      );
    }
    if (
      isObject(base.additionalProperties) &&
      isObject(head.additionalProperties)
    ) {
      compareSchemas(
        baseDoc,
        headDoc,
        base.additionalProperties,
        head.additionalProperties,
        direction,
        `${location}[*]`,
        breaking,
        visited,
      );
    }
  }

  // Array items
  if (base.items !== undefined && head.items !== undefined) {
    compareSchemas(
      baseDoc,
      headDoc,
      base.items,
      head.items,
      direction,
      `${location}[]`,
      breaking,
      visited,
    );
  }
}

/** Collects parameters from path item + operation, keyed by `${in}:${name}`. */
function collectParameters(doc, pathItem, operation) {
  const map = new Map();
  for (const list of [pathItem?.parameters, operation?.parameters]) {
    if (!Array.isArray(list)) continue;
    for (const raw of list) {
      const { value: param } = deref(doc, raw);
      if (!isObject(param) || !param.name || !param.in) continue;
      map.set(`${param.in}:${param.name}`, param);
    }
  }
  return map;
}

/**
 * Compares two OpenAPI 3.x documents and returns any breaking changes
 * between `baseDoc` (published API) and `headDoc` (proposed API).
 */
export function checkOpenApiBreaking(baseDoc, headDoc) {
  const breaking = [];
  const basePaths = isObject(baseDoc?.paths) ? baseDoc.paths : {};
  const headPaths = isObject(headDoc?.paths) ? headDoc.paths : {};

  for (const [path, basePathItem] of Object.entries(basePaths)) {
    const headPathItem = headPaths[path];
    if (!isObject(headPathItem)) {
      breaking.push(`Removed path ${path}`);
      continue;
    }

    for (const method of HTTP_METHODS) {
      const baseOp = basePathItem[method];
      if (!isObject(baseOp)) continue;
      const opLabel = `${method.toUpperCase()} ${path}`;
      const headOp = headPathItem[method];
      if (!isObject(headOp)) {
        breaking.push(`Removed operation ${opLabel}`);
        continue;
      }

      // 1. Parameters
      const baseParams = collectParameters(baseDoc, basePathItem, baseOp);
      const headParams = collectParameters(headDoc, headPathItem, headOp);
      for (const [key, baseParam] of baseParams) {
        const headParam = headParams.get(key);
        if (!headParam) {
          breaking.push(
            `${opLabel}: removed ${baseParam.in} parameter "${baseParam.name}"`,
          );
          continue;
        }
        const baseReq = baseParam.required === true || baseParam.in === "path";
        const headReq = headParam.required === true || headParam.in === "path";
        if (!baseReq && headReq) {
          breaking.push(
            `${opLabel}: ${baseParam.in} parameter "${baseParam.name}" became required`,
          );
        }
        if (baseParam.schema && headParam.schema) {
          compareSchemas(
            baseDoc,
            headDoc,
            baseParam.schema,
            headParam.schema,
            "request",
            `${opLabel} param(${baseParam.in}:${baseParam.name})`,
            breaking,
          );
        }
      }
      for (const [key, headParam] of headParams) {
        if (!baseParams.has(key)) {
          const headReq =
            headParam.required === true || headParam.in === "path";
          if (headReq) {
            breaking.push(
              `${opLabel}: added required ${headParam.in} parameter "${headParam.name}"`,
            );
          }
        }
      }

      // 2. Request body
      const baseBody = baseOp.requestBody
        ? deref(baseDoc, baseOp.requestBody).value
        : null;
      const headBody = headOp.requestBody
        ? deref(headDoc, headOp.requestBody).value
        : null;

      if (!baseBody && headBody?.required === true) {
        breaking.push(`${opLabel}: added required request body`);
      } else if (baseBody && !headBody) {
        breaking.push(`${opLabel}: removed request body`);
      } else if (baseBody && headBody) {
        if (baseBody.required !== true && headBody.required === true) {
          breaking.push(`${opLabel}: request body became required`);
        }
        const baseContent = isObject(baseBody.content) ? baseBody.content : {};
        const headContent = isObject(headBody.content) ? headBody.content : {};
        for (const [mediaType, baseMedia] of Object.entries(baseContent)) {
          const headMedia = headContent[mediaType];
          if (!isObject(headMedia)) {
            breaking.push(
              `${opLabel}: removed request body media type "${mediaType}"`,
            );
            continue;
          }
          if (baseMedia?.schema && headMedia?.schema) {
            compareSchemas(
              baseDoc,
              headDoc,
              baseMedia.schema,
              headMedia.schema,
              "request",
              `${opLabel} requestBody(${mediaType})`,
              breaking,
            );
          }
        }
      }

      // 3. Responses (2xx)
      const baseResponses = isObject(baseOp.responses) ? baseOp.responses : {};
      const headResponses = isObject(headOp.responses) ? headOp.responses : {};
      for (const [status, baseRawResp] of Object.entries(baseResponses)) {
        if (!/^2\d\d$/.test(status)) continue;
        const headRawResp = headResponses[status];
        if (!headRawResp) {
          breaking.push(`${opLabel}: removed ${status} response`);
          continue;
        }
        const baseResp = deref(baseDoc, baseRawResp).value;
        const headResp = deref(headDoc, headRawResp).value;
        const baseContent = isObject(baseResp?.content) ? baseResp.content : {};
        const headContent = isObject(headResp?.content) ? headResp.content : {};
        for (const [mediaType, baseMedia] of Object.entries(baseContent)) {
          const headMedia = headContent[mediaType];
          if (!isObject(headMedia)) {
            breaking.push(
              `${opLabel} ${status}: removed response media type "${mediaType}"`,
            );
            continue;
          }
          if (baseMedia?.schema && headMedia?.schema) {
            compareSchemas(
              baseDoc,
              headDoc,
              baseMedia.schema,
              headMedia.schema,
              "response",
              `${opLabel} response(${status} ${mediaType})`,
              breaking,
            );
          }
        }
      }
    }
  }

  return { ok: breaking.length === 0, breaking };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const [basePath, headPath] = process.argv.slice(2);
  if (!basePath || !headPath) {
    console.error(
      "Usage: node scripts/check-openapi-breaking.mjs <base.json> <head.json>",
    );
    process.exit(2);
  }
  const baseDoc = JSON.parse(readFileSync(resolve(basePath), "utf8"));
  const headDoc = JSON.parse(readFileSync(resolve(headPath), "utf8"));
  const result = checkOpenApiBreaking(baseDoc, headDoc);
  if (!result.ok) {
    console.error(
      `Found ${result.breaking.length} breaking OpenAPI change(s):`,
    );
    for (const issue of result.breaking) {
      console.error(`  - ${issue}`);
    }
    process.exit(1);
  }
  console.log("OpenAPI compatibility OK");
}
