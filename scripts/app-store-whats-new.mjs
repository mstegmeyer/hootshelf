import { sign } from "node:crypto";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import {
  readChangelog,
  storeTexts,
  storeTextsSince,
} from "./release-notes.mjs";

const API = "https://api.appstoreconnect.apple.com";
const APP_ID = "6846439194";

const NOT_SUBMITTED = [
  "PREPARE_FOR_SUBMISSION",
  "READY_FOR_REVIEW",
  "INVALID_BINARY",
  "REJECTED",
  "METADATA_REJECTED",
  "DEVELOPER_REJECTED",
];

/**
 * Puts the changelog's store texts on the version's page in App Store Connect,
 * and opens that page if there is none. Never submits it. Answers with the
 * reason when it has to leave the page alone.
 */
export async function enterWhatsNew(request, changelog, version) {
  if (Object.keys(storeTexts(changelog, version)).length === 0)
    return `${version} has no store texts.`;

  const { data } = await request(
    "GET",
    `/v1/apps/${APP_ID}/appStoreVersions?filter[platform]=IOS&limit=200`,
  );
  const pages = data.map(({ id, attributes }) => ({
    id,
    version: attributes.versionString,
    state: attributes.appVersionState,
  }));
  const released = pages.find(
    ({ state }) => state === "READY_FOR_DISTRIBUTION",
  );
  if (!released)
    return "no version is in the App Store yet, and the first one has no What's New. Run this job again once it is out.";
  const open = pages.find(
    ({ state }) =>
      !["READY_FOR_DISTRIBUTION", "REPLACED_WITH_NEW_VERSION"].includes(state),
  );
  if (open && !NOT_SUBMITTED.includes(open.state))
    return `${open.version} is ${open.state}. Run this job again once it is out.`;

  const pageId = open?.id ?? (await createPage(request, version));
  const localizations = await request(
    "GET",
    `/v1/appStoreVersions/${pageId}/appStoreVersionLocalizations`,
  );
  // Not every release is submitted, so the text covers those in between too.
  const texts = Object.entries(
    storeTextsSince(changelog, version, released.version),
  ).map(([locale, whatsNew]) => {
    const page = localizations.data.find(
      ({ attributes }) => attributes.locale === locale,
    );
    if (!page) throw new Error(`The App Store has no page in ${locale}.`);
    return { id: page.id, whatsNew };
  });

  if (open && open.version !== version)
    await change(request, "appStoreVersions", pageId, {
      versionString: version,
    });
  for (const { id, whatsNew } of texts)
    await change(request, "appStoreVersionLocalizations", id, { whatsNew });
}

async function createPage(request, version) {
  const { data } = await request("POST", "/v1/appStoreVersions", {
    data: {
      type: "appStoreVersions",
      attributes: { platform: "IOS", versionString: version },
      relationships: { app: { data: { type: "apps", id: APP_ID } } },
    },
  });
  return data.id;
}

function change(request, type, id, attributes) {
  return request("PATCH", `/v1/${type}/${id}`, {
    data: { type, id, attributes },
  });
}

export function apiToken({ key, keyId, issuerId }) {
  const now = Math.floor(Date.now() / 1000);
  const unsigned = [
    { alg: "ES256", kid: keyId, typ: "JWT" },
    { iss: issuerId, iat: now, exp: now + 600, aud: "appstoreconnect-v1" },
  ]
    .map((part) => Buffer.from(JSON.stringify(part)).toString("base64url"))
    .join(".");
  const signature = sign("sha256", Buffer.from(unsigned), {
    key,
    dsaEncoding: "ieee-p1363",
  });
  return `${unsigned}.${signature.toString("base64url")}`;
}

function appStoreConnect(token) {
  return async (method, path, body) => {
    const response = await fetch(`${API}${path}`, {
      method,
      headers: {
        authorization: `Bearer ${token}`,
        "content-type": "application/json",
      },
      body: body && JSON.stringify(body),
    });
    if (!response.ok)
      throw new Error(
        `${method} ${path}: ${response.status} ${await response.text()}`,
      );
    return response.json();
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(resolve(process.argv[1])).href
) {
  const version = process.argv[2].replace(/^v/, "");
  const changelog = readChangelog();
  const token = apiToken({
    key: process.env.KEY,
    keyId: process.env.KEY_ID,
    issuerId: process.env.ISSUER_ID,
  });
  const reason = await enterWhatsNew(
    appStoreConnect(token),
    changelog,
    version,
  );
  if (reason) {
    console.log(`::warning::What's New was not entered: ${reason}`);
    for (const [locale, text] of Object.entries(storeTexts(changelog, version)))
      console.log(`\n${locale}\n${text}`);
  } else {
    console.log(`What's New of ${version} is in App Store Connect.`);
  }
}
