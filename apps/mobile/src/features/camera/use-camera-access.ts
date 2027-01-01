import { useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { AppState, Linking } from "react-native";
import {
  type CameraStep,
  cameraStep,
  systemAsked,
} from "../../data/camera-access.ts";

/**
 * The camera permission for a scanner screen. The system dialog is shown once
 * per opening of the screen; after a denial, `request` asks again for as long
 * as the system allows it. `openSettings` is for the "denied for good" step:
 * Android may still show its dialog there ("Ask every time"), so it asks first
 * and opens the settings only when the system did not. With `ask` false the
 * dialog waits for `request`, such as on a screen that only offers the camera.
 */
export function useCameraAccess({ ask = true } = {}): {
  step: CameraStep;
  request: () => void;
  openSettings: () => void;
} {
  const [permission, requestPermission, getPermission] = useCameraPermissions();
  const step = cameraStep(permission);
  const asked = useRef(false);

  useEffect(() => {
    if (!ask || step !== "ask" || asked.current) return;
    asked.current = true;
    requestPermission();
  }, [ask, step, requestPermission]);

  useEffect(() => {
    if (process.env.EXPO_OS !== "android") return;
    let previous = AppState.currentState;
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active" && previous !== "active") void getPermission();
      previous = state;
    });
    return () => subscription.remove();
  }, [getPermission]);

  const openSettings = () => {
    if (process.env.EXPO_OS !== "android") {
      void Linking.openSettings();
      return;
    }
    const startedAt = Date.now();
    void requestPermission().then((result) => {
      if (!systemAsked(result, Date.now() - startedAt)) {
        void Linking.openSettings();
      }
    });
  };

  return { step, request: () => void requestPermission(), openSettings };
}
