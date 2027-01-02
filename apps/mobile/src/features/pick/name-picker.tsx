import { findOptions, mostUsed } from "@hootshelf/core";
import type { ReactNode } from "react";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { ListRow, NoneFound } from "../shell/list-row.tsx";
import { GroupTitle, PickFrame } from "./pick-frame.tsx";

/**
 * One of many names, as a genre or a language: typed at once, or those used
 * most above all of them.
 */
export function NamePicker({
  title,
  findLabel,
  noneFoundLabel,
  allLabel,
  noneLabel,
  options,
  value,
  createLabel,
  onChoose,
  footer,
}: {
  title: string;
  findLabel: string;
  noneFoundLabel: string;
  allLabel: string;
  noneLabel: string;
  /** In the order of their names. */
  options: { value: string; label: string; count: number }[];
  /** "" for none. */
  value: string;
  /** Where a name that is not there may be taken as typed. */
  createLabel?: (name: string) => string;
  onChoose: (value: string) => void;
  footer?: ReactNode;
}) {
  const { t } = useTranslation("common");
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const found = searching ? findOptions(options, search) : [];
  const used = mostUsed(options);
  const typed = search.trim();
  const isNew =
    createLabel !== undefined &&
    searching &&
    !options.some(
      ({ label }) => label.toLocaleLowerCase() === typed.toLocaleLowerCase(),
    );
  const row = (option: { value: string; label: string }) => (
    <ListRow
      key={option.value}
      label={option.label}
      selected={option.value === value}
      onPress={() => onChoose(option.value)}
    />
  );

  return (
    <PickFrame
      typing
      title={title}
      findLabel={findLabel}
      onSearch={setSearch}
      onSubmit={() => {
        const [only, ...others] = found;
        if (only && others.length === 0) onChoose(only.value);
        else if (!only && isNew) onChoose(typed);
      }}
      footer={footer}
    >
      {searching ? (
        <>
          {found.map(row)}
          {isNew && (
            <ListRow
              label={createLabel(typed)}
              selected={false}
              onPress={() => onChoose(typed)}
            />
          )}
          {found.length === 0 && !isNew && (
            <NoneFound>{noneFoundLabel}</NoneFound>
          )}
        </>
      ) : (
        <>
          {used.length > 0 && (
            <>
              <GroupTitle>{t("mostUsed")}</GroupTitle>
              {used.map(row)}
            </>
          )}
          <GroupTitle>{allLabel}</GroupTitle>
          {row({ value: "", label: noneLabel })}
          {options.map(row)}
        </>
      )}
    </PickFrame>
  );
}
