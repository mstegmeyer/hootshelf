export type DemoInfo = {
  password: string;
  accounts: { name: string; email: string; role: "admin" | "member" }[];
};

const isAccount = (value: unknown): value is DemoInfo["accounts"][number] =>
  typeof value === "object" &&
  value !== null &&
  "name" in value &&
  typeof value.name === "string" &&
  "email" in value &&
  typeof value.email === "string" &&
  "role" in value &&
  (value.role === "admin" || value.role === "member");

/** The demo logins in the body of `/api/v1/instance`, when it has them. */
export function demoOf(body: unknown): DemoInfo | undefined {
  if (typeof body !== "object" || body === null || !("demo" in body)) return;
  const { demo } = body;
  if (
    typeof demo === "object" &&
    demo !== null &&
    "password" in demo &&
    typeof demo.password === "string" &&
    "accounts" in demo &&
    Array.isArray(demo.accounts) &&
    demo.accounts.every(isAccount)
  ) {
    return { password: demo.password, accounts: demo.accounts };
  }
}
