# WorkManager creates the worker by its class name.
-keep class expo.modules.backgrounddownload.DownloadWorker { public <init>(...); }
# WorkManager's Room database is created through its generated class's
# constructor, which R8's full mode removes unless it is named.
-keep class * extends androidx.room.RoomDatabase { <init>(); }
