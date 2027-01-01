import { useTranslation } from "react-i18next";
import { cn } from "../../lib/cn";

export function Logo({ large = false }: { large?: boolean }) {
  const { t } = useTranslation();
  return (
    <span className="flex items-center gap-2.5">
      <img src="/favicon.svg" alt="" className={large ? "size-8" : "size-7"} />
      <span
        className={cn(
          "font-semibold font-serif leading-6",
          large ? "text-xl" : "text-lg",
        )}
      >
        {t("appName")}
      </span>
    </span>
  );
}
