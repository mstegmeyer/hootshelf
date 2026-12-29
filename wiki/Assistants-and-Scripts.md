# Assistants and scripts

An AI assistant can use your library for you: ask it where a book stands, tell
it that you lent one out, or let it note the page you reached. A script of your
own can do the same. Both sign in with an API key and act as you.

## Creating a key

1. Open **Settings → Apps & e-readers** in the web app and find **Assistants and
   scripts**.
2. Enter a name, such as `Claude`, choose **Read and write** or **Read only**,
   and choose **Create**.
3. Copy the key. It is shown only once.

**Revoke** a key to end its access. A key keeps working after you change your
password or an admin resets it, and admins do not see your keys, so revoke a key
you no longer use or that others may have seen.

## Claude Code

Under **Connect an assistant**, copy the **Command for Claude Code** and run it
in a terminal. Right after you have created a key, the command holds it.
Otherwise, replace `<your key>` with your key.

Claude Code then knows the library only in the folder where you ran the command.
To have it in all your projects, add `-s user` to the command.

## claude.ai

These steps come from the documentation of claude.ai and have not been tried
with Hootshelf yet.

Add a custom connector with the **MCP address** shown in Hootshelf, and give it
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

It searches the library and the book catalogues, adds books you own, borrow or
want, records loans and returns, and keeps your own reading: status, progress,
rating and note.

It cannot remove books or files, move a copy to another place or create places,
and of a book's details it only adds an ISBN or a missing page count. It never
reaches accounts, the admin settings or the links to shared wishlists.

It comes back to you with a question when Hootshelf already has the book or a
copy like it, when nobody is known by the name you gave, when several copies or
loans could be meant, when no open loan of the book fits what you said, and when
a change would remove a rating or a note. Correcting a last page logged by
mistake takes the finishing back, and the assistant tells you so.

With a **Read only** key it can look things up and change nothing.

## Undoing its mistakes

Check what an assistant did, and correct it in the web app:

- **A book added by mistake:** on its page, **Remove from library…**. For a
  borrowed book, use **Delete loan** on the Loans page instead, and for one that
  is only on your reading list, **Clear status** (below). If it was also added as
  being read, **Clear status** too.
- **A copy too many, or in the wrong place:** the "…" menu of the copy has
  **Remove this copy** and **Move to another place**.
- **A wrong ISBN or other detail:** **Edit details** on the book's page.
- **A loan:** on the Loans page, the "…" menu of the loan has **Edit loan** and
  **Delete loan**. For a return recorded by mistake, delete it under **Returned
  loans** and record the loan again. A borrowed book may leave Hootshelf with
  its loan; add it again with **Add a borrowed book**.
- **A person added by mistake:** delete them under **People** on the Loans page,
  once no loan names them.
- **Progress:** **Update progress** on the book's page lists what was logged,
  and you can remove an entry there. On a book marked as read, take that back
  first (next point).
- **A book marked as read:** **Not finished yet** in the "…" menu of the
  **Reading** card. Change a rating or note under **Rating, note and dates**.
- **Another wrong status:** **Clear status** in the same menu. Where more than
  the status would go, it lists that first.

## What the assistant's company sees

What an assistant reads goes to the company that runs it: titles and notes,
loans with people's names, and the reading of the person whose key it is.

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
read. A **Read and write** key can also add and change, but deletes nothing
except your own progress entries.
