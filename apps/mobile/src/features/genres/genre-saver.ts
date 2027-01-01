import { callServer, Unreachable } from "../server/call.ts";
import { onSessionReset } from "../session/session.ts";
import { refreshCopy } from "../sync/refresh.ts";
import { createFieldSaver } from "../you/field-saver.ts";

const savers = new Map<string, ReturnType<typeof createFieldSaver>>();
const names = new Map<string, string>();

export const isFinalRefusal = (error: Error) => !(error instanceof Unreachable);

/** The name of a genre, which is shown as `label` until another one is saved. */
export function genreSaver(id: string, label: string) {
  names.set(id, label);
  let saver = savers.get(id);
  if (!saver) {
    saver = createFieldSaver({
      stored: () => names.get(id) ?? "",
      async send(name) {
        await callServer((api) =>
          api.genres[":id"].$patch({ param: { id }, json: { name } }),
        );
        await refreshCopy();
      },
      isFinal: isFinalRefusal,
    });
    savers.set(id, saver);
  }
  return saver;
}

export function saveGenreNames() {
  for (const saver of savers.values()) void saver.save();
}

onSessionReset(() => {
  for (const saver of savers.values()) saver.reset();
  savers.clear();
});
