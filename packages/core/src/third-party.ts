/** A licence and the software under it, as `pnpm third-party` writes them. */
export type Notice = {
  license: string;
  /** Not open source: there are only terms, at the packages' `url`. */
  closed?: boolean;
  text?: string;
  packages: readonly { name: string; url: string }[];
};

export type Software = Omit<Notice, "packages"> & { name: string; url: string };

/** Every piece of software with its licence, by name. */
export const softwareOf = (notices: readonly Notice[]): Software[] =>
  notices
    .flatMap(({ packages, ...notice }) =>
      packages.map((it) => ({ ...it, ...notice })),
    )
    .sort(
      (a, b) =>
        a.name.localeCompare(b.name, "en") ||
        a.license.localeCompare(b.license, "en"),
    );

/**
 * A licence's text without the line breaks of its 80 columns, which would tear
 * the lines on a narrow screen. Paragraphs, lists and tables keep theirs.
 */
export const withoutLineBreaks = (text: string) =>
  text.replace(
    /(?<=[^\n]{50})[ \t]*\r?\n[ \t]*(?!copyright (?:\(c\)|©|\d)|\([a-z\d]{1,3}\))(?=[a-z"“'(])/gi,
    " ",
  );
