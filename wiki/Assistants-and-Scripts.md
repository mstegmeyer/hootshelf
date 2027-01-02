# Assistants and scripts

An AI assistant can use your library for you: ask it where a book stands, tell
it that you lent one out, or let it note the page you reached. A script of your
own can do the same. Both sign in with an API key and act as you.

## Creating a key

1. Open **Settings → Devices** in the web app and choose **An assistant or a
   script**.
2. Choose **Read only** or **Read and change**, enter a name, such as
   `Claude`, and choose **Make a key**.
3. Copy the key, or the command for Claude Code. The key is shown only once.

**Revoke** a key under **Connected** to end its access at once, which cannot be undone. A key keeps
working after you change your password or an admin resets it, unless **Also
revoke app passwords and API keys** is turned on there (see
[Household members](Household-Members.md#changing-your-password)). Admins do not
see your keys, so revoke a key you no longer use or that others may have seen.

## Claude Code

After you have made the key, copy the **Command for Claude Code** and run it in a
terminal; it holds the key. Later the page no longer shows it, so put your key
and your server's address into it yourself:

```sh
claude mcp add --transport http hootshelf https://books.example.net/mcp --header "Authorization: Bearer <your key>"
```

Claude Code then knows the library only in the folder where you ran the command.
To have it in all your projects, add `-s user` to the command.

## claude.ai

These steps come from the documentation of claude.ai and have not been tried
with Hootshelf yet.

Add a custom connector with the **MCP address**, shown with a new key (your
server's address followed by `/mcp`), and give it
the request header `authorization` with the value `Bearer hoot_...`, where
`hoot_...` is your key.

claude.ai connects from Anthropic's servers, so the address has to be public and
use HTTPS (see [Reverse proxy](Reverse-Proxy.md)). On the Team and Enterprise
plans, all members share the key of a connector: everyone would act as you.

## What an assistant can do

For example, ask it:

- "Do we have Momo, and where is it?"
- "Add the book with ISBN 9783522202107 to the shelf in the study."
- "I lent Momo to Ben today."
- "Who has books of ours, and which are overdue?"
- "I'm on page 212."
- "I finished it yesterday, four stars."
- "Add the audiobook in my Downloads folder to Momo."
- "Save our e-book of Momo to my desktop."
- "The year of Momo is wrong, it came out in 1973."
- "Use the picture on my desktop as the cover of Momo."
- "Which of our books have no cover, and which covers are tiny or wrong?"
- "Is there a better cover for Momo?"

It searches the library and the book catalogues, adds books you own, borrow or
want, records loans and returns, and keeps your own reading: status, progress,
rating and note. It can look at the covers, list the series and genres you have,
and find the books that miss a cover or an ISBN.

It can also correct a book's details for the whole household: title, subtitle,
authors, narrators, description, year, pages, language, genre, series, ISBNs and
how the book is sorted. It changes them at once and tells you the old values, so
that it can put them back. As cover it takes one that the book catalogues have,
which it can look at and compare first, or a picture from your computer.

It cannot remove books, files or covers, replace a file, change the length of an
audiobook, move a copy to another place or create places. An audiobook it adds
replaces the book's length with its own. It never reaches accounts, the admin
settings or the links to shared wishlists.

It comes back to you with a question when Hootshelf already has the book or a
copy like it, when nobody is known by the name you gave, when several copies or
loans could be meant, when no open loan of the book fits what you said, when a
new cover would replace one, and when a change would remove a rating, a note or the day
you finished. Correcting a last page logged by mistake takes the finishing back,
and the assistant tells you so; your rating and note show again once you finish
the book.

With a **Read only** key it changes nothing: it can look things up and save
files to your computer.

## E-books and audiobooks

An assistant that can run commands on your computer, such as Claude Code, can
send e-books and audiobooks to the library, as a new book or to one you have, and
save them to your computer again. A chat app such as claude.ai cannot do that;
use the web app there.

- To send files, it needs the program curl, 7.87 or newer, on that computer.
  Current macOS and Debian 12 or newer have it; Ubuntu 22.04 has an older one.
- If your server is reached over HTTPS, `BASE_URL` has to be set to its public
  address, or sending and saving files fails (see
  [Reverse proxy](Reverse-Proxy.md)).
- A book that has an EPUB, a PDF or an audiobook keeps it. You can replace it in
  the web app.
- A new audiobook gets [the details in its files](Audiobooks.md#details-from-the-files),
  as in the web app. If they name a series the library does not have, the series
  is created, and the assistant tells you so.
- An audiobook of which only some files arrived counts as complete. Check its
  number of tracks and its length when the assistant is done.
- To send or save a file, the assistant gets a pass instead of your key. It works
  for one hour, and only for that one file or audiobook. A picture for a cover is
  sent the same way.
- The file goes straight between your computer and your server, not to the
  assistant's company, unless the assistant opens it itself.

## Undoing its mistakes

Check what an assistant did, and correct it in the web app:

- **A book added by mistake:** on its page, **Remove from library** in the "…"
  menu. For a borrowed book, use **Delete this entry** in the "…" menu of the
  loan instead, and for one that
  is only on your reading list, **Clear status** (below). If it was also added as
  being read, **Clear status** too.
- **A file added by mistake:** on the book's page, **Remove this file** (for an
  e-book) or **Remove this audiobook** in the "…" menu of the file. If it was the
  book's only copy or file, the book leaves the library. What the file filled in
  at a book stays: replace a cover with the pencil on it, and correct narrators,
  pages and length under **Edit details**.
- **A copy too many, or in the wrong place:** the "…" menu of the copy has
  **Remove this copy**; press the copy's place to move it.
- **A wrong ISBN or other detail:** **Edit details** on the book's page. The
  assistant's answer names the old values.
- **A series added by mistake:** once no book is left in it, filter the library by
  it and delete it beside its name.
- **A wrong cover:** the pencil on the cover. The picture that was there before is
  gone.
- **A loan:** on **People**, change the due day and the note in its row; the
  "…" menu has the rest, with **Delete this entry**. For a return recorded by
  mistake, delete it under **Everything that came back** and record the loan
  again. A borrowed book may leave Hootshelf with its loan; add it again with
  **Add a book you borrowed**.
- **A person added by mistake:** delete them on their page under **People**,
  once no loan names them.
- **Progress:** **Update progress** on the book's page, in the web app the pencil
  above the bar, lists what was logged, and you can remove an entry there. On a
  book marked as read, take that back first (next point).
- **A book marked as read:** **Not finished yet** in the menu of the status
  button on the book's page. Change a rating or note under
  **Rating, note, format and dates**.
- **Another wrong status:** **Clear status** in the same menu. For ten seconds,
  **Undo** at the top of the page brings it back with everything that belongs to it.

## What the assistant's company sees

What an assistant reads goes to the company that runs it: titles, notes and
covers, loans with people's names, and the reading of the person whose key it is.

Descriptions and other texts from book catalogues are written by strangers and
could mislead an assistant into doing something you did not ask for. A **Read
only** key is enough for an assistant that only answers questions.

## Using a key in a script

A script sends the key with each request:

```sh
curl -H "Authorization: Bearer hoot_..." "https://books.example.net/api/v1/books?q=momo"
```

The API is described at `/api/v1/openapi.json` on your server, such as
`https://books.example.net/api/v1/openapi.json`. A **Read only** key can only
read. A **Read and change** key can also add and change, but deletes nothing
except your own progress entries.
