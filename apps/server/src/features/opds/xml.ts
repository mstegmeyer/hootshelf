import {
  DOMImplementation,
  type Document,
  type Element,
  XMLSerializer,
} from "@xmldom/xmldom";

const ATOM_NS = "http://www.w3.org/2005/Atom";
const DC_NS = "http://purl.org/dc/terms/";
const OPDS_NS = "http://opds-spec.org/2010/catalog";
const OPENSEARCH_NS = "http://a9.com/-/spec/opensearch/1.1/";
const XMLNS_NS = "http://www.w3.org/2000/xmlns/";

export const OPDS_NAV_TYPE =
  "application/atom+xml;profile=opds-catalog;kind=navigation";
export const OPDS_ACQ_TYPE =
  "application/atom+xml;profile=opds-catalog;kind=acquisition";
export const OPENSEARCH_TYPE = "application/opensearchdescription+xml";

export type NavigationEntry = {
  id: string;
  title: string;
  updated: string;
  href: string;
  type: string;
  content?: string;
};

export type NavigationFeed = {
  id: string;
  title: string;
  updated: string;
  selfHref: string;
  nextHref?: string | null;
  entries: NavigationEntry[];
};

export type AcquisitionLink = {
  href: string;
  type: string;
};

export type AcquisitionEntry = {
  id: string;
  title: string;
  updated: string;
  authors: string[];
  summary: string | null;
  language: string | null;
  issued: string | null;
  coverUrl: string | null;
  thumbnailUrl: string | null;
  acquisitions: AcquisitionLink[];
};

export type AcquisitionFeed = {
  id: string;
  title: string;
  updated: string;
  selfHref: string;
  nextHref: string | null;
  entries: AcquisitionEntry[];
};

const XML_HEADER = '<?xml version="1.0" encoding="UTF-8"?>\n';

// Characters XML 1.0 forbids, plus lone UTF-16 surrogates, which cannot be
// encoded as UTF-8. Tab, line feed and carriage return are allowed and kept.
// biome-ignore lint/suspicious/noControlCharactersInRegex: matching these is the point
const FORBIDDEN_XML_CHARS = /[\x00-\x08\x0B\x0C\x0E-\x1F\uFFFE\uFFFF]/g;
const LONE_SURROGATE =
  /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g;

/** Removes what XML 1.0 forbids from a text node or attribute value. */
export function xmlSafe(value: string): string {
  return value.replace(FORBIDDEN_XML_CHARS, "").replace(LONE_SURROGATE, "");
}

function createAtomDoc(withDc: boolean): { doc: Document; root: Element } {
  const impl = new DOMImplementation();
  const doc = impl.createDocument(ATOM_NS, "feed", null);
  const root = doc.documentElement;
  if (!root) throw new Error("Failed to create Atom root element");
  if (withDc) root.setAttributeNS(XMLNS_NS, "xmlns:dc", DC_NS);
  root.setAttributeNS(XMLNS_NS, "xmlns:opds", OPDS_NS);
  return { doc, root };
}

function appendText(
  doc: Document,
  parent: Element,
  ns: string,
  tagName: string,
  value: string,
  attrs?: Record<string, string>,
): Element {
  const el = doc.createElementNS(ns, tagName);
  if (attrs) {
    for (const [k, v] of Object.entries(attrs)) {
      el.setAttribute(k, xmlSafe(v));
    }
  }
  el.appendChild(doc.createTextNode(xmlSafe(value)));
  parent.appendChild(el);
  return el;
}

function appendLink(
  doc: Document,
  parent: Element,
  attrs: Record<string, string>,
): Element {
  const link = doc.createElementNS(ATOM_NS, "link");
  for (const [k, v] of Object.entries(attrs)) {
    link.setAttribute(k, xmlSafe(v));
  }
  parent.appendChild(link);
  return link;
}

function appendCommonFeedHeader(
  doc: Document,
  root: Element,
  feed: { id: string; title: string; updated: string; selfHref: string },
  selfType: string,
) {
  appendText(doc, root, ATOM_NS, "id", feed.id);
  appendText(doc, root, ATOM_NS, "title", feed.title);
  appendText(doc, root, ATOM_NS, "updated", feed.updated);
  appendLink(doc, root, {
    rel: "self",
    href: feed.selfHref,
    type: selfType,
  });
  appendLink(doc, root, {
    rel: "start",
    href: "/opds",
    type: OPDS_NAV_TYPE,
  });
  appendLink(doc, root, {
    rel: "search",
    href: "/opds/opensearch.xml",
    type: OPENSEARCH_TYPE,
    title: "Search Hootshelf",
  });
}

function serialize(doc: Document): string {
  return XML_HEADER + new XMLSerializer().serializeToString(doc);
}

/** Serializes an OPDS 1.2 Navigation Feed to Atom XML. */
export function serializeNavigationFeed(feed: NavigationFeed): string {
  const { doc, root } = createAtomDoc(false);
  appendCommonFeedHeader(doc, root, feed, OPDS_NAV_TYPE);

  if (feed.nextHref) {
    appendLink(doc, root, {
      rel: "next",
      href: feed.nextHref,
      type: OPDS_NAV_TYPE,
    });
  }

  for (const item of feed.entries) {
    const entry = doc.createElementNS(ATOM_NS, "entry");
    appendText(doc, entry, ATOM_NS, "id", item.id);
    appendText(doc, entry, ATOM_NS, "title", item.title);
    appendText(doc, entry, ATOM_NS, "updated", item.updated);
    if (item.content) {
      appendText(doc, entry, ATOM_NS, "content", item.content, {
        type: "text",
      });
    }
    appendLink(doc, entry, {
      rel: "subsection",
      href: item.href,
      type: item.type,
    });
    root.appendChild(entry);
  }

  return serialize(doc);
}

/** Serializes an OPDS 1.2 Acquisition Feed to Atom XML. */
export function serializeAcquisitionFeed(feed: AcquisitionFeed): string {
  const { doc, root } = createAtomDoc(true);
  appendCommonFeedHeader(doc, root, feed, OPDS_ACQ_TYPE);

  if (feed.nextHref) {
    appendLink(doc, root, {
      rel: "next",
      href: feed.nextHref,
      type: OPDS_ACQ_TYPE,
    });
  }

  for (const item of feed.entries) {
    const entry = doc.createElementNS(ATOM_NS, "entry");
    appendText(doc, entry, ATOM_NS, "id", `urn:uuid:${item.id}`);
    appendText(doc, entry, ATOM_NS, "title", item.title);
    appendText(doc, entry, ATOM_NS, "updated", item.updated);

    for (const authorName of item.authors) {
      const author = doc.createElementNS(ATOM_NS, "author");
      appendText(doc, author, ATOM_NS, "name", authorName);
      entry.appendChild(author);
    }

    if (item.summary) {
      appendText(doc, entry, ATOM_NS, "summary", item.summary, {
        type: "text",
      });
    }
    if (item.language) {
      appendText(doc, entry, DC_NS, "dc:language", item.language);
    }
    if (item.issued) {
      appendText(doc, entry, DC_NS, "dc:issued", item.issued);
    }

    if (item.coverUrl) {
      appendLink(doc, entry, {
        rel: "http://opds-spec.org/image",
        href: item.coverUrl,
        type: "image/jpeg",
      });
    }
    if (item.thumbnailUrl) {
      appendLink(doc, entry, {
        rel: "http://opds-spec.org/image/thumbnail",
        href: item.thumbnailUrl,
        type: "image/jpeg",
      });
    }

    for (const acq of item.acquisitions) {
      appendLink(doc, entry, {
        rel: "http://opds-spec.org/acquisition",
        href: acq.href,
        type: acq.type,
      });
    }

    root.appendChild(entry);
  }

  return serialize(doc);
}

/** Serializes the OpenSearch description document for `/opds/opensearch.xml`. */
export function serializeOpenSearch(): string {
  const impl = new DOMImplementation();
  const doc = impl.createDocument(OPENSEARCH_NS, "OpenSearchDescription", null);
  const root = doc.documentElement;
  if (!root) throw new Error("Failed to create OpenSearch root element");

  appendText(doc, root, OPENSEARCH_NS, "ShortName", "Hootshelf");
  appendText(
    doc,
    root,
    OPENSEARCH_NS,
    "Description",
    "Search Hootshelf e-books",
  );
  appendText(doc, root, OPENSEARCH_NS, "InputEncoding", "UTF-8");
  appendText(doc, root, OPENSEARCH_NS, "OutputEncoding", "UTF-8");

  const url = doc.createElementNS(OPENSEARCH_NS, "Url");
  url.setAttribute("type", xmlSafe(OPDS_ACQ_TYPE));
  url.setAttribute("template", xmlSafe("/opds/search?q={searchTerms}"));
  root.appendChild(url);

  return serialize(doc);
}
