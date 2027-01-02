# Household members

The first person to open a new instance creates the admin account. After that
there is no public sign-up: an admin adds everyone else under
**Settings → Household** ("Add someone"): enter a name and an e-mail address. A
password is made for them, or you choose it yourself, and the page shows the
sign-in details to send them once. The password is not kept anywhere, and each
person can change it under **Settings → You** in the web app, or behind their
picture on **Today** in the phone apps.

Everything in the library is shared by the household: books, copies, places
and loans. Reading status, progress and statistics are kept per person, but they
are not private: everyone in the household can see what you read, your ratings
and notes, and your statistics.

## What only admins can do

In the web app, admins also find, under **Settings**, the tabs **Household**
(which has the switch for whether people without an account can open wishlists,
see [Sharing your wishlist](Wishlist.md#sharing-your-wishlist)) and
**Catalogues** (see
[Book catalogues and covers](Book-Catalogues-and-Covers.md)), and on the
**Files** tab how files are named (see
[Files and folders](Files-and-Folders.md)) and the import of
[e-books](E-books.md#importing-many-e-books-at-once) and
[audiobooks](Audiobooks.md#importing-many-audiobooks-at-once) from the server's
folders. The phone apps have **Household** behind your picture on **Today**.
There, and in the browser under **Household**, an admin can

- add a user (in the phone apps a name and an e-mail address are enough, a
  password is made unless you choose one),
- reset a user's password (that person is signed out on all devices; their
  [app passwords](E-readers-and-OPDS.md) and
  [API keys](Assistants-and-Scripts.md) keep working unless you turn on **Also
  revoke app passwords and API keys**),
- make a member an admin, or remove the admin role (the last admin stays one),
- in the browser, choose the language new users start with (everyone can change
  their own, see [Appearance and languages](Appearance-and-Languages.md)),
- remove a user: they can no longer sign in, and their account is deleted with
  reading history, stars, notes, bookmarks and wishlist. The books in the
  library, places and loans stay.

## Deleting an account

Your Hootshelf account exists only on your household's server, so the developer
of the app can neither see nor delete it. To have it deleted, ask the person who
manages your library: an admin opens **Settings → Household** in the browser, or
your picture on **Today → Household** in the app, chooses you and removes you.
That deletes your account and your reading history at once. The books in the
library stay, since they belong to the household.

Whoever runs the server deletes everything, all accounts included, by removing the
server and its data.

## Changing your password

Changing your password signs you out on your other devices. Your
[app passwords](E-readers-and-OPDS.md) and [API keys](Assistants-and-Scripts.md)
keep working, so that e-readers, scripts and assistants stay connected. If
someone else may have had access to your account, turn on **Also revoke app
passwords and API keys**: all of yours then stop working, and you create new
ones for what you still use.

## Forgotten passwords

An admin resets a forgotten password under **Settings → Household**. When no admin can sign
in any more, whoever runs the server can set a new password there. In the
folder of your `docker-compose.yml`:

```sh
docker compose exec hootshelf reset-password mara@example.com
```

It prints a new password, shown only this once, and signs that person out on
all devices. Sign in with it and change it under **Settings → You**. This works for every
account, not only for admins, and changes nothing else about it.

The person's app passwords and API keys keep working, and the command says how
many there are. To revoke them all with the new password, add `--revoke-keys`:

```sh
docker compose exec hootshelf reset-password mara@example.com --revoke-keys
```

If no account has the address, nothing is changed and the command lists the
addresses that exist.

While the server is stopped, use `docker compose run --rm hootshelf` in place
of `docker compose exec hootshelf`.
