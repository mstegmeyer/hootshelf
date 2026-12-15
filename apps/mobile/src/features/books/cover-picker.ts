import {
  type ImagePickerOptions,
  type ImagePickerResult,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { Alert, Linking } from "react-native";
import { showActionMenu } from "../shell/action-menu";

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
    Alert.alert(
      t(
        process.env.EXPO_OS === "android"
          ? "form.cameraDeniedAndroid"
          : "form.cameraDenied",
      ),
      undefined,
      [
        { text: t("common:form.cancel"), style: "cancel" },
        { text: t("scan:openSettings"), onPress: () => Linking.openSettings() },
      ],
    );
    return null;
  };

  return () =>
    new Promise<string | null>((resolve) => {
      const pick = (choose: () => Promise<string | null>) => () =>
        choose().then(resolve, () => {
          Alert.alert(t("common:errors.generic"));
          resolve(null);
        });
      showActionMenu({
        title: t("form.cover"),
        actions: [
          {
            label: t("form.coverFromPhotos"),
            onPress: pick(() => launchImageLibraryAsync(options).then(chosen)),
          },
          { label: t("form.coverFromCamera"), onPress: pick(fromCamera) },
        ],
        cancel: t("common:form.cancel"),
        onCancel: () => resolve(null),
      });
    });
}
