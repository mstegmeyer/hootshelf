package expo.modules.readersupport

import android.content.res.Configuration
import android.content.res.Resources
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
  }
}
