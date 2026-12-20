import ExpoModulesCore
import UIKit

struct QuickActionSpec: Record {
  @Field var id: String = ""
  @Field var title: String = ""
  @Field var subtitle: String?
  @Field var url: String = ""
  @Field var iosSymbol: String = ""
  @Field var androidIcon: String = ""
}

public class QuickActionsModule: Module {
  public func definition() -> ModuleDefinition {
    Name("QuickActions")

    Events("action")

    OnStartObserving {
      QuickActionsInbox.shared.onAction = { [weak self] url in
        self?.sendEvent("action", ["url": url])
      }
    }

    OnStopObserving {
      QuickActionsInbox.shared.onAction = nil
    }

    Function("takeInitialUrl") { () -> String? in
      QuickActionsInbox.shared.takePendingUrl()
    }

    AsyncFunction("setItems") { (items: [QuickActionSpec]) in
      UIApplication.shared.shortcutItems = items.map { item in
        let icon = item.iosSymbol.isEmpty
          ? nil
          : UIApplicationShortcutIcon(systemImageName: item.iosSymbol)
        return UIApplicationShortcutItem(
          type: item.id,
          localizedTitle: item.title,
          localizedSubtitle: item.subtitle,
          icon: icon,
          userInfo: ["url": item.url as NSSecureCoding]
        )
      }
    }.runOnQueue(.main)
  }
}
