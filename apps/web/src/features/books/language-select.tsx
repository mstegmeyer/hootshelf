import { findOptions, languageOptions, mostUsed } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { type RefObject, useRef, useState } from "react";
import { useTranslation } from "react-i18next";
import { PickList } from "../../components/ui/pick-list";
import { PickerField } from "../../components/ui/picker";
import { useFormat } from "../../lib/format";
import { languagesQuery } from "./queries";

/** The value that stands for "Other…", which asks for any code. */
export const otherLanguage = "other";

type Props = {
  /** A language code, empty for none, or `otherLanguage`. */
  value: string;
  /** The book's own language, which is listed even if no other book has it. */
  own: string | null | undefined;
  onChange: (value: string) => void;
};

export function LanguageSelect({
  className,
  codeField,
  ...props
}: Props & {
  className?: string;
  /** The field for any code, which takes the focus after "Other…". */
  codeField: RefObject<HTMLInputElement | null>;
}) {
  const { t } = useTranslation("books");
  const format = useFormat();
  const { value } = props;
  const choseOther = useRef(false);
  return (
    <PickerField
      label={t("form.language")}
      className={className}
      closeFocus={() => (choseOther.current ? codeField.current : null)}
      value={
        value === ""
          ? t("form.languageNone")
          : value === otherLanguage
            ? t("form.languageOther")
            : (format.language(value) ?? value)
      }
    >
      {(close) => (
        <LanguageList
          {...props}
          onChange={(next) => {
            choseOther.current = next === otherLanguage;
            props.onChange(next);
            close();
          }}
        />
      )}
    </PickerField>
  );
}

export function LanguageList({ value, own, onChange }: Props) {
  const { t, i18n } = useTranslation(["books", "common"]);
  const format = useFormat();
  const { data: counted = [] } = useQuery(languagesQuery);
  const [search, setSearch] = useState("");
  const searching = search.trim() !== "";
  const options = languageOptions(
    [...counted.map((language) => language.code), ...(own ? [own] : [])],
    format.language,
    i18n.resolvedLanguage,
  );
  const item = (code: string, label: string, group = "all") => ({
    key: `${group}-${code}`,
    label,
    selected: code === value && group === "all",
    choose: () => onChange(code),
  });
  const used = mostUsed(
    counted.map(({ code, bookCount }) => ({ code, count: bookCount })),
  );
  const found = findOptions(options, search);

  return (
    <PickList
      label={t("form.language")}
      search={{
        label: t("form.languageFind"),
        value: search,
        onChange: setSearch,
      }}
      groups={[
        ...(searching
          ? [{ items: found.map((o) => item(o.code, o.label)) }]
          : [
              ...(used.length > 0
                ? [
                    {
                      heading: t("common:mostUsed"),
                      items: used.map((o) =>
                        item(o.code, format.language(o.code) ?? o.code, "used"),
                      ),
                    },
                  ]
                : []),
              {
                heading: t("form.languageAll"),
                items: [
                  item("", t("form.languageNone")),
                  ...options.map((o) => item(o.code, o.label)),
                ],
              },
            ]),
        { items: [item(otherLanguage, t("form.languageOther"))] },
      ]}
      empty={
        searching && found.length === 0
          ? t("form.languageNoneFound")
          : undefined
      }
    />
  );
}
