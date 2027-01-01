import {
  Folder,
  Globe,
  Headphones,
  Info,
  type LucideIcon,
  TabletSmartphone,
  Tag,
  UserRound,
  Users,
} from "lucide-react";

/** The tabs of the settings; their names are `pages.<key>.title` in the locales. */
export const settingsTabs = [
  { key: "you", to: "/settings/you", icon: UserRound },
  { key: "listening", to: "/settings/listening", icon: Headphones },
  { key: "devices", to: "/settings/devices", icon: TabletSmartphone },
  {
    key: "household",
    to: "/settings/household",
    icon: Users,
    adminOnly: true,
  },
  { key: "genres", to: "/settings/genres", icon: Tag },
  {
    key: "catalogues",
    to: "/settings/catalogues",
    icon: Globe,
    adminOnly: true,
  },
  { key: "files", to: "/settings/files", icon: Folder },
  { key: "about", to: "/settings/about", icon: Info },
] as const satisfies {
  key: string;
  to: string;
  icon: LucideIcon;
  /** The tab's route turns others away; here they do not see it. */
  adminOnly?: true;
}[];

export type SettingsTab = (typeof settingsTabs)[number]["key"];

/** The pages without a tab of their own, and the tab they belong to. */
const subPages: Record<string, SettingsTab> = {
  "/settings/import-ebooks": "files",
  "/settings/import-audiobooks": "files",
  "/settings/reading-import": "files",
  "/settings/open-source": "about",
};

/** Which tab the page at this address belongs to, and whether it is only a part of it. */
export function tabOf(pathname: string) {
  const parent = subPages[pathname];
  return {
    tab: settingsTabs.find(({ key, to }) => key === parent || to === pathname),
    isSubPage: parent !== undefined,
  };
}
