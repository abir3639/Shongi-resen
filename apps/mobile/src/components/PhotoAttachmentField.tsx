import React, { useEffect, useState } from "react";
import {
  Image,
  Linking,
  Modal,
  Pressable,
  StyleSheet,
  View,
} from "react-native";
import { Ionicons } from "@expo/vector-icons";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import {
  pickNormalizedPhoto,
  recoverPendingPhotoResult,
} from "@/lib/photo-picker";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiButton,
  ShongiCard,
  ShongiText,
} from "./ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export function FullScreenPhotoModal({
  visible,
  imageUri,
  caption,
  onClose,
}: {
  visible: boolean;
  imageUri: string | null;
  caption?: string;
  onClose: () => void;
}) {
  const insets = useSafeAreaInsets();
  const { isBengali } = useA11yTheme();
  if (!imageUri) return null;

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      onRequestClose={onClose}
    >
      <View style={styles.viewerBackdrop}>
        <View
          style={[
            styles.viewerTopBar,
            { paddingTop: Math.max(insets.top, 14) + 8 },
          ]}
        >
          <Pressable
            testID="photo-viewer-close"
            onPress={onClose}
            accessibilityRole="button"
            accessibilityLabel={isBengali ? "ছবি বন্ধ করুন" : "Close photo"}
            style={styles.viewerCloseBtn}
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
            <ShongiText size={15} weight="700" color="#FFFFFF">
              {isBengali ? "বন্ধ করুন" : "Close"}
            </ShongiText>
          </Pressable>
        </View>
        <View style={styles.viewerImageWrap}>
          <Image
            source={{ uri: imageUri }}
            style={styles.viewerImage}
            resizeMode="contain"
          />
        </View>
        {caption ? (
          <View
            style={[
              styles.viewerCaption,
              { paddingBottom: Math.max(insets.bottom, 16) + 8 },
            ]}
          >
            <ShongiText size={16} weight="600" color="#FFFFFF" align="center">
              {caption}
            </ShongiText>
          </View>
        ) : null}
      </View>
    </Modal>
  );
}

/**
 * Reusable photo attachment field offering Camera, Gallery, and Cancel in
 * English & Bengali, showing an oriented thumbnail preview, full-screen viewer,
 * Replace, and Remove while preserving drafts on cancellation or denial.
 */
export function PhotoAttachmentField({
  photoDataUrl,
  onChange,
  buttonLabel,
  testIDPrefix = "photo-field",
  recoverPendingOnMount = false,
}: {
  photoDataUrl: string | null;
  onChange: (nextDataUrl: string | null) => void;
  buttonLabel?: string;
  testIDPrefix?: string;
  recoverPendingOnMount?: boolean;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [viewerOpen, setViewerOpen] = useState(false);
  const [picking, setPicking] = useState(false);
  const [statusError, setStatusError] = useState("");
  const [needsSettings, setNeedsSettings] = useState(false);

  useEffect(() => {
    if (!recoverPendingOnMount) return;
    let active = true;
    recoverPendingPhotoResult()
      .then((pending) => {
        if (active && pending && pending.status === "picked") {
          onChange(pending.dataUrl);
        }
      })
      .catch(() => undefined);
    return () => {
      active = false;
    };
  }, [onChange, recoverPendingOnMount]);

  const handlePick = async (source: "camera" | "gallery") => {
    setSheetOpen(false);
    setPicking(true);
    setStatusError("");
    setNeedsSettings(false);
    try {
      const result = await pickNormalizedPhoto(source);
      if (result.status === "picked") {
        onChange(result.dataUrl);
      } else if (result.status === "denied") {
        setNeedsSettings(!result.canAskAgain);
        setStatusError(
          source === "camera"
            ? isBengali
              ? "ক্যামেরার অনুমতি দেওয়া হয়নি। ফোনের সেটিংস থেকে অনুমতি দিন বা গ্যালারি বেছে নিন।"
              : "Camera permission was not granted. You can enable it in Settings or choose from your gallery."
            : isBengali
              ? "গ্যালারির অনুমতি দেওয়া হয়নি। ফোনের সেটিংস থেকে অনুমতি দিন।"
              : "Photo library permission was not granted. You can enable it in Settings."
        );
      } else if (result.status === "too_large") {
        setStatusError(
          isBengali
            ? "ছবিটি খুব বড় (৩ মেগাবাইটের বেশি)। একটু ছোট ছবি বেছে নিন।"
            : "This photo is too large for upload (over 3 MB). Please choose a smaller photo."
        );
      } else if (result.status === "error") {
        setStatusError(
          isBengali
            ? "ছবিটি পড়া যায়নি। অন্য একটি ছবি দিয়ে চেষ্টা করুন।"
            : result.message || "Could not load the selected photo."
        );
      }
      // On `cancelled`, preserve existing draft silently
    } finally {
      setPicking(false);
    }
  };

  return (
    <View style={{ gap: 8 }}>
      {photoDataUrl ? (
        <View style={styles.previewWrap}>
          <Pressable
            testID={`${testIDPrefix}-preview`}
            onPress={() => setViewerOpen(true)}
            accessibilityRole="button"
            accessibilityLabel={
              isBengali ? "ছবি বড় করে দেখুন" : "View photo full screen"
            }
          >
            <Image
              source={{ uri: photoDataUrl }}
              style={[styles.thumbnail, { borderColor: palette.border }]}
              resizeMode="cover"
            />
            <View style={styles.enlargeBadge}>
              <Ionicons name="expand-outline" size={14} color="#FFFFFF" />
              <ShongiText size={11} weight="700" color="#FFFFFF">
                {isBengali ? "বড় করে দেখুন" : "Tap to enlarge"}
              </ShongiText>
            </View>
          </Pressable>
          <View style={styles.previewActions}>
            <ShongiButton
              testID={`${testIDPrefix}-replace-btn`}
              label={isBengali ? "ছবি বদলান" : "Replace"}
              onPress={() => setSheetOpen(true)}
              loading={picking}
              variant="secondary"
              icon="images-outline"
              style={{ flex: 1 }}
            />
            <ShongiButton
              testID={`${testIDPrefix}-remove-btn`}
              label={isBengali ? "মুছুন" : "Remove"}
              onPress={() => {
                onChange(null);
                setStatusError("");
              }}
              variant="ghost"
              icon="trash-outline"
            />
          </View>
        </View>
      ) : (
        <ShongiButton
          testID={`${testIDPrefix}-pick-btn`}
          label={
            buttonLabel || (isBengali ? "ছবি যোগ করুন" : "Add photo")
          }
          onPress={() => setSheetOpen(true)}
          loading={picking}
          variant="soft"
          icon="camera-outline"
          size="lg"
        />
      )}

      {statusError ? (
        <ShongiCard tone="danger">
          <ShongiText size={13} weight="700" color={palette.sosRed}>
            {statusError}
          </ShongiText>
          {needsSettings ? (
            <ShongiButton
              label={isBengali ? "সেটিংস খুলুন" : "Open Settings"}
              onPress={() => {
                Linking.openSettings().catch(() => undefined);
              }}
              variant="secondary"
              icon="settings-outline"
            />
          ) : null}
        </ShongiCard>
      ) : null}

      <BottomSheetModal
        visible={sheetOpen}
        title={isBengali ? "ছবি কীভাবে যোগ করবেন?" : "Add a photo"}
        onClose={() => setSheetOpen(false)}
      >
        <View style={{ gap: 10 }}>
          <ShongiButton
            testID={`${testIDPrefix}-camera-btn`}
            label={isBengali ? "ক্যামেরা দিয়ে ছবি তুলুন" : "Take photo"}
            onPress={() => void handlePick("camera")}
            variant="primary"
            size="lg"
            icon="camera-outline"
          />
          <ShongiButton
            testID={`${testIDPrefix}-gallery-btn`}
            label={isBengali ? "গ্যালারি থেকে বেছে নিন" : "Choose from gallery"}
            onPress={() => void handlePick("gallery")}
            variant="secondary"
            size="lg"
            icon="images-outline"
          />
          <ShongiButton
            testID={`${testIDPrefix}-cancel-btn`}
            label={isBengali ? "বাতিল" : "Cancel"}
            onPress={() => setSheetOpen(false)}
            variant="ghost"
          />
        </View>
      </BottomSheetModal>

      <FullScreenPhotoModal
        visible={viewerOpen}
        imageUri={photoDataUrl}
        onClose={() => setViewerOpen(false)}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  previewWrap: {
    gap: 8,
  },
  thumbnail: {
    width: "100%",
    height: 196,
    borderRadius: SHONGI_RADII.lg,
    borderWidth: 1,
    backgroundColor: "#F4F4F4",
  },
  enlargeBadge: {
    position: "absolute",
    right: 10,
    bottom: 10,
    flexDirection: "row",
    alignItems: "center",
    gap: 5,
    backgroundColor: "rgba(25, 25, 25, 0.72)",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: SHONGI_RADII.pill,
  },
  previewActions: {
    flexDirection: "row",
    gap: 8,
  },
  viewerBackdrop: {
    flex: 1,
    backgroundColor: "rgba(15, 15, 15, 0.96)",
    justifyContent: "space-between",
  },
  viewerTopBar: {
    paddingHorizontal: SHONGI_SPACING.lg,
    alignItems: "flex-end",
  },
  viewerCloseBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    backgroundColor: "rgba(255,255,255,0.16)",
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: SHONGI_RADII.pill,
  },
  viewerImageWrap: {
    flex: 1,
    justifyContent: "center",
    alignItems: "center",
    paddingHorizontal: 12,
  },
  viewerImage: {
    width: "100%",
    height: "100%",
  },
  viewerCaption: {
    paddingHorizontal: SHONGI_SPACING.xl,
    paddingTop: 12,
  },
});
