import { Redirect } from "expo-router";
import { rootPath } from "../features/shell/chosen-book.ts";

export default function Start() {
  return <Redirect href={rootPath.library} />;
}
