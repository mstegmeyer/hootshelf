import { callServer } from "../server/call.ts";
import { onSessionReset } from "../session/session.ts";
import { refresh } from "../sync/refresh.ts";
import { isFinalRefusal } from "./genre-saver.ts";
import { createNameAdder } from "./name-adder.ts";

/** New genres, which are added also when their page is closed meanwhile. */
export const genreAdder = createNameAdder({
  async send(name) {
    await callServer((api) => api.genres.$post({ json: { name } }));
    await refresh();
  },
  isFinal: isFinalRefusal,
});

onSessionReset(genreAdder.reset);
