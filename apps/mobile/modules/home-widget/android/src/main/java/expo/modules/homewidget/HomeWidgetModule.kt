package expo.modules.homewidget

import android.content.Context
import android.net.Uri
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

/** Hands the home-screen widgets the app's snapshot (`src/features/widget/`). */
class HomeWidgetModule : Module() {
  private val context: Context
    get() = appContext.reactContext?.applicationContext ?: throw Exceptions.ReactContextLost()

  override fun definition() = ModuleDefinition {
    Name("HomeWidget")

    // `covers` maps a file name in the widget's folder to a `file://` URI.
    AsyncFunction("write") { json: String, covers: Map<String, String> ->
      WidgetStore.write(context, json, covers.mapValues { (_, uri) -> Uri.parse(uri).path ?: uri })
      ReadingWidget.updateAll(context)
    }

    AsyncFunction("clear") {
      WidgetStore.clear(context)
      ReadingWidget.updateAll(context)
    }
  }
}
