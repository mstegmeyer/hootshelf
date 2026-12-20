package expo.modules.quickactions

import android.content.Context
import android.content.Intent
import android.content.pm.ShortcutInfo
import android.content.pm.ShortcutManager
import android.graphics.drawable.Icon
import android.net.Uri
import android.os.Build
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import expo.modules.kotlin.records.Field
import expo.modules.kotlin.records.Record

class QuickActionSpec : Record {
  @Field val id: String = ""

  @Field val title: String = ""

  @Field val subtitle: String? = null

  @Field val url: String = ""

  @Field val iosSymbol: String = ""

  @Field val androidIcon: String = ""
}

/** Sets Android's dynamic launcher shortcuts, each opening a `hootshelf://` URI. */
class QuickActionsModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("QuickActions")

    Events("action")

    // Android delivers `ACTION_VIEW` intents directly to Expo Router via Linking.
    Function("takeInitialUrl") {
      null as String?
    }

    AsyncFunction("setItems") { items: List<QuickActionSpec> ->
      if (Build.VERSION.SDK_INT < Build.VERSION_CODES.N_MR1) return@AsyncFunction
      val shortcutManager =
        context.getSystemService(ShortcutManager::class.java) ?: return@AsyncFunction
      val shortcuts = items.map { item ->
        val intent = Intent(Intent.ACTION_VIEW, Uri.parse(item.url))
          .setPackage(context.packageName)
        val subtitle = item.subtitle
        val longLabel =
          if (subtitle.isNullOrEmpty()) item.title else "${item.title}: $subtitle"
        val builder = ShortcutInfo.Builder(context, item.id)
          .setShortLabel(item.title)
          .setLongLabel(longLabel)
          .setIntent(intent)
        if (item.androidIcon.isNotEmpty()) {
          val iconRes =
            context.resources.getIdentifier(item.androidIcon, "drawable", context.packageName)
          if (iconRes != 0) {
            builder.setIcon(Icon.createWithResource(context, iconRes))
          }
        }
        builder.build()
      }
      shortcutManager.dynamicShortcuts = shortcuts
    }
  }
}
