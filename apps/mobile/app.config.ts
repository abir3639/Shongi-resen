import type { ConfigContext, ExpoConfig } from "expo/config";

type ShongiAppEnv = "development" | "staging" | "production";

function resolveEnv(): ShongiAppEnv {
  const raw = (process.env.EXPO_PUBLIC_SHONGI_ENV || "development")
    .trim()
    .toLowerCase();
  if (raw === "production" || raw === "staging") {
    return raw;
  }
  return "development";
}

export default ({ config }: ConfigContext): ExpoConfig => {
  const appEnv = resolveEnv();
  const isProd = appEnv === "production";
  const isStaging = appEnv === "staging";

  const appName = isProd
    ? "Shongi"
    : isStaging
      ? "Shongi Preview"
      : "Shongi Dev";

  const androidPackage = isProd
    ? "com.shongi.app"
    : isStaging
      ? "com.shongi.app.preview"
      : "com.shongi.app.dev";

  const iosBundleId = androidPackage;
  const apiBaseUrl =
    process.env.EXPO_PUBLIC_SHONGI_API_BASE_URL?.trim() ||
    (isProd || isStaging ? "https://shongi-resen.vercel.app" : "");

  return {
    ...config,
    name: appName,
    slug: "shongi-mobile",
    version: "0.1.0",
    orientation: "default",
    scheme: "shongi",
    userInterfaceStyle: "light",
    newArchEnabled: true,
    icon: "./assets/images/icon.png",
    splash: {
      image: "./assets/images/splash-icon.png",
      resizeMode: "contain",
      backgroundColor: "#FFFFFF",
    },
    ios: {
      supportsTablet: true,
      bundleIdentifier: iosBundleId,
      infoPlist: {
        NSCameraUsageDescription:
          "Shongi uses the camera to scan prescriptions in Osudh Chokh and add family memories.",
        NSPhotoLibraryUsageDescription:
          "Shongi lets you pick prescription photos, health documents, and family photos to share with your family.",
        NSMicrophoneUsageDescription:
          "Shongi uses the microphone so family members can record AponKontho voice reminders and voice notes.",
        NSLocationWhenInUseUsageDescription:
          "Shongi attaches your current location only when you intentionally trigger an Emergency SOS alert.",
        ITSAppUsesNonExemptEncryption: false,
      },
    },
    android: {
      package: androidPackage,
      versionCode: 1,
      adaptiveIcon: {
        foregroundImage: "./assets/images/adaptive-icon.png",
        backgroundColor: "#FF5900",
      },
      edgeToEdgeEnabled: true,
      softwareKeyboardLayoutMode: "resize",
      permissions: [
        "android.permission.CAMERA",
        "android.permission.RECORD_AUDIO",
        "android.permission.ACCESS_FINE_LOCATION",
        "android.permission.ACCESS_COARSE_LOCATION",
        "android.permission.POST_NOTIFICATIONS",
        "android.permission.VIBRATE",
      ],
      intentFilters: [
        {
          action: "VIEW",
          autoVerify: isProd,
          data: [
            { scheme: "shongi" },
            { scheme: "https", host: "shongi-resen.vercel.app", pathPrefix: "/invite" },
            { scheme: "https", host: "shongi-resen.vercel.app", pathPrefix: "/parent" },
            { scheme: "https", host: "shongi-resen.vercel.app", pathPrefix: "/caregiver" },
            { scheme: "https", host: "shongi.app", pathPrefix: "/invite" },
            { scheme: "https", host: "shongi.app", pathPrefix: "/parent" },
            { scheme: "https", host: "shongi.app", pathPrefix: "/caregiver" },
          ],
          category: ["BROWSABLE", "DEFAULT"],
        },
      ],
    },
    plugins: [
      "expo-router",
      "expo-secure-store",
      "expo-sqlite",
      [
        "expo-font",
        {
          fonts: ["./assets/fonts/NotoSansBengali-Regular.ttf"],
        },
      ],
      [
        "expo-notifications",
        {
          icon: "./assets/images/notification-icon.png",
          color: "#FF5900",
        },
      ],
      [
        "expo-image-picker",
        {
          photosPermission:
            "Shongi lets you choose prescription photos, health documents, and family photos.",
          cameraPermission:
            "Shongi uses your camera for Osudh Chokh prescription scanning and family memories.",
        },
      ],
      [
        "expo-location",
        {
          locationWhenInUsePermission:
            "Shongi shares your location only when you intentionally trigger Emergency SOS.",
        },
      ],
      [
        "expo-build-properties",
        {
          android: {
            compileSdkVersion: 35,
            targetSdkVersion: 35,
            minSdkVersion: 24,
            usesCleartextTraffic: !isProd,
          },
          ios: {
            deploymentTarget: "15.1",
          },
        },
      ],
    ],
    experiments: {
      typedRoutes: false,
    },
    extra: {
      shongiEnv: appEnv,
      apiBaseUrl,
      billingPreviewEnabled: false,
      eas: {
        projectId: process.env.EXPO_PUBLIC_EAS_PROJECT_ID || "",
      },
    },
  };
};
