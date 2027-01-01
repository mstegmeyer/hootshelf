import {
  type ImagePickerOptions,
  type ImagePickerResult,
  launchCameraAsync,
  launchImageLibraryAsync,
  requestCameraPermissionsAsync,
  UIImagePickerPreferredAssetRepresentationMode,
} from "expo-image-picker";
import { useTranslation } from "react-i18next";
import { Linking } from "react-native";
import { showSnackbar } from "../shell/snackbar.tsx";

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

// Android's release build shortens the names that Expo makes its error codes
// from, so only the message tells that there is no camera app to open.
const isCameraMissing = (error: unknown) =>
  error instanceof Error &&
  error.message.includes("Failed to resolve activity");

/**
 * A picture from the camera or the photos; each resolves to the file address
 * of the image, or null.
 */
export function useCoverSources() {
  const { t } = useTranslation(["books", "common", "scan"]);

  const takePhoto = async () => {
    const { granted } = await requestCameraPermissionsAsync();
    if (granted) return chosen(await launchCameraAsync(options));
    showSnackbar({
      message: t(
        process.env.EXPO_OS === "android"
          ? "form.cameraDeniedAndroid"
          : "form.cameraDenied",
      ),
      action: {
        label: t("scan:openSettings"),
        onPress: () => void Linking.openSettings(),
      },
      tone: "error",
    });
    return null;
  };

  const guarded = (choose: () => Promise<string | null>) => () =>
    choose().catch((error: unknown) => {
      showSnackbar({
        message: t(
          isCameraMissing(error)
            ? "form.cameraMissing"
            : "common:errors.generic",
        ),
        tone: "error",
      });
      return null;
    });

  return {
    fromCamera: guarded(takePhoto),
    fromPhotos: guarded(() => launchImageLibraryAsync(options).then(chosen)),
  };
}
