# Listening

On a book's page, tap Listen. The phone apps play it in the background.

An audiobook that is not on the phone starts at once, straight from your
server, over any connection, mobile data included. It is also downloaded, on
Wi-Fi only unless you turn on "Download on mobile data" (see
[Offline use](Offline-Use.md#downloads)), and plays from the phone as soon as
it is there. The download stays on the phone until you remove it. An audiobook
on the phone needs no connection.

If the connection drops, the player plays what it has, then says that it waits
and goes on by itself at the same place. After ten minutes without a sound it
pauses there, and you press Play to go on.

<img src="images/app-ios-player.webp" width="32%" alt="The iPhone app's full player, with the cover, the chapter and the controls">

The full player skips back and forward, changes the speed, lists the chapters
and has a sleep timer. While an audiobook plays, a mini player stays at the
bottom of the screen.

The sleep timer stops the book after 15, 30 or 60 minutes, at the end of the
chapter, or after any time up to two hours that you set yourself: type the
minutes or change them by five. While it runs, the same button shows the time
left, which you can change in the same way, and turns the timer off. On the
phone, the sound fades out over the last ten seconds.

Your place is kept across the browser and your devices: Play on a device you
had paused goes on where you last listened, also when that was on another one.
Your progress is logged as you listen (see
[Reading and progress](Reading-and-Progress.md)).
For adding audiobooks, see [Audiobooks](Audiobooks.md).

## Settings

**Settings → Listening** in the browser and **More → Listening** in the phone
apps hold the speed, how far the skip buttons go back and forward (10, 15, 30,
45 or 60 seconds) and **Go back a little after a pause**. The server keeps them
for each person, so they are the same in the browser and on your phones. What
you change without a connection is sent once there is one.

With going back on, as it is at first, Play starts a little earlier: 5 seconds
after a short pause, 15 after 10 minutes and 30 after a day. It does not after
a pause under 10 seconds or from a place you just jumped to, and it never goes
back past the start of the chapter. What you hear twice does not count twice.
When the player waited for a connection and goes on by itself, it does not go
back either.

**Shake to restart the sleep timer** is only on the phone and off at first.
With it on, shake the phone while the timer runs and its minutes start again;
the phone vibrates briefly. It also works shortly after the timer stopped the
book: the book plays on and the timer starts again. An Android phone listens
for two minutes, a locked iPhone for about half a minute. A timer for the end
of the chapter does not react to shaking.

## Bookmarks

The bookmark button in the full player, or in the browser's player bar, keeps
the moment you are at; tap it again within ten seconds to take it back. Your
bookmarks are listed beside the chapters and on the book's page, and only you
see them. Playing one starts ten seconds before it, and "Back to where you
were" returns you.

## Search in audiobook

When an audiobook has a [transcript](Audiobooks.md#finding-a-line), the player
has **Search in audiobook**. Type a line you remember and choose it: the
audiobook plays from just before it, and "Back to where you were" takes you
back. The phone apps also have it in the audiobook's "…" menu on the book's page
and need a connection to your server for it.

## Read along

With a [transcript](Audiobooks.md#finding-a-line), the player also has **Read
along**. It opens the audiobook's text: above the player on a computer, in place
of the cover on a phone. The line being spoken is marked and the text scrolls
with it, at any speed.

Choose a line to play from there. When you scroll by hand, the text stays where
you put it until you choose **Back to the current line** or move the audiobook to
another place, such as to a line, a chapter or a search result. With the
keyboard, the arrow keys go from line to line and Enter plays one.

A computer wrote the text, so it can contain mistakes. If the transcript is not
finished, the text ends with "Transcribed up to here".

In the phone apps, the screen stays on while you read along, and a downloaded
audiobook has its text without a connection too. With VoiceOver or TalkBack on,
the text does not scroll by itself; **Back to the current line** takes you to
the line being spoken.

## In the car

On Apple CarPlay and Android Auto, Hootshelf shows:

- **Continue**: the audiobook you listened to last.
- **Listening**: the audiobooks of the books you are currently reading.
- **Downloaded**: all audiobooks on your phone, alphabetically.

Audiobooks on your phone play without a connection. The others play from your
server and use mobile data on the way. While the phone has no connection, they
say "Needs a connection". To drive without using mobile data, download the
audiobook before you leave.

Choosing a book starts or resumes it in the phone's player, and your position
and progress are saved and synced just like on the phone. Now Playing shows the
current chapter as the title, with the book title and author below, and the
book's cover; while the player waits for your server, the title says so. Next
and previous skip by chapter (after three seconds, previous restarts the
current chapter). The car controls also have the playback speed and the skip
buttons, which go as far as you [set them](#settings), and the full chapter
list opens as a second level (Chapters / Up Next on CarPlay; Queue and Chapters
under Continue on Android Auto).

### Android Auto and the GitHub APK

Android Auto hides media apps that were not installed from Google Play. If you
install Hootshelf from the GitHub release APK, turn on **Unknown sources** in
Android Auto's developer settings so Hootshelf appears in the car:

1. Open **Settings → Android Auto** on your phone.
2. Tap **Version** 10 times to enable developer mode.
3. Open **Developer settings** and turn on **Unknown sources**.
