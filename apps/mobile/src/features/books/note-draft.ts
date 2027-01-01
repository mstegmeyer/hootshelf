/**
 * Saves what was typed as a copy's note, once for a text under way. Resolves to
 * false when it was not saved, so that the field keeps it.
 */
export function createNoteSaver(send: (note: string) => Promise<unknown>) {
  let sending: { text: string; saved: Promise<boolean> } | null = null;
  return (typed: string, note: string | null): Promise<boolean> => {
    const text = typed.trim();
    if (sending?.text === text) return sending.saved;
    if (text === (note ?? "")) return Promise.resolve(true);
    const saved = send(text).then(
      () => true,
      () => false,
    );
    sending = { text, saved };
    void saved.then(() => {
      sending = null;
    });
    return saved;
  };
}
