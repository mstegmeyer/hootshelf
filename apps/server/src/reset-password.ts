import { ApiError } from "./api/errors.ts";
import { systemClock } from "./clock.ts";
import { demoRequested, loadPaths } from "./config.ts";
import { openDatabase } from "./db/client.ts";
import { resetPassword } from "./features/users/service.ts";

const [email, ...rest] = process.argv.slice(2);
if (!email || rest.length > 0) {
  console.error("Usage: reset-password <email>");
  process.exit(1);
}

const db = openDatabase(loadPaths().dataDir);
try {
  const { name, password } = await resetPassword(
    db,
    systemClock,
    email,
    demoRequested(),
  );
  console.log(`New password for ${name}: ${password}`);
  console.log(
    `${name} is signed out on all devices. Change the password under Account.`,
  );
} catch (error) {
  if (!(error instanceof ApiError)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  db.$client.close();
}
