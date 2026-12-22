import type { AndroidConfig } from "expo/config-plugins";

/** A manifest with or without the application and its MainActivity. */
export const manifest = (application: boolean, activity = true) =>
  ({
    manifest: {
      $: { "xmlns:android": "http://schemas.android.com/apk/res/android" },
      application: application
        ? [
            {
              $: { "android:name": ".MainApplication" },
              activity: activity
                ? [
                    {
                      $: {
                        "android:name": ".MainActivity",
                        "android:screenOrientation": "portrait",
                      },
                    },
                  ]
                : [],
            },
          ]
        : [],
    },
  }) as unknown as AndroidConfig.Manifest.AndroidManifest;

export const mainActivity = `class MainActivity : ReactActivity() {
  override fun onCreate(savedInstanceState: Bundle?) {
    super.onCreate(null)
  }
}
`;
