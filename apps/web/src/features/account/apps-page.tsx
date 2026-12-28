import { useSuspenseQuery } from "@tanstack/react-query";
import { Copy, TriangleAlert } from "lucide-react";
import { useId, useRef } from "react";
import { useTranslation } from "react-i18next";
import { PageHeader } from "../../components/shell/page-header";
import { Button } from "../../components/ui/button";
import { useToast } from "../../components/ui/toast";
import { useDocumentTitle } from "../../lib/document-title";
import { sessionQuery } from "../../lib/session";
import { Assistants } from "./assistants";
import { EReaders } from "./e-readers";
import {
  appStoreUrl,
  connectLink,
  isLocalOnlyHost,
  phoneAppSectionId,
  playStoreUrl,
} from "./phone-app";
import { QrCode } from "./qr-code";
import { Section } from "./section";

const storeLinks = [
  { key: "appStore", url: appStoreUrl },
  { key: "playStore", url: playStoreUrl },
] as const;

/** What to type into the phone app's connect screen to reach this server. */
function PhoneApp() {
  const { t } = useTranslation("account");
  const { data: session } = useSuspenseQuery(sessionQuery);
  const toast = useToast();
  const inputId = useId();
  const input = useRef<HTMLTextAreaElement>(null);
  const { origin, hostname } = window.location;
  const stores = storeLinks.filter(
    (link): link is { key: typeof link.key; url: string } => link.url !== null,
  );

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(origin);
      toast({ message: t("phoneCopied") });
    } catch {
      // No clipboard outside a secure context, such as plain http on the LAN.
      input.current?.select();
      toast({ message: t("phoneCopyFailed") });
    }
  };

  return (
    <Section
      title={t("phoneTitle")}
      intro={t("phoneIntro")}
      anchor={phoneAppSectionId}
    >
      <div className="flex flex-col gap-1.5">
        <label
          htmlFor={inputId}
          className="font-semibold text-[13px] leading-[18px]"
        >
          {t("phoneAddress")}
        </label>
        <div className="flex gap-2">
          <textarea
            ref={input}
            id={inputId}
            rows={1}
            readOnly
            value={origin}
            onFocus={(event) => event.currentTarget.select()}
            className="field-sizing-content min-h-10 min-w-0 flex-1 resize-none break-all rounded-lg border border-border bg-ground px-3 py-2 font-mono text-ink text-sm"
          />
          <Button variant="secondary" onClick={copy} className="shrink-0">
            <Copy aria-hidden size={16} />
            {t("phoneCopy")}
          </Button>
        </div>
      </div>
      {isLocalOnlyHost(hostname) && (
        <p className="flex gap-2 rounded-lg bg-lent-tint p-3 text-lent text-sm">
          <TriangleAlert aria-hidden size={18} className="mt-px shrink-0" />
          {t("phoneLocalOnly")}
        </p>
      )}
      {session && (
        <p className="text-sm">
          {t("phoneSignIn", { email: session.user.email })}
        </p>
      )}
      {session && !isLocalOnlyHost(hostname) && (
        <div className="flex flex-col items-start gap-2">
          <QrCode
            value={connectLink(origin, session.user.email)}
            label={t("phoneQr")}
            className="size-44 rounded-lg border border-border bg-white p-2"
          />
          <p className="text-ink-muted text-sm">{t("phoneQrHint")}</p>
        </div>
      )}
      {stores.length > 0 && (
        <ul className="flex flex-wrap gap-2">
          {stores.map(({ key, url }) => (
            <li key={key}>
              <a
                href={url}
                target="_blank"
                rel="noreferrer"
                className="font-medium text-sm"
              >
                {t(key)}
              </a>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}

export function AppsPage() {
  const { t } = useTranslation("settings");
  useDocumentTitle(t("pages.apps.title"));
  return (
    <>
      <PageHeader title={t("pages.apps.title")} />
      <div className="flex flex-col gap-5">
        <PhoneApp />
        <EReaders />
        <Assistants />
      </div>
    </>
  );
}
