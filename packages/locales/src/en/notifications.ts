const notifications = {
  title: "Notifications",
  on: "On",
  off: "Off",
};

export default notifications;

declare module "../types.ts" {
  interface Namespaces {
    notifications: typeof notifications;
  }
}
