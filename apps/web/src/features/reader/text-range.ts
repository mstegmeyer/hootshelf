/** The range from `start` to `end`, counted in the body's `textContent`. */
export function rangeAt(doc: Document, start: number, end: number) {
  const range = doc.createRange();
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  let at = 0;
  let begun = false;
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const length = (node as Text).length;
    if (!begun && start < at + length) {
      range.setStart(node, start - at);
      begun = true;
    }
    if (begun && end <= at + length) {
      range.setEnd(node, end - at);
      return range;
    }
    at += length;
  }
  return null;
}

/** The first character after this share of the text; null when none follows. */
export function characterAt(doc: Document, share: number) {
  const text = doc.body.textContent ?? "";
  const from = Math.round(share * text.length);
  const first = text.slice(from).search(/\S/);
  if (first === -1) return null;
  return rangeAt(doc, from + first, from + first + 1);
}

/** Where the visible range starts and ends in the body's `textContent`. */
export function offsetsOf(visible: Range) {
  const doc = visible.startContainer.ownerDocument;
  if (!doc?.body) return null;
  const before = doc.createRange();
  before.setStart(doc.body, 0);
  before.setEnd(visible.startContainer, visible.startOffset);
  const from = before.toString().length;
  return {
    text: doc.body.textContent ?? "",
    from,
    to: from + visible.toString().length,
  };
}
