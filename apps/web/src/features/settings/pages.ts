import {
  ArrowDownUp,
  FolderTree,
  Globe,
  Headphones,
  type LucideIcon,
  PackageOpen,
  Smartphone,
  Tags,
  UserRound,
  Users,
} from "lucide-react";

/** The list of settings pages; their texts are `pages.<key>` in the locales. */
export const settingsGroups = [
  {
    key: "you",
    pages: [
      { key: "account", to: "/settings/account", icon: UserRound },
      { key: "apps", to: "/settings/apps", icon: Smartphone },
      { key: "listening", to: "/settings/listening", icon: Headphones },
      { key: "importExport", to: "/settings/import-export", icon: ArrowDownUp },
    ],
  },
  {
    key: "household",
    pages: [
      { key: "users", to: "/settings/users", icon: Users, adminOnly: true },
      { key: "genres", to: "/settings/genres", icon: Tags },
      {
        key: "catalogues",
        to: "/settings/catalogues",
        icon: Globe,
        adminOnly: true,
      },
      {
        key: "files",
        to: "/settings/files",
        icon: FolderTree,
        adminOnly: true,
      },
    ],
  },
  {
    key: "about",
    pages: [
      { key: "openSource", to: "/settings/open-source", icon: PackageOpen },
    ],
  },
] as const satisfies {
  key: string;
  pages: {
    key: string;
    to: string;
    icon: LucideIcon;
    /** The page's route turns others away; here they do not see it. */
    adminOnly?: true;
  }[];
}[];
