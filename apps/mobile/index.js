import "expo-router/entry";
import "./src/i18n.ts";
import { startCarBridge } from "./src/features/car/car-bridge.ts";

// Start before any Expo Router screen mounts so cold CarPlay and Android Auto
// launches populate the browse tree and answer playback commands immediately.
startCarBridge();
