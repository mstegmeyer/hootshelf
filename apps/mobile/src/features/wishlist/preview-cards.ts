type Wish = {
  book: {
    id: string;
    title: string;
    authors: string[];
    thumbnailUrl: string | null;
  };
};

/** Picked field by field, so that nothing else of a wish reaches the preview. */
export const previewCards = (items: Wish[]) =>
  items.map(({ book: { id, title, authors, thumbnailUrl } }) => ({
    id,
    title,
    authors,
    thumbnailUrl,
  }));
