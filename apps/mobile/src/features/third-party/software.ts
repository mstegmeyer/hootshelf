import { type Notice, softwareOf } from "@hootshelf/core";

/** What this platform's app contains. The other platform's list is not bundled. */
export const software = () => {
  const notices: Notice[] =
    process.env.EXPO_OS === "ios"
      ? require("./ios.json")
      : require("./android.json");
  return softwareOf(notices);
};
