import { useTranslation } from "react-i18next";
import { useToast } from "../../components/ui/toast";
import { useErrorMessage } from "../../lib/use-error-message";

/** For an "Undo" in a message, which is gone once pressed: a failure says so. */
export function useToastUndo() {
  const { t } = useTranslation("common");
  const toast = useToast();
  const errorMessage = useErrorMessage();

  return (undo: () => Promise<unknown>) => {
    const run = () =>
      void undo().catch((error: Error) =>
        toast({
          message: errorMessage(error),
          tone: "error",
          actions: [{ label: t("errors.retry"), onClick: run }],
        }),
      );
    run();
  };
}
