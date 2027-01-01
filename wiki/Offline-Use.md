# Offline use

The phone apps keep a copy of the whole library on the device, so you can
browse and search it without a connection. These changes work offline too. They
wait on the device and are sent once the server can be reached again:

- your reading status, progress (also removing a wrong entry), ratings, notes
  and how you read a book, and your reading goal,
- the order of the books you want to read,
- lending a book, marking it as returned and editing a loan,
- bookmarks, highlights and their notes, and sharing a highlight,
- how audiobooks play ([Listening](Listening.md#settings)),
- removing a book from the library,
- [checking a shelf](Checking-a-Shelf.md) and moving books to another place from
  there.

A book you scan offline waits on the scanner's pile and under "Scans to add" if
it is not in your library. Everything else needs the server.

If somebody adds a copy or a file to a book, or replaces its file, before your
removal is sent, the book stays in the library, and the app tells you.

A change the server refuses is listed under "Not sent" with what you entered,
such as a rating or a note. You can copy it there before you discard the
change.

One list, **Activity**, holds these changes, the scans to add and the downloads
that are running. While it has something, it stands at the top of **You**.

## Downloads

E-books and audiobooks you download stay on the device, to read or listen
without a connection. The file of each book you are reading downloads by
itself, on Wi-Fi only unless you turn on "Download on mobile data"; downloads
you start yourself use any connection. Downloads go on while the app is in
the background or the phone is locked; on Android a notification shows how far
one is. **This phone**, behind your picture on **Today**, lists what is on the
device under **Kept for the way** and removes it.

An audiobook that is not on the device plays from the server and is downloaded
meanwhile, under the same Wi-Fi rule, also when you removed its download
before (see [Listening](Listening.md)). It stays until you remove it, also
after you finish the book. An e-book is always downloaded before it opens.

The [text to read along](Transcripts.md#reading-along) comes with a downloaded
audiobook. Searching for a line needs the server.
