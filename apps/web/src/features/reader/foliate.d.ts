declare module "foliate-js/view.js" {
  export {};
}

declare module "foliate-js/search.js" {
  export function searchMatcher(
    textWalker: unknown,
    options: { matchCase?: boolean; matchDiacritics?: boolean },
  ): (doc: Document, query: string) => Iterable<{ range: Range }>;
}

declare module "foliate-js/text-walker.js" {
  export const textWalker: unknown;
}
