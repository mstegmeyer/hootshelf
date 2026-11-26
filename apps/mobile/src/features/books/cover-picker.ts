import {
  type ImagePickerOptions,
  type ImagePickerResult,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from "expo-image-picker";
import { useTranslation } from "react-i18next";
import {
  // biome-ignore lint/correctness/useReactNativePlatformComponents: the app is iOS only until the plan's Android phase, which settles the platform differences
  ActionSheetIOS,
  Alert,
  Linking,
} from "react-native";

const options: ImagePickerOptions = {
  mediaTypes: ["images"],
  quality: 1,
  // The phone's photos are often HEIC, which the server cannot read; this
  // hands them over as JPEG.
  preferredAssetRepresentationMode:
    UIImagePickerPreferredAssetRepresentationMode.Compatible,
};

const chosen = (result: ImagePickerResult) =>
  result.canceled ? null : (result.assets[0]?.uri ?? null);

/**
 * Asks in the system's action sheet for a picture from the photos or the
 * camera; resolves to the file address of the image, or null.
 */
export function useChooseCover() {
  const { t } = useTranslation(["books", "common", "scan"]);

  const fromCamera = async () => {
    const { granted } = await requestCameraPermissionsAsync();
    if (granted) return chosen(await launchCameraAsync(options));
    Alert.alert(t("form.cameraDenied"), undefined, [
      { text: t("common:form.cancel"), style: "cancel" },
      { text: t("scan:openSettings"), onPress: () => Linking.openSettings() },
    ]);
    return null;
  };

  return () =>
    new Promise<string | null>((resolve) => {
      ActionSheetIOS.showActionSheetWithOptions(
        {
          title: t("form.cover"),
          options: [
            t("form.coverFromPhotos"),
            t("form.coverFromCamera"),
            t("common:form.cancel"),
          ],
          cancelButtonIndex: 2,
        },
        (index) => {
          const pick =
            index === 0
              ? launchImageLibraryAsync(options).then(chosen)
              : index === 1
                ? fromCamera()
                : Promise.resolve(null);
          pick.then(resolve, () => {
            Alert.alert(t("common:errors.generic"));
            resolve(null);
          });
        },
      );
    });
}
