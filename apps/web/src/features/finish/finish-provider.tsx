import {
  createContext,
  type ReactNode,
  useContext,
  useMemo,
  useState,
} from "react";
import { FinishMoment, type Moment } from "./finish-moment";

type Moments = {
  /** The book was just finished. */
  open(moment: Moment & Required<Pick<Moment, "finished">>): void;
  /** A book finished earlier, without the goal and what comes next. */
  edit(moment: Pick<Moment, "book" | "readingId">): void;
};

const MomentContext = createContext<Moments | null>(null);

export function useFinishMoment() {
  const moments = useContext(MomentContext);
  if (!moments) throw new Error("useFinishMoment needs a FinishProvider");
  return moments;
}

/** Holds the one window of a finished book, which outlives the page below. */
export function FinishProvider({ children }: { children: ReactNode }) {
  const [moment, setMoment] = useState<Moment>();
  const moments = useMemo<Moments>(
    () => ({ open: setMoment, edit: setMoment }),
    [],
  );
  return (
    <MomentContext value={moments}>
      {children}
      {moment && (
        <FinishMoment
          key={moment.readingId}
          moment={moment}
          onClose={() => setMoment(undefined)}
          onReopen={(draft) => setMoment({ ...moment, draft })}
        />
      )}
    </MomentContext>
  );
}
