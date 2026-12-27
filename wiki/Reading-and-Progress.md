# Reading and progress

Each person keeps their own reading: want to read, reading, read or abandoned,
with progress by page or by listening time. Books you read but do not own
count too. The Reading page shows what you are reading now, your reading list
and your wishlist.

"Add a book" beside "Currently reading" adds a book you start today, and beside
"Wishlist" one you want but do not have. To import your reading history, see
[Importing](Importing.md).

![The Reading page with the current books, the reading list and the wishlist](images/reading.webp)

<p>
  <img src="images/app-ios-reading.webp" width="32%" alt="The Reading page in the iPhone app">
  <img src="images/app-android-progress.webp" width="32%" alt="Logging reading progress in the Android app">
</p>

Reading an e-book in Hootshelf or listening to an audiobook logs your progress
by itself; see [Reading e-books](Reading-E-books.md) and
[Listening](Listening.md).

Your progress is the latest entry: the one on the last day, and on that day
the one furthest into the book. "Update progress" holds the entries of the
current read-through under "Logged so far". To correct a wrong one, remove it
there and log the right one. Removing the last page of a finished book makes it a book you are
reading again.

When you have finished a book, you can rate it with one to five stars and add a
note. Everyone in the household sees both. The pencil next to the stars opens
your note and the days you started and finished; either day can be unknown.

Finished too early? **Not finished yet** puts the book back to Reading. In the
web app it is in the "···" menu of the Reading card, in the phone apps below the
statuses when you tap **Status**. It removes the finish date, your rating and
your note, and asks first when there is a rating or a note to lose.

## The Household page

With two or more people in the household, the Household page shows what
everyone is reading now, and what was started, finished, abandoned and added
lately. The phone apps have it under **More**.

## Buying a book

A book on your wishlist links to a page on hootshelf.com with links to several
bookshops; purchases through some of them earn the developer a commission.
`BUY_LINK=off` removes the link (see [Configuration](Configuration.md)).

## Sharing your wishlist

"Share wishlist" on the Reading page creates a link to your wishlist that works
without signing in. Send it to whoever wants to give you a book.

A visitor sees your name and, for each book, the cover, title, authors and,
unless `BUY_LINK=off`, the buy link. Nothing else about your household. The
page asks search engines not to list it.

![A shared wishlist as a visitor sees it, with one book the visitor is getting](images/wishlist.webp)

With "I'll get this one", a visitor marks a book, so that nobody buys it twice.
Everybody else then sees it as taken. No name is asked for, and anybody with the
link can make a book available again. You are told that books can be taken, but
never which ones: Hootshelf leaves it out for you, also when you open your own
link signed in. Opened signed out, the link shows you what anybody sees.

"Make a new link" ends the old one, and "Switch off link" ends sharing. Taken
books stay taken.

The link works only where your server can be reached. For people outside your
home network, it has to be reachable from the internet, for example through a
[reverse proxy](Reverse-Proxy.md). If it is not, "Copy as text" ("Send as text"
in the apps) gives you the list to paste into a message.

An admin can turn these links off for the whole household, in the web app under
**Settings → Users**, under "Wishlist links". Links already sent then stop
working, and "Share wishlist" offers only the list as text. Turned on again, the
same links work again, and taken books are still taken.

Household members need no link: the Household page has a "Wishlists" view with
the others' wishlists, where they can mark books too, also while links are
turned off. The marks are the same as on the shared page.
