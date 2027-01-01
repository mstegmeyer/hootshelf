import { ApiError } from "./api/errors.ts";
import { systemClock } from "./clock.ts";
import { demoRequested, loadPaths } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { resetPassword } from "./features/users/service.ts";

const args = process.argv.slice(2);
const revoke = args.includes("--revoke-keys");
const [email, ...rest] = args.filter((arg) => arg !== "--revoke-keys");
if (!email || rest.length > 0) {
  console.error("Usage: reset-password <email> [--revoke-keys]");
  process.exit(1);
}

const db = openDatabase(loadPaths().dataDir);
try {
  const { name, password, appPasswords, apiKeys } = await resetPassword(
    db,
    systemClock,
    email,
    demoRequested(),
    revoke,
  );
  console.log(`New password for ${name}: ${password}`);
  console.log(
    `${name} is signed out on all devices. Change the password under You in the settings.`,
  );
  const count = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
  const keys = `${count(appPasswords, "app password")} and ${count(apiKeys, "API key")}`;
  if (revoke) {
    console.log(`Revoked ${keys}.`);
  } else if (appPasswords + apiKeys > 0) {
    console.log(
      `${name} still has ${keys} that work. To revoke them, run the command again with --revoke-keys; it sets another new password.`,
    );
  }
} catch (error) {
  if (!(error instanceof ApiError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.$client.close();
}
