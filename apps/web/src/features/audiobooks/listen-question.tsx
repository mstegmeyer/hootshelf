import { useTranslation } from "react-i18next";
import {
  TrackingQuestion,
  type TrackingQuestionProps,
} from "../reading/tracking-question";

/** Asked before the first play of a book that is not being read. */
export function ListenQuestion(props: TrackingQuestionProps) {
  const { t } = useTranslation("audiobooks");
  return (
    <TrackingQuestion
      {...props}
      texts={{
        start: {
          title: t("player.question.start"),
          text: t("player.question.startText"),
          action: t("player.startListening"),
        },
        again: {
          title: t("player.question.again"),
          text: t("player.question.againText"),
          action: t("player.listenAgain"),
        },
        pickUp: {
          title: t("player.question.pickUp"),
          text: t("player.question.startText"),
          action: t("player.pickUp"),
        },
        looking: t("player.justLooking"),
      }}
    />
  );
}
