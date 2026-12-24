/** The anchor of the phone app's section in the settings, linked from elsewhere. */
export const phoneAppSectionId = "phone-app";

/**
 * Where the phone apps can be installed. They are not in the stores yet; a
 * link shows in the settings once its address is set here.
 */
export const appStoreUrl: string | null = null;
export const playStoreUrl: string | null = null;

/**
 * Whether a web address's host name reaches only the computer it is typed on,
 * so a phone cannot use it: `localhost`, a `.localhost` name, or a loopback
 * address.
 */
export function isLocalOnlyHost(hostname: string): boolean {
  const host = hostname.toLowerCase().replace(/\.$/, "");
  return (
    host === "localhost" ||
    host.endsWith(".localhost") ||
    /^127(\.\d{1,3}){3}$/.test(host) ||
    host === "[::1]" ||
    host === "::1"
  );
}

/**
 * The link the phone app's connect screen reads from a QR code: this server's
 * address and the signed-in e-mail, never a password.
 */
export function connectLink(server: string, email: string): string {
  const query = new URLSearchParams({ server, email });
  return `hootshelf://connect?${query}`;
}
