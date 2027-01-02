/** The key of the place that holds the cover the book had at the start. */
const firstKey = "current";

/**
 * Covers tried on a book. Requests go one after the other, and of the presses
 * made while one runs only the last is sent.
 */
export function createCoverTrial<Option extends { key: string }>({
  put,
  restore,
  isUnanswered,
  onChange,
  onError,
  onIdle,
}: {
  put: (option: Option) => Promise<unknown>;
  restore: () => Promise<unknown>;
  /** Whether a failed request may still have reached the server. */
  isUnanswered: (error: unknown) => boolean;
  onChange: () => void;
  onError: (error: Error, option: Option) => void;
  onIdle?: () => void;
}) {
  /** The cover the book has, as far as this trial knows. */
  let current: string | undefined = firstKey;
  let pressed: Option | undefined;
  let touched = false;
  // A request without an answer may still have reached the server.
  let unsure = false;
  let sending = false;

  const run = async () => {
    sending = true;
    while (pressed && (unsure || pressed.key !== current)) {
      const next = pressed;
      try {
        await (next.key === firstKey ? restore() : put(next));
        current = next.key;
        unsure = false;
      } catch (error) {
        unsure ||= isUnanswered(error);
        if (pressed === next) pressed = undefined;
        onError(error as Error, next);
      }
      onChange();
    }
    sending = false;
    onIdle?.();
  };

  return {
    press(option: Option) {
      pressed = option;
      touched = true;
      onChange();
      if (!sending) void run();
    },
    /** The book's cover changed elsewhere: what is pressed next is sent. */
    forget() {
      current = undefined;
      pressed = undefined;
      onChange();
    },
    get touched() {
      return touched;
    },
    get isSending() {
      return sending;
    },
    get current() {
      return current;
    },
    get pressed() {
      return pressed?.key ?? current;
    },
  };
}
