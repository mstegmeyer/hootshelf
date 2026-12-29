import assert from "node:assert/strict";
import { generateKeyPairSync, verify } from "node:crypto";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { apiToken, enterWhatsNew } from "./app-store-whats-new.mjs";
import {
  changelogProblems,
  githubNotes,
  storeTexts,
  storeTextsSince,
} from "./release-notes.mjs";

const CHANGELOG = `# Changelog

About this file.

## 1.2.0

### Fixed
- A server bug.

## 1.1.1

### Fixed
- **A bug** on the phone.

### App stores: English
- Fixed a bug.

### App stores: Deutsch
- Ein Fehler ist behoben.

## 1.1.0

### Highlights
- Something new.

### App stores: English
- Something new.

### App stores: Deutsch
- Etwas Neues.
`;

describe("release notes", () => {
  it("takes a version's part for GitHub, without the stores' texts", () => {
    assert.equal(
      githubNotes(CHANGELOG, "1.1.1"),
      "## Fixed\n- **A bug** on the phone.",
    );
  });

  it("takes a version's texts for the stores by locale", () => {
    assert.deepEqual(storeTexts(CHANGELOG, "1.1.0"), {
      "en-US": "- Something new.",
      "de-DE": "- Etwas Neues.",
    });
    assert.deepEqual(storeTexts(CHANGELOG, "1.2.0"), {});
  });

  it("joins the stores' texts since the version in the store", () => {
    assert.equal(
      storeTextsSince(CHANGELOG, "1.1.1", "1.0.0")["en-US"],
      "- Fixed a bug.\n\n- Something new.",
    );
    assert.equal(
      storeTextsSince(CHANGELOG, "1.1.1", "1.1.0")["en-US"],
      "- Fixed a bug.",
    );
  });

  it("refuses a version without a section", () => {
    assert.throws(() => githubNotes(CHANGELOG, "1.1"), /no section "## 1\.1"/);
  });

  it("finds a missing language, a text that is too long and an empty section", () => {
    assert.deepEqual(changelogProblems(CHANGELOG), []);
    assert.deepEqual(
      changelogProblems(`## 2.0.0

### App stores: English
${"a".repeat(501)}

## 1.9.0

### Fixed
- A bug.

### App stores: English
${"ä".repeat(500)}

### App stores: Deutsch
Text
`),
      [
        "2.0.0: nothing for the GitHub release",
        "2.0.0: the store text in English has 501 characters, Google Play takes 500",
        "2.0.0: the store text in Deutsch is missing",
      ],
    );
  });

  it("keeps to these rules in CHANGELOG.md", () => {
    const changelog = readFileSync(
      new URL("../CHANGELOG.md", import.meta.url),
      "utf8",
    );
    assert.deepEqual(changelogProblems(changelog), []);
  });
});

/** App Store Connect with these versions, and the requests that changed it. */
function appStore(versions, locales = ["en-US", "de-DE"]) {
  const changes = [];
  const request = async (method, path, body) => {
    if (method !== "GET") changes.push([method, path, body.data.attributes]);
    if (method === "POST") return { data: { id: "new" } };
    if (path.includes("/appStoreVersionLocalizations"))
      return {
        data: locales.map((locale) => ({ id: locale, attributes: { locale } })),
      };
    return {
      data: Object.entries(versions).map(([versionString, state]) => ({
        id: versionString,
        attributes: { versionString, appVersionState: state },
      })),
    };
  };
  return { request, changes };
}

describe("What's New in the App Store", () => {
  const texts = [
    [
      "PATCH",
      "/v1/appStoreVersionLocalizations/en-US",
      { whatsNew: "- Fixed a bug.\n\n- Something new." },
    ],
    [
      "PATCH",
      "/v1/appStoreVersionLocalizations/de-DE",
      { whatsNew: "- Ein Fehler ist behoben.\n\n- Etwas Neues." },
    ],
  ];

  it("opens a version page when the last version is out", async () => {
    const { request, changes } = appStore({
      "1.0.0": "READY_FOR_DISTRIBUTION",
      "0.9.0": "REPLACED_WITH_NEW_VERSION",
    });
    assert.equal(await enterWhatsNew(request, CHANGELOG, "1.1.1"), undefined);
    assert.deepEqual(changes, [
      [
        "POST",
        "/v1/appStoreVersions",
        { platform: "IOS", versionString: "1.1.1" },
      ],
      ...texts,
    ]);
  });

  it("gives an open page the new version", async () => {
    const { request, changes } = appStore({
      "1.1.0": "PREPARE_FOR_SUBMISSION",
      "1.0.0": "READY_FOR_DISTRIBUTION",
    });
    assert.equal(await enterWhatsNew(request, CHANGELOG, "1.1.1"), undefined);
    assert.deepEqual(changes, [
      ["PATCH", "/v1/appStoreVersions/1.1.0", { versionString: "1.1.1" }],
      ...texts,
    ]);
  });

  it("keeps a page that has the version already", async () => {
    const { request, changes } = appStore({
      "1.1.1": "REJECTED",
      "1.0.0": "READY_FOR_DISTRIBUTION",
    });
    assert.equal(await enterWhatsNew(request, CHANGELOG, "1.1.1"), undefined);
    assert.deepEqual(changes, texts);
  });

  it("changes nothing while a version is in review", async () => {
    const { request, changes } = appStore({
      "1.1.0": "WAITING_FOR_REVIEW",
      "1.0.0": "READY_FOR_DISTRIBUTION",
    });
    assert.match(
      await enterWhatsNew(request, CHANGELOG, "1.1.1"),
      /1\.1\.0 is WAITING_FOR_REVIEW/,
    );
    assert.deepEqual(changes, []);
  });

  it("changes nothing before the first version is out", async () => {
    const { request, changes } = appStore({
      "1.0.0": "PREPARE_FOR_SUBMISSION",
    });
    assert.match(
      await enterWhatsNew(request, CHANGELOG, "1.1.1"),
      /no version is in the App Store yet/,
    );
    assert.deepEqual(changes, []);
  });

  it("asks nothing when phone users notice nothing", async () => {
    const request = () => assert.fail("no request expected");
    assert.match(
      await enterWhatsNew(request, CHANGELOG, "1.2.0"),
      /no store texts/,
    );
  });

  it("fails before changing a text when the page lacks a language", async () => {
    const { request, changes } = appStore(
      {
        "1.1.1": "PREPARE_FOR_SUBMISSION",
        "1.0.0": "READY_FOR_DISTRIBUTION",
      },
      ["en-US"],
    );
    await assert.rejects(
      enterWhatsNew(request, CHANGELOG, "1.1.1"),
      /no page in de-DE/,
    );
    assert.deepEqual(changes, []);
  });

  it("signs in with a token that Apple's rules allow", () => {
    const { privateKey, publicKey } = generateKeyPairSync("ec", {
      namedCurve: "P-256",
    });
    const [header, payload, signature] = apiToken({
      key: privateKey.export({ type: "pkcs8", format: "pem" }),
      keyId: "KEY",
      issuerId: "ISSUER",
    }).split(".");
    const decode = (part) => JSON.parse(Buffer.from(part, "base64url"));
    assert.deepEqual(decode(header), { alg: "ES256", kid: "KEY", typ: "JWT" });
    const { iat, exp, ...claims } = decode(payload);
    assert.deepEqual(claims, { iss: "ISSUER", aud: "appstoreconnect-v1" });
    assert.ok(exp - iat <= 20 * 60);
    assert.ok(
      verify(
        "sha256",
        Buffer.from(`${header}.${payload}`),
        { key: publicKey, dsaEncoding: "ieee-p1363" },
        Buffer.from(signature, "base64url"),
      ),
    );
  });
});
