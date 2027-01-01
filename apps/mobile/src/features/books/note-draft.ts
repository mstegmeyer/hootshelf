/**
 * Saves what was typed, as a copy's note, one save at a time and once for a
 * text under way. A later one waits and compares with what that one wrote.
 * Resolves to false when it was not saved, so that the field keeps it.
 */
export function createNoteSaver(
  send: (text: string, written: string) => Promise<unknown>,
) {
  let under: {
    text: string;
    saved: Promise<boolean>;
    written: Promise<string>;
  } | null = null;
  return (typed: string, note: string | null): Promise<boolean> => {
    const text = typed.trim();
    const before = under;
    if (before?.text === text) return before.saved;
    if (!before && text === (note ?? "")) return Promise.resolve(true);
    const attempt = async (written: string) =>
      text === written ||
      send(text, written).then(
        () => true,
        () => false,
      );
    const written = before?.written ?? Promise.resolve(note ?? "");
    // The first one sends at once: its field may be gone a moment later.
    const saved = before ? written.then(attempt) : attempt(note ?? "");
    const mine = {
      text,
      saved,
      written: saved.then((ok) => (ok ? text : written)),
    };
    under = mine;
    // Before the caller goes on, who may try again at once.
    void saved.then(() => {
      if (under === mine) under = null;
    });
    return saved;
  };
}
