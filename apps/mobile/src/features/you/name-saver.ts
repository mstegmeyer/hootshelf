import { updateSession } from "../account/auth-call.ts";
import { callServer, Unreachable } from "../server/call.ts";
import { getSession, onSessionReset } from "../session/session.ts";
import { createFieldSaver } from "./field-saver.ts";

/** Your name, which outlives the page it is typed on until it is saved. */
export const nameSaver = createFieldSaver({
  stored: () => getSession().user?.name ?? "",
  async send(name) {
    const { user } = getSession();
    await callServer((api) => api.account.$patch({ json: { name } }));
    // The answer may come when someone else has signed in.
    if (getSession().user?.id === user?.id) updateSession({ name });
  },
  isFinal: (error) => !(error instanceof Unreachable),
});

onSessionReset(nameSaver.reset);
