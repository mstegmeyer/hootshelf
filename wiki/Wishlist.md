# Wishlist

Your wishlist is the books you want to read but do not have. It is on the
Reading page, and "Add a book" beside "Wishlist" puts one on it. While adding a
book, choose "Reading list only"; see [Adding books](Adding-Books.md).

On your own page under People, drag a wish to another place, or move it from
its menu. The others and the visitors of your link see the same order.

## Buying a book

A book on your wishlist links to a page on hootshelf.com with links to several
bookshops; purchases through some of them earn the developer a commission.
`BUY_LINK=off` removes the link (see [Configuration](Configuration.md)).

## Sharing your wishlist

"Share the list" on your own page under People has a switch, "Open to anyone
with the link". Switched on, it gives you a link to your wishlist that works
without signing in. Send it to whoever wants to give you a book. Beside it you
see the page behind the link as others do, without what they have taken.

A visitor sees your name and, for each book, the cover, title, authors and,
unless `BUY_LINK=off`, the buy link. Nothing else about your household. The
page asks search engines not to list it.

![A shared wishlist as a visitor sees it, with one book the visitor is getting](images/wishlist.webp)

With "I'll get this one", a visitor marks a book, so that nobody buys it twice.
Everybody else then sees it as taken. No name is asked for, and anybody with the
link can make a book available again. You are told that books can be taken, but
never which ones: Hootshelf leaves it out for you, also when you open your own
link signed in. Opened signed out, the link shows you what anybody sees.

"Make a new link" ends the old one, and switching the link off ends sharing. The
web app offers "Undo" for ten seconds, and the link works until they are over.
Taken books stay taken.

In the phone apps, a switch opens and closes the link, and "Undo" takes the
closing back for ten seconds. "Make a new link" and "Send as text" are behind
"…". Below, you see the list as a visitor does, without anything about what is
taken.

The link works only where your server can be reached. For people outside your
home network, it has to be reachable from the internet, for example through a
[reverse proxy](Reverse-Proxy.md). If it is not, "Copy as text" ("Send as text"
in the apps) gives you the list to paste into a message.

An admin can turn these links off for the whole household, in the web app under
**Settings → Household**, under "Wishlist links". Links already sent then stop
working, and sharing offers only the list as text. Turned on again, the
same links work again, and taken books are still taken.

## Wishlists in the household

Household members need no link: the Household page has a "Wishlists" view with
the others' wishlists, where they can mark books too, also while links are
turned off. In the phone apps, each member's wishlist is on their page under
**People**, and your own is there too. The marks are the same as on the shared page.
