import { useCameraPermissions } from "expo-camera";
import { useEffect, useRef } from "react";
import { type CameraStep, cameraStep } from "../../data/camera-access.ts";

/**
 * The camera permission for a scanner screen. The system dialog is shown once
 * per opening of the screen; after a denial, `request` asks again for as long
 * as the system allows it.
 */
export function useCameraAccess(): { step: CameraStep; request: () => void } {
  const [permission, requestPermission] = useCameraPermissions();
  const step = cameraStep(permission);
  const asked = useRef(false);

  useEffect(() => {
    if (step !== "ask" || asked.current) return;
    asked.current = true;
    requestPermission();
  }, [step, requestPermission]);

  return { step, request: () => void requestPermission() };
}
