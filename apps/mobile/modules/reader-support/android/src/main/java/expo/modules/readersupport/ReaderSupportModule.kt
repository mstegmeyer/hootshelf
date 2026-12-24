package expo.modules.readersupport

import android.content.Intent
import android.content.res.Configuration
import android.content.res.Resources
import android.net.Uri
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class ReaderSupportModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("ReaderSupport")

    // The system's setting, not the activity's: the app holds its own configuration light.
    AsyncFunction("deviceAppearance") {
      val night = Resources.getSystem().configuration.uiMode and Configuration.UI_MODE_NIGHT_MASK
      if (night == Configuration.UI_MODE_NIGHT_YES) "dark" else "light"
    }

    // React Native's share sheet takes no files on Android.
    AsyncFunction("shareFile") { uri: String, mimeType: String ->
      val send = Intent(Intent.ACTION_SEND)
        .setType(mimeType)
        .putExtra(Intent.EXTRA_STREAM, Uri.parse(uri))
        .addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
      appContext.throwingActivity.startActivity(Intent.createChooser(send, null))
    }
  }
}
