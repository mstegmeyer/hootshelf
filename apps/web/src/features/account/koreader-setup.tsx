import type { ReactNode, Ref } from "react";
import { Trans, useTranslation } from "react-i18next";

/** The id the button that opens the setup controls. */
export const koreaderSetupId = "koreader-setup";

const line = "fill-none stroke-2 stroke-control";
const marked = "fill-accent-tint stroke-[3] stroke-accent";

const Bar = ({
  x,
  y,
  width,
  className = "fill-control",
}: {
  x: number;
  y: number;
  width: number;
  className?: string;
}) => (
  <rect x={x} y={y} width={width} height={6} rx={3} className={className} />
);

const Tap = ({ x, y }: { x: number; y: number }) => (
  <>
    <circle cx={x} cy={y} r={7} className="fill-accent" />
    <circle cx={x} cy={y} r={13} className="fill-none stroke-2 stroke-accent" />
  </>
);

/** A KOReader screen, roughly; the step's text says what it shows. */
function Screen({ children }: { children: ReactNode }) {
  return (
    <svg
      viewBox="0 0 220 140"
      aria-hidden="true"
      focusable="false"
      className="h-auto w-full rounded-lg border border-border bg-ground"
    >
      <rect x={14} y={10} width={192} height={120} rx={8} className={line} />
      {children}
    </svg>
  );
}

/** The menu's tabs with the tools tab, then "Progress sync" in its list. */
function ToolsMenu({ entry }: { entry: string }) {
  return (
    <Screen>
      {[0, 1, 2, 4, 5, 6].map((tab) => (
        <circle
          key={tab}
          cx={32 + tab * 26}
          cy={28}
          r={7}
          className="fill-border"
        />
      ))}
      <rect x={98} y={16} width={24} height={24} rx={5} className={marked} />
      {/* A wrench and a screwdriver, crossed, as the tab's icon is. */}
      <g className="fill-none stroke-accent" strokeLinecap="round">
        <path
          d="M103.8 18.7a4.5 4.5 0 1 1-3.1 3.1M108 26l11 11M119 19l-10 10"
          strokeWidth={2.5}
        />
        <path d="M108 30l-6 6" strokeWidth={5} />
      </g>
      <path d="M14 46h192" className={line} />
      <Bar x={30} y={60} width={90} />
      <Bar x={30} y={112} width={70} />
      <rect x={22} y={76} width={176} height={24} rx={5} className={marked} />
      <text x={30} y={92} className="fill-ink font-semibold text-[11px]">
        {entry}
      </text>
      <Tap x={188} y={104} />
    </Screen>
  );
}

function ServerAddress() {
  return (
    <Screen>
      <Bar x={30} y={26} width={100} />
      <rect x={26} y={48} width={168} height={34} rx={5} className={marked} />
      <text x={36} y={70} className="fill-ink font-mono text-[13px]">
        https://…/kosync
      </text>
      <rect x={126} y={96} width={68} height={22} rx={5} className={line} />
      <Bar x={142} y={104} width={36} />
      <Tap x={186} y={115} />
    </Screen>
  );
}

/** The buttons Cancel, Login and Register, in KOReader's order. */
function SignIn() {
  return (
    <Screen>
      <rect x={26} y={22} width={168} height={26} rx={5} className={line} />
      <text x={36} y={40} className="fill-ink text-sm">
        @
      </text>
      <Bar x={56} y={32} width={80} />
      <rect x={26} y={56} width={168} height={26} rx={5} className={line} />
      {[0, 1, 2, 3, 4, 5, 6].map((dot) => (
        <circle
          key={dot}
          cx={40 + dot * 13}
          cy={69}
          r={4}
          className="fill-control"
        />
      ))}
      <rect x={26} y={96} width={50} height={24} rx={5} className={line} />
      <Bar x={36} y={105} width={30} />
      <rect
        x={84}
        y={96}
        width={50}
        height={24}
        rx={5}
        className="fill-accent"
      />
      <Bar x={94} y={105} width={30} className="fill-on-accent" />
      <Tap x={132} y={119} />
      <rect
        x={142}
        y={96}
        width={52}
        height={24}
        rx={5}
        strokeDasharray="4 3"
        className={line}
      />
      <path
        d="M158 100l20 16M178 100l-20 16"
        className="stroke-[3] stroke-danger"
      />
    </Screen>
  );
}

function AutoSync() {
  return (
    <Screen>
      <rect x={28} y={30} width={24} height={24} rx={4} className={marked} />
      <path
        d="M33 42l5 6 10-12"
        className="fill-none stroke-[3] stroke-accent"
      />
      <Bar x={64} y={39} width={110} />
      <rect x={26} y={78} width={168} height={34} rx={5} className={marked} />
      <Bar x={44} y={92} width={104} className="fill-accent" />
      <Tap x={174} y={102} />
    </Screen>
  );
}

/** How to point KOReader at this server, in four drawn steps. */
export function KoreaderSetup({
  ref,
  hidden,
  email,
  needs,
}: {
  ref: Ref<HTMLDivElement>;
  hidden: boolean;
  email: string;
  /** What is missing before the steps work. */
  needs: "syncNeedsFirst" | "syncNeedsNew" | null;
}) {
  const { t } = useTranslation("account");
  const steps = [
    {
      key: "syncStep1" as const,
      screen: <ToolsMenu entry={t("syncMenuEntry")} />,
    },
    { key: "syncStep2" as const, screen: <ServerAddress /> },
    { key: "syncStep3" as const, screen: <SignIn /> },
    { key: "syncStep4" as const, screen: <AutoSync /> },
  ];

  return (
    <div
      ref={ref}
      id={koreaderSetupId}
      hidden={hidden}
      tabIndex={-1}
      className="flex flex-col gap-3 border-border border-t pt-4"
    >
      {needs && <p className="font-semibold text-sm">{t(needs)}</p>}
      <ol className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {steps.map(({ key, screen }, index) => (
          <li key={key} className="flex flex-col gap-2">
            {screen}
            <p className="text-sm">
              <span className="font-semibold">{index + 1}. </span>
              <Trans
                t={t}
                i18nKey={key}
                values={{ email }}
                components={{ b: <b /> }}
              />
            </p>
          </li>
        ))}
      </ol>
      <p className="text-ink-muted text-sm">{t("syncDone")}</p>
    </div>
  );
}
