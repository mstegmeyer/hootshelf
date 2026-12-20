# Keep Android Auto service, artwork provider, and Expo module for R8 release builds.
-keep class expo.modules.caraudio.CarAudioService { public <init>(); }
-keep class expo.modules.caraudio.CarArtworkProvider { public <init>(); }
-keep class expo.modules.caraudio.CarAudioModule { public <init>(...); }
