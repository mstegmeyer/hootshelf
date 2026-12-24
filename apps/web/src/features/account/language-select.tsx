import { useTranslation } from "react-i18next";
import { Select } from "../../components/ui/select";
import { type Language, languages } from "../../i18n";

const automatic = "auto";

export function LanguageSelect({
  label,
  value,
  onChange,
  disabled,
}: {
  label: string;
  /** Null follows the browser. */
  value: Language | null;
  onChange: (language: Language | null) => void;
  disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <Select
      aria-label={label}
      value={value ?? automatic}
      disabled={disabled}
      onChange={(event) =>
        onChange(
          event.target.value === automatic
            ? null
            : (event.target.value as Language),
        )
      }
      className="max-w-full self-start"
    >
      <option value={automatic}>{t("account.languageAuto")}</option>
      {Object.entries(languages).map(([code, name]) => (
        <option key={code} value={code} lang={code}>
          {name}
        </option>
      ))}
    </Select>
  );
}
