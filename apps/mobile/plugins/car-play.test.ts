import type { InfoPlist } from "expo/config-plugins";
import { describe, expect, test } from "vitest";
import { addCarPlayScene } from "./car-play.ts";

const scenes = (plist: InfoPlist) => {
  addCarPlayScene(plist);
  return plist.UIApplicationSceneManifest;
};

describe("CarPlay's scene", () => {
  test("joins the scenes the app already has", () => {
    const phone = [{ UISceneConfigurationName: "Mine" }];
    expect(
      scenes({
        UIApplicationSceneManifest: {
          UISceneConfigurations: {
            UIWindowSceneSessionRoleApplication: phone,
          },
        },
      }),
    ).toMatchObject({
      UIApplicationSupportsMultipleScenes: true,
      UISceneConfigurations: {
        UIWindowSceneSessionRoleApplication: phone,
        CPTemplateApplicationSceneSessionRoleApplication: [
          { UISceneDelegateClassName: "HootshelfCarPlaySceneDelegate" },
        ],
      },
    });
  });

  test("brings the phone's scene where there is none", () => {
    expect(scenes({})).toHaveProperty(
      "UISceneConfigurations.UIWindowSceneSessionRoleApplication.0.UISceneDelegateClassName",
      "$(PRODUCT_MODULE_NAME).SceneDelegate",
    );
  });
});
