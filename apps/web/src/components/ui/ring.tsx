import { cn } from "../../lib/cn";

const circles = {
  working: "[stroke-dashoffset:68]",
  done: "motion-safe:animate-ring-close",
  undo: "animate-ring-drain",
};

/**
 * The ring of a button that says how it went: it turns, closes around a check
 * mark, or runs out over `ms`. It takes the colour of the text around it. With
 * reduced motion it keeps turning and running out, since that is all it says.
 */
export function Ring({
  phase,
  ms,
}: {
  phase: keyof typeof circles;
  ms?: number;
}) {
  return (
    <svg
      aria-hidden
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.4}
      strokeLinecap="round"
      strokeLinejoin="round"
      className={cn(
        "size-5 shrink-0 overflow-visible",
        phase === "working" && "animate-ring-turn",
      )}
    >
      <circle
        cx={12}
        cy={12}
        r={10.5}
        pathLength={100}
        strokeDasharray={100}
        transform="rotate(-90 12 12)"
        className={circles[phase]}
        style={ms === undefined ? undefined : { animationDuration: `${ms}ms` }}
      />
      {phase === "done" && (
        <path
          d="M7.5 12.4l3.1 3.1 6-6.6"
          pathLength={20}
          strokeDasharray={20}
          className="motion-safe:animate-ring-check"
        />
      )}
    </svg>
  );
}
