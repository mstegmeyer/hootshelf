const demo = {
  title: "Try the demo",
  intro:
    "Sign in with one of these accounts. The password for all of them is {{password}}.",
  reset: "This demo resets every 4 hours; your changes are not kept.",
  hosting: {
    note: "Like it, but don't want to run a server? A hosted version may follow.",
    link: "Join the waiting list",
    url: "https://stegmeyer.dev/en/hootshelf/#waitlist",
  },
  signInAs: "Sign in as {{name}}",
  roles: { admin: "Admin", member: "Member" },
  locked:
    "Demo accounts cannot be changed. Add an account of your own to try this.",
  full: "The demo has no room for more files right now. It resets every 4 hours.",
};

export default demo;

declare module "../types.ts" {
  interface Namespaces {
    demo: typeof demo;
  }
}
