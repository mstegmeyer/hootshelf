import { callServer } from "../server/call.ts";
import { refresh } from "../sync/refresh.ts";

// Places are made and changed on the server only; the copy learns of it at once.

export async function addPlace(name: string, parentId: string | null) {
  const created = await callServer((api) =>
    api.locations.$post({ json: { name, parentId } }),
  );
  await refresh();
  return created.id;
}

export async function changePlace(
  id: string,
  json: { name?: string; parentId?: string | null },
) {
  await callServer((api) =>
    api.locations[":id"].$patch({ param: { id }, json }),
  );
  await refresh();
}
