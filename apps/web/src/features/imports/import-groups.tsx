import { type ReactNode, useId, useState } from "react";
import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";

type Part = { count: number; title: string };

/**
 * An import before it starts, in its groups: what is ready, what needs a
 * decision, what cannot be read and what is there already. A group without
 * rows is not there.
 */
export function ImportGroups({
  ready,
  decisions,
  here,
  problems,
  button,
}: {
  ready: Part & { strip: ReactNode; rows: ReactNode };
  decisions: Part & { rows: ReactNode };
  here: Part & { rows: ReactNode };
  problems: Part & { rows: ReactNode; again: ReactNode };
  button: ReactNode;
}) {
  const { t } = useTranslation("imports");
  return (
    <div className="flex flex-col gap-6">
      {ready.count > 0 && (
        <GroupSection title={ready.title} tag={t("nothingToDo")}>
          {(id) => (
            <Unfolding
              controls={id}
              closed={ready.strip}
              show={t("showList")}
              hide={t("hideList")}
              rows={ready.rows}
            />
          )}
        </GroupSection>
      )}
      {decisions.count > 0 && (
        <GroupSection title={decisions.title} tag={t("yourTurn")}>
          {(id) => <Rows id={id}>{decisions.rows}</Rows>}
        </GroupSection>
      )}
      {problems.count > 0 && (
        <GroupSection title={problems.title}>
          {(id) => (
            <>
              <Rows id={id}>{problems.rows}</Rows>
              {problems.again && <div>{problems.again}</div>}
            </>
          )}
        </GroupSection>
      )}
      {here.count > 0 && (
        <GroupSection title={here.title}>
          {(id) => (
            <Unfolding
              controls={id}
              show={t("showList")}
              hide={t("hideList")}
              rows={here.rows}
            />
          )}
        </GroupSection>
      )}
      {button}
    </div>
  );
}

function GroupSection({
  title,
  tag,
  children,
}: {
  title: string;
  tag?: string;
  children: (listId: string) => ReactNode;
}) {
  const id = useId();
  return (
    <section aria-labelledby={`${id}-title`} className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3
          id={`${id}-title`}
          data-group
          tabIndex={-1}
          className="font-serif text-xl"
        >
          {title}
        </h3>
        {tag && <span className="text-ink-muted text-sm">{tag}</span>}
      </div>
      {children(id)}
    </section>
  );
}

function Rows({ id, children }: { id: string; children: ReactNode }) {
  return (
    <ul
      id={id}
      className="overflow-hidden rounded-xl border border-border bg-surface"
    >
      {children}
    </ul>
  );
}

function Unfolding({
  controls,
  closed,
  show,
  hide,
  rows,
}: {
  controls: string;
  /** What stands there while the list is folded. */
  closed?: ReactNode;
  show: string;
  hide: string;
  rows: ReactNode;
}) {
  const [isOpen, setOpen] = useState(false);
  return (
    <>
      {!isOpen && closed}
      <div>
        <Button
          variant="ghost"
          size="small"
          aria-expanded={isOpen}
          aria-controls={isOpen ? controls : undefined}
          onClick={() => setOpen(!isOpen)}
        >
          {isOpen ? hide : show}
        </Button>
      </div>
      {isOpen && <Rows id={controls}>{rows}</Rows>}
    </>
  );
}
