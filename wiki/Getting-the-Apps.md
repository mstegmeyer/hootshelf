# Getting the apps

Hootshelf has a native app for iPhone, iPad and Android phones and tablets. It
keeps a copy of the library on the device, so you can browse it, read and
listen without a connection (see [Offline use](Offline-Use.md)).

## Android

You need Android 7 or later. The app is not on Google Play yet. Download the
APK from the latest [release](https://github.com/mstegmeyer/hootshelf/releases)
on the phone and open it. Android asks once whether the browser may install
apps. A later release installs over the one you have and keeps its data.

## iPhone and iPad

You need iOS or iPadOS 16.4 or later. The app is not in the App Store yet; until
then it is a public beta on TestFlight, Apple's free app for trying betas:

1. Install [TestFlight](https://apps.apple.com/app/testflight/id899247664) from
   the App Store.
2. Open the [invitation to the Hootshelf beta](https://testflight.apple.com/join/jmqJgxcK)
   on your iPhone or iPad, and accept and install it in TestFlight.

Updates come through TestFlight too. You can also build the app yourself, on a
Mac with Xcode; see
[CONTRIBUTING.md](https://github.com/mstegmeyer/hootshelf/blob/main/CONTRIBUTING.md#iphone).

Then [connect it to your server](Connecting-to-Your-Server.md).

## Shortcuts on the app's icon

Touch and hold the app's icon for "Scan a book", "Continue reading" and
"Continue listening". "Continue reading" opens the e-book you read last, when
its file is on the device. "Continue listening" opens the audiobook you heard
last; one that you are listening to now need not be on the device.

## Home-screen widget

The app brings a widget, "Reading now", in a small and a medium size (on iPhone
and iPad from iOS 17). It shows what you are reading or listening to, the book
you were busy with last first: its cover, how far you are (the page, or the time
left of an audiobook) and a progress bar; the medium size shows up to three
books. Tapping an audiobook opens the player. An e-book opens in the reader when
its file is on the device, and any other book opens its page.

Add it as any widget: on iPhone, touch and hold the home screen, tap **Edit**
and **Add Widget**; on Android, touch and hold the home screen and choose
**Widgets**. The widget shows what the app last saw; it updates when the app
syncs and when you close the reader or pause the player. Signing out empties
it.
