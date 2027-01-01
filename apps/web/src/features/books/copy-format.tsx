import { useTranslation } from "react-i18next";
import { Pill } from "../../components/ui/pill";

export const copyFormats = ["paperback", "hardcover", "other"] as const;

/** The format as the API takes it: null for "Not specified". */
export const copyFormat = (value: string) =>
  copyFormats.find((f) => f === value) ?? null;

/**
 * "Format" of a copy; pressing the chosen one again leaves it not specified,
 * the empty value.
 */
export function CopyFormatPills({
  value,
  onChange,
}: {
  value: string;
  onChange: (format: string) => void;
}) {
  const { t } = useTranslation("books");
  return (
    <fieldset className="min-w-0">
      <legend className="mb-2 font-semibold text-[13px] leading-[18px]">
        {t("copies.format")}
      </legend>
      <div className="flex flex-wrap gap-2">
        {copyFormats.map((f) => (
          <Pill
            key={f}
            pressed={value === f}
            onClick={(event) => {
              onChange(value === f ? "" : f);
              // A choice is input to the form around it.
              event.currentTarget.dispatchEvent(
                new Event("input", { bubbles: true }),
              );
            }}
          >
            {t(`copies.formats.${f}`)}
          </Pill>
        ))}
      </div>
    </fieldset>
  );
}

export type CopyFormat = (typeof copyFormats)[number];
