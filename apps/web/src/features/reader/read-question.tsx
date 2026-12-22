import { useTranslation } from "react-i18next";
import {
  TrackingQuestion,
  type TrackingQuestionProps,
} from "../reading/tracking-question";

/** Asked before opening an e-book whose status is not currently "reading". */
export function ReadQuestion(props: TrackingQuestionProps) {
  const { t } = useTranslation(["reader", "reading"]);
  return (
    <TrackingQuestion
      {...props}
      texts={{
        start: {
          title: t("question.start"),
          text: t("question.startText"),
          action: t("startReading"),
        },
        again: {
          title: t("question.again"),
          text: t("question.againText"),
          action: t("readAgain"),
        },
        pickUp: {
          title: t("question.pickUp"),
          text: t("question.startText"),
          action: t("reading:abandoned.pickUp"),
        },
        looking: t("justLooking"),
      }}
    />
  );
}
