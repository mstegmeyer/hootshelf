import { useLocation } from "@tanstack/react-router";
import { Smartphone, Sparkles, TabletSmartphone } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import {
  AssistantSteps,
  type Kind,
  kindAnchors,
  PhoneSteps,
  ReaderSteps,
} from "./connect-steps";
import { ConnectedList } from "./connected-list";
import { koreaderSetupId } from "./koreader-setup";
import { phoneAppSectionId } from "./phone-app";
import { Section } from "./section";

const choices = [
  { kind: "phone", icon: Smartphone },
  { kind: "reader", icon: TabletSmartphone },
  { kind: "assistant", icon: Sparkles },
] as const;

/** Links that open a choice; the other anchors only show where it is. */
const opens: Record<string, Kind> = {
  [phoneAppSectionId]: "phone",
  [koreaderSetupId]: "reader",
};

type Open = { kind: Kind; focus: boolean };

/** "What do you want to connect?" and what is connected already. */
export function Connect() {
  const { t } = useTranslation("connect-devices");
  const hash = useLocation({ select: (location) => location.hash });
  const [open, setOpen] = useState<Open | null>(() => {
    const kind = opens[hash];
    return kind ? { kind, focus: false } : null;
  });
  const closed = useRef<Kind | null>(null);
  const made = useRef<string | null>(null);

  useEffect(() => {
    const kind = opens[hash];
    if (kind) {
      setOpen((now) => (now?.kind === kind ? now : { kind, focus: false }));
    } else if (hash === kindAnchors.reader || hash === kindAnchors.assistant) {
      // The link leads to a choice, which open steps would hide.
      setOpen(null);
    }
  }, [hash]);

  const close = () => {
    closed.current = open?.kind ?? null;
    made.current = null;
    setOpen(null);
  };

  const flow = open && { focus: open.focus, onClose: close };
  const onMade = (id: string) => {
    made.current = id;
  };

  return (
    <>
      {open && flow ? (
        open.kind === "phone" ? (
          <PhoneSteps {...flow} />
        ) : open.kind === "reader" ? (
          <ReaderSteps {...flow} onMade={onMade} />
        ) : (
          <AssistantSteps {...flow} onMade={onMade} />
        )
      ) : (
        <Section title={t("title")}>
          <div className="grid gap-3 @min-[34rem]:grid-cols-3">
            {choices.map(({ kind, icon: Icon }) => (
              <div key={kind} id={kindAnchors[kind]} className="flex">
                <button
                  ref={(button) => {
                    if (button && closed.current === kind) {
                      closed.current = null;
                      button.focus();
                    }
                  }}
                  type="button"
                  onClick={() => setOpen({ kind, focus: true })}
                  className="flex flex-1 cursor-pointer flex-col items-start gap-1.5 rounded-xl border border-border bg-surface p-4 text-left hover:bg-raised"
                >
                  <Icon aria-hidden size={24} className="text-accent" />
                  <span className="font-semibold">{t(kind)}</span>
                  <span className="text-ink-muted text-sm">
                    {t(`${kind}Hint`)}
                  </span>
                </button>
              </div>
            ))}
          </div>
        </Section>
      )}
      <ConnectedList
        onRevoked={(id) => {
          if (made.current === id) close();
        }}
      />
    </>
  );
}
