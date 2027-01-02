/**
 * Sends the values chosen one after the other; of those chosen while one is on
 * its way only the last. `settled` hears once nothing is left, with why that
 * last one failed, or null.
 */
export function latestSender<T>(
  send: (value: T) => Promise<unknown>,
  settled: (error: unknown) => void,
) {
  let waiting: { value: T } | null = null;
  let isSending = false;
  const run = async () => {
    isSending = true;
    let failure: unknown = null;
    while (waiting) {
      const { value } = waiting;
      waiting = null;
      try {
        await send(value);
        failure = null;
      } catch (error) {
        failure = error;
      }
    }
    isSending = false;
    settled(failure);
  };
  return (value: T) => {
    waiting = { value };
    if (!isSending) run();
  };
}
