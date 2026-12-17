import * as ImagePicker from "expo-image-picker";
import * as FileSystem from "expo-file-system/legacy";

/**
 * Server `validateMediaDataUrl(..., "image", 4_500_000)` allows up to 4.5M chars.
 * Enforce a safe mobile ceiling slightly below it so uploads never hit 413/400.
 */
export const MAX_IMAGE_DATA_URL_CHARS = 4_200_000;

export type PickPhotoResult =
  | {
      status: "picked";
      dataUrl: string;
      width: number;
      height: number;
      approxBytes: number;
    }
  | { status: "cancelled" }
  | { status: "denied"; canAskAgain: boolean }
  | { status: "too_large" }
  | { status: "error"; message: string };

function normalizeMimeType(raw?: string | null): string {
  const lower = (raw || "").toLowerCase();
  if (lower === "image/png") return "image/png";
  if (lower === "image/webp") return "image/webp";
  // HEIC / HEIF / unknown are transcoded to JPEG by expo-image-picker when quality < 1
  return "image/jpeg";
}

async function assetToNormalizedResult(
  asset: ImagePicker.ImagePickerAsset
): Promise<PickPhotoResult> {
  let b64 = asset.base64 || "";
  if (!b64 && asset.uri) {
    try {
      b64 = await FileSystem.readAsStringAsync(asset.uri, {
        encoding: FileSystem.EncodingType.Base64,
      });
    } catch {
      return {
        status: "error",
        message: "Could not read the selected image from device storage.",
      };
    }
  }

  if (!b64) {
    return {
      status: "error",
      message: "Selected image data was empty.",
    };
  }

  const mime = normalizeMimeType(asset.mimeType);
  const dataUrl = `data:${mime};base64,${b64}`;

  // Never send local file:// or content:// URIs as remote payload
  if (!dataUrl.startsWith("data:image/")) {
    return {
      status: "error",
      message: "Unsupported image format.",
    };
  }

  if (dataUrl.length > MAX_IMAGE_DATA_URL_CHARS) {
    return { status: "too_large" };
  }

  return {
    status: "picked",
    dataUrl,
    width: asset.width || 0,
    height: asset.height || 0,
    approxBytes: Math.round((b64.length * 3) / 4),
  };
}

/**
 * Picks or captures a single photo with minimal permissions, stripped EXIF
 * metadata (`exif: false`), upright orientation applied natively by
 * expo-image-picker, and verified payload size under server limits.
 * Never logs base64 contents.
 */
export async function pickNormalizedPhoto(
  source: "camera" | "gallery"
): Promise<PickPhotoResult> {
  try {
    if (source === "camera") {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (perm.status !== "granted") {
        return { status: "denied", canAskAgain: Boolean(perm.canAskAgain) };
      }
      const res = await ImagePicker.launchCameraAsync({
        mediaTypes: ["images"],
        allowsEditing: false,
        quality: 0.58,
        base64: true,
        exif: false,
      });
      if (res.canceled || !res.assets?.[0]) {
        return { status: "cancelled" };
      }
      return assetToNormalizedResult(res.assets[0]);
    }

    const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (perm.status !== "granted") {
      return { status: "denied", canAskAgain: Boolean(perm.canAskAgain) };
    }
    const res = await ImagePicker.launchImageLibraryAsync({
      mediaTypes: ["images"],
      allowsEditing: false,
      quality: 0.58,
      base64: true,
      exif: false,
    });
    if (res.canceled || !res.assets?.[0]) {
      return { status: "cancelled" };
    }
    return assetToNormalizedResult(res.assets[0]);
  } catch (err) {
    return {
      status: "error",
      message:
        err instanceof Error ? err.message : "Could not open photo picker.",
    };
  }
}

/**
 * Recovers any pending camera/gallery result if Android destroyed and
 * recreated MainActivity while the external camera app was open.
 */
export async function recoverPendingPhotoResult(): Promise<PickPhotoResult | null> {
  try {
    if (typeof ImagePicker.getPendingResultAsync !== "function") {
      return null;
    }
    const pending = await ImagePicker.getPendingResultAsync();
    if (!pending) return null;
    if ("canceled" in pending && !pending.canceled && pending.assets?.[0]) {
      return assetToNormalizedResult(pending.assets[0]);
    }
    return null;
  } catch {
    return null;
  }
}
