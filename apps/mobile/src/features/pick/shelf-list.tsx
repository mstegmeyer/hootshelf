import { router } from "expo-router";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PlaceTree } from "../locations/place-tree.tsx";
import type { PickRequest } from "../shell/picker-handover.ts";
import { PickFrame } from "./pick-frame.tsx";

/** The places of a shelf check, for where a book stands. */
export function ShelfList({
  request,
  answer,
}: {
  request: PickRequest & { kind: "shelf" };
  /** Runs `deliver` unless the opener is gone. */
  answer: (deliver: () => void) => void;
}) {
  const { t } = useTranslation("locations");
  const [search, setSearch] = useState("");
  return (
    <PickFrame
      title={request.title}
      subtitle={request.subtitle}
      findLabel={t("find")}
      onSearch={setSearch}
    >
      <PlaceTree
        places={request.places}
        value={undefined}
        search={search}
        unfolded
        onChoose={(id) => {
          answer(() => request.onPick(id));
          router.back();
        }}
      />
    </PickFrame>
  );
}
