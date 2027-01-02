type Made = { id: string; createdAt: number };

/**
 * Of the copies and files an adding made, those that can still be taken back.
 * `kept` when a copy stays, because somebody has lent it since.
 */
export function takeBackParts(
  added: { copyIds: string[]; files: Made[] },
  book: { copies: { id: string; loan?: unknown }[]; files: Made[] },
) {
  const copies = book.copies.filter(({ id }) => added.copyIds.includes(id));
  const copyIds = copies.filter((copy) => !copy.loan).map(({ id }) => id);
  const files = added.files.filter((made) =>
    book.files.some(
      (file) => file.id === made.id && file.createdAt === made.createdAt,
    ),
  );
  return { copyIds, files, kept: copyIds.length < copies.length };
}
