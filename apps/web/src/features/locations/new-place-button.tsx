import { useTranslation } from "react-i18next";
import { Button } from "../../components/ui/button";
import { cn } from "../../lib/cn";
import { AddLocationDialog } from "./add-location-dialog";

/**
 * "New place…" beside a location select: adds a location without leaving the
 * dialog the select is in, and hands its id on to be chosen.
 */
export function NewPlaceButton({
  onCreated,
  disabled,
  className,
}: {
  onCreated: (id: string) => void;
  disabled?: boolean;
  className?: string;
}) {
  const { t } = useTranslation("locations");
  return (
    <AddLocationDialog
      trigger={
        <Button
          variant="ghost"
          disabled={disabled}
          className={cn(
            "shrink-0 px-3 text-accent hover:text-accent-hover",
            className,
          )}
        >
          {t("newPlace")}
        </Button>
      }
      onCreated={onCreated}
    />
  );
}
