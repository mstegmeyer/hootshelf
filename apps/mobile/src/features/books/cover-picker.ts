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
 * A picture from the camera or the photos; each resolves to the file address
 * of the image, or null.
 */
export function useCoverSources() {
  const { t } = useTranslation(["books", "common", "scan"]);

  const takePhoto = async () => {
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

  const guarded = (choose: () => Promise<string | null>) => () =>
    choose().catch(() => {
      Alert.alert(t("common:errors.generic"));
      return null;
    });

  return {
    fromCamera: guarded(takePhoto),
    fromPhotos: guarded(() => launchImageLibraryAsync(options).then(chosen)),
  };
}
