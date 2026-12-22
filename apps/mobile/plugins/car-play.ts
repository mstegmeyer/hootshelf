import {
  type ConfigPlugin,
  type InfoPlist,
  withEntitlementsPlist,
  withInfoPlist,
} from "expo/config-plugins";

export function addCarPlayScene(infoPlist: InfoPlist) {
  const existing =
    (infoPlist.UIApplicationSceneManifest as
      | Record<string, unknown>
      | undefined) ?? {};
  const configs =
    (existing.UISceneConfigurations as Record<string, unknown> | undefined) ??
    {};
  (infoPlist as Record<string, unknown>).UIApplicationSceneManifest = {
    ...existing,
    UIApplicationSupportsMultipleScenes: true,
    UISceneConfigurations: {
      UIWindowSceneSessionRoleApplication:
        configs.UIWindowSceneSessionRoleApplication ?? [
          {
            UISceneConfigurationName: "Default Configuration",
            UISceneDelegateClassName: "$(PRODUCT_MODULE_NAME).SceneDelegate",
          },
        ],
      ...configs,
      CPTemplateApplicationSceneSessionRoleApplication: [
        {
          UISceneClassName: "CPTemplateApplicationScene",
          UISceneConfigurationName: "CarPlay Configuration",
          UISceneDelegateClassName: "HootshelfCarPlaySceneDelegate",
        },
      ],
    },
  };
}

/**
 * Adds the CarPlay audio scene and entitlement: iOS creates a
 * `CPTemplateApplicationScene` handled by `HootshelfCarPlaySceneDelegate` in
 * `modules/car-audio` alongside the phone's `SceneDelegate`. Devices and
 * TestFlight need Apple's approval of the entitlement for the bundle id;
 * Xcode's CarPlay Simulator works without it.
 */
export const withCarPlay: ConfigPlugin = (config) => {
  config = withEntitlementsPlist(config, (config) => {
    config.modResults["com.apple.developer.carplay-audio"] = true;
    return config;
  });
  return withInfoPlist(config, (config) => {
    addCarPlayScene(config.modResults);
    return config;
  });
};
