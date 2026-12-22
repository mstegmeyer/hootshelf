import {
  AndroidConfig,
  type ConfigPlugin,
  withAndroidManifest,
  withMainActivity,
} from "expo/config-plugins";

export function addShareFilter(
  manifest: AndroidConfig.Manifest.AndroidManifest,
) {
  const activity = AndroidConfig.Manifest.getMainActivityOrThrow(manifest);
  const filters = activity["intent-filter"] ?? [];
  const hasSend = filters.some((filter) =>
    filter.action?.some(
      (action) => action.$["android:name"] === "android.intent.action.SEND",
    ),
  );
  if (!hasSend) {
    filters.push({
      action: [{ $: { "android:name": "android.intent.action.SEND" } }],
      category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
      data: [{ $: { "android:mimeType": "text/plain" } }],
    });
    activity["intent-filter"] = filters;
  }
}

export function handleShareIntents(contents: string, language: string) {
  if (language !== "kt") {
    throw new Error(`MainActivity is ${language}, not Kotlin.`);
  }
  if (contents.includes("convertShareIntent")) return contents;
  const onCreateCall = /^( *)super\.onCreate\([^)]*\)\n/m;
  if (!onCreateCall.test(contents)) {
    throw new Error("MainActivity has no super.onCreate call to patch.");
  }
  const classEnd = contents.lastIndexOf("}");
  if (classEnd === -1) throw new Error("MainActivity has no closing brace.");
  const shareMethods = `
  private fun convertShareIntent(source: android.content.Intent?): android.content.Intent? {
    if (source?.action != android.content.Intent.ACTION_SEND) return null
    if (source.type?.startsWith("text/") != true) return null
    val text = source.getStringExtra(android.content.Intent.EXTRA_TEXT)?.take(2000)
    val title = source.getStringExtra(android.content.Intent.EXTRA_SUBJECT)?.take(500)
    if (text.isNullOrBlank() && title.isNullOrBlank()) return null
    val builder = android.net.Uri.Builder().scheme("hootshelf").authority("share")
    if (!text.isNullOrBlank()) builder.appendQueryParameter("text", text)
    if (!title.isNullOrBlank()) builder.appendQueryParameter("title", title)
    return android.content.Intent(android.content.Intent.ACTION_VIEW, builder.build())
  }

  override fun onNewIntent(intent: android.content.Intent) {
    val converted = convertShareIntent(intent) ?: intent
    setIntent(converted)
    super.onNewIntent(converted)
  }
`;
  const patched = `${contents.slice(0, classEnd)}${shareMethods}${contents.slice(classEnd)}`;
  return patched.replace(
    onCreateCall,
    (call, indent) =>
      `${indent}convertShareIntent(intent)?.let { setIntent(it) }\n${call}`,
  );
}

/**
 * Registers Hootshelf as an Android share target for plain text and URLs and
 * turns incoming `ACTION_SEND` intents into `hootshelf://share` links for
 * Expo Router.
 */
export const withShareTargetAndroid: ConfigPlugin = (config) => {
  config = withAndroidManifest(config, (config) => {
    addShareFilter(config.modResults);
    return config;
  });
  return withMainActivity(config, (config) => {
    const { language, contents } = config.modResults;
    config.modResults.contents = handleShareIntents(contents, language);
    return config;
  });
};
