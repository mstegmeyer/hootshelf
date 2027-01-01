import { formatPath } from "@hootshelf/core";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { useTranslation } from "react-i18next";
import { PickerPopup } from "../../components/ui/picker";
import { Pill } from "../../components/ui/pill";
import { readLatest } from "../locations/latest";
import { useCreatePlace } from "../locations/new-place";
import { PlaceList } from "../locations/place-list";
import { locationsQuery } from "../locations/queries";

const chipsShown = 3;

/** Where it goes: the place chosen, the latest as chips, and every other one. */
export function PlaceChooser({
  value,
  onChoose,
}: {
  /** The place's id; empty for none. */
  value: string;
  onChoose: (id: string) => void;
}) {
  const { t } = useTranslation("add");
  const { data: places = [] } = useQuery(locationsQuery);
  const createPlace = useCreatePlace();
  const [open, setOpen] = useState(false);
  // Chips stay where they are while another one of them is chosen.
  const [first] = useState(value);
  const chips = [...new Set([first, value, ...readLatest()])]
    .flatMap((id) => places.find((place) => place.id === id) ?? [])
    .slice(0, chipsShown);
  const choose = (id: string) => {
    onChoose(id);
    setOpen(false);
  };
  const title = t("whose.where", { count: 1 });

  return (
    <fieldset className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 font-semibold text-[13px]">{title}</legend>
      <div className="flex flex-wrap gap-2">
        {chips.map((place) => (
          <Pill
            key={place.id}
            pressed={place.id === value}
            onClick={() => choose(place.id)}
          >
            {formatPath(place.path.slice(-1))}
          </Pill>
        ))}
        <Pill pressed={value === ""} onClick={() => choose("")}>
          {t("whose.without")}
        </Pill>
        <PickerPopup
          title={title}
          open={open}
          onOpenChange={setOpen}
          trigger={<Pill>{t("whose.elsewhere")}</Pill>}
        >
          <PlaceList
            label={title}
            places={places}
            chosen={value}
            none={{ label: t("whose.without") }}
            onCreate={async (name, parentId) =>
              choose(await createPlace(name, parentId))
            }
            onChoose={choose}
          />
        </PickerPopup>
      </div>
    </fieldset>
  );
}
