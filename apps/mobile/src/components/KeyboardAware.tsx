import React, {
  forwardRef,
  useCallback,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from "react";
import {
  BackHandler,
  Dimensions,
  Keyboard,
  type KeyboardEvent,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
  Platform,
  ScrollView,
  type ScrollViewProps,
  StyleSheet,
  TextInput,
  UIManager,
  findNodeHandle,
} from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

/**
 * Pure single-owner keyboard overlap calculation.
 *
 * - On Android 11-15 with edgeToEdgeEnabled=true, the RN window height often
 *   remains full screen while the IME covers from `keyboardScreenY` downward,
 *   so `windowHeight - keyboardScreenY` equals the exact obscured height.
 * - On classic Android `adjustResize` windows where the OS already shrank
 *   `windowHeight` to `keyboardScreenY`, `windowHeight - keyboardScreenY` is 0,
 *   preventing double-padding automatically.
 * - On iOS, `windowHeight` does not shrink when the keyboard opens, so
 *   `windowHeight - keyboardScreenY` equals the exact keyboard height.
 */
export function computeKeyboardOverlap(
  windowHeight: number,
  keyboardScreenY: number,
  reportedHeight?: number
): number {
  if (!Number.isFinite(windowHeight) || windowHeight <= 0) {
    return Math.max(0, reportedHeight ?? 0);
  }
  if (Number.isFinite(keyboardScreenY) && keyboardScreenY > 0) {
    const overlap = Math.round(windowHeight - keyboardScreenY);
    if (overlap > 0) {
      return overlap;
    }
    // If the OS already resized the window (overlap <= 0), return 0 to avoid
    // double-padding. Only fall back to reportedHeight when screenY is 0.
    return 0;
  }
  return Math.max(0, Math.round(reportedHeight ?? 0));
}

export interface KeyboardOverlapState {
  keyboardVisible: boolean;
  /** Exact height obscured at the bottom of the current window (0 when OS already resized). */
  keyboardOverlap: number;
  /** Raw IME height reported by OS (useful for measuring remaining visible viewport). */
  keyboardHeight: number;
  /** Top Y coordinate of the keyboard in window/screen coordinates. */
  keyboardScreenY: number;
  /** Current window height. */
  windowHeight: number;
}

export function useKeyboardOverlap(options?: {
  interceptBack?: boolean;
}): KeyboardOverlapState {
  const interceptBack = options?.interceptBack ?? true;
  const [windowHeight, setWindowHeight] = useState(
    () => Dimensions.get("window").height
  );
  const [state, setState] = useState<{
    visible: boolean;
    screenY: number;
    height: number;
  }>({
    visible: false,
    screenY: Dimensions.get("window").height,
    height: 0,
  });

  useEffect(() => {
    const dimSub = Dimensions.addEventListener("change", ({ window }) => {
      setWindowHeight(window.height);
    });

    const showEvent =
      Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow";
    const hideEvent =
      Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide";
    const changeEvent =
      Platform.OS === "ios" ? "keyboardWillChangeFrame" : "keyboardDidChangeFrame";

    const handleShow = (e: KeyboardEvent) => {
      const h = e.endCoordinates?.height ?? 0;
      const winH = Dimensions.get("window").height;
      const sy = e.endCoordinates?.screenY ?? Math.max(0, winH - h);
      setWindowHeight(winH);
      setState({
        visible: h > 0,
        screenY: sy,
        height: h,
      });
    };

    const handleHide = () => {
      const winH = Dimensions.get("window").height;
      setWindowHeight(winH);
      setState({
        visible: false,
        screenY: winH,
        height: 0,
      });
    };

    const subShow = Keyboard.addListener(showEvent, handleShow);
    const subHide = Keyboard.addListener(hideEvent, handleHide);
    const subChange = Keyboard.addListener(changeEvent, (e) => {
      const h = e.endCoordinates?.height ?? 0;
      if (h <= 0) {
        handleHide();
      } else {
        handleShow(e);
      }
    });

    return () => {
      dimSub.remove();
      subShow.remove();
      subHide.remove();
      subChange.remove();
    };
  }, []);

  useEffect(() => {
    if (!interceptBack || Platform.OS !== "android" || !state.visible) {
      return;
    }
    const backSub = BackHandler.addEventListener("hardwareBackPress", () => {
      Keyboard.dismiss();
      return true;
    });
    return () => backSub.remove();
  }, [interceptBack, state.visible]);

  const keyboardOverlap = state.visible
    ? computeKeyboardOverlap(windowHeight, state.screenY, state.height)
    : 0;

  return {
    keyboardVisible: state.visible,
    keyboardOverlap,
    keyboardHeight: state.height,
    keyboardScreenY: state.visible ? state.screenY : windowHeight,
    windowHeight,
  };
}

/**
 * Consistent bottom clearance for scrollable tab screens so the final line
 * or button always scrolls completely clear of the floating/docked tab bar
 * and gesture home indicator.
 */
export function useTabBarScrollPadding(extra = 28): number {
  const insets = useSafeAreaInsets();
  return Math.max(36, insets.bottom + extra);
}

export interface KeyboardAwareScrollViewProps extends ScrollViewProps {
  /** Extra breathing room (dp) kept between focused input bottom and keyboard top. */
  extraKeyboardSpace?: number;
  /** Base bottom padding when keyboard is closed. */
  baseBottomPadding?: number;
  /** Whether Android hardware back should dismiss the keyboard first. */
  interceptBack?: boolean;
  /**
   * Set to true when an ancestor container (such as BottomSheetModal) already
   * shifted/shrunk above `keyboardOverlap`, so we keep focus auto-scrolling
   * without adding duplicate bottom padding.
   */
  disableOverlapPadding?: boolean;
}

export interface KeyboardAwareScrollViewHandle {
  scrollTo: (options: { x?: number; y?: number; animated?: boolean }) => void;
  scrollToEnd: (options?: { animated?: boolean }) => void;
  scrollToFocusedInput: () => void;
}

/**
 * Reusable keyboard-safe ScrollView that:
 * 1. Keeps taps interactive (`keyboardShouldPersistTaps="handled"`).
 * 2. Adds exact single-owner bottom inset while the keyboard is open and
 *    restores cleanly with zero blank gap when dismissed.
 * 3. Measures the currently focused TextInput via `measureInWindow` and scrolls
 *    it (including growing multiline inputs) 16-20dp above the keyboard and
 *    suggestion strip.
 */
export const KeyboardAwareScrollView = forwardRef<
  KeyboardAwareScrollViewHandle,
  KeyboardAwareScrollViewProps
>(function KeyboardAwareScrollView(
  {
    children,
    contentContainerStyle,
    extraKeyboardSpace = 20,
    baseBottomPadding,
    interceptBack = true,
    disableOverlapPadding = false,
    onScroll,
    onTouchStart,
    ...rest
  },
  forwardedRef
) {
  const innerRef = useRef<ScrollView>(null);
  const scrollOffsetYRef = useRef(0);
  const { keyboardVisible, keyboardOverlap, keyboardScreenY, windowHeight } =
    useKeyboardOverlap({ interceptBack });

  const scrollToFocusedInput = useCallback(() => {
    const focused = TextInput.State?.currentlyFocusedInput?.() as
      | (unknown & {
          measureInWindow?: (
            cb: (x: number, y: number, width: number, height: number) => void
          ) => void;
        })
      | null
      | undefined;

    if (!focused) return;

    const visibleBottomY =
      keyboardVisible && keyboardScreenY > 0
        ? Math.min(windowHeight, keyboardScreenY)
        : windowHeight;

    const handleMeasured = (_x: number, y: number, _w: number, h: number) => {
      if (!Number.isFinite(y) || !Number.isFinite(h)) return;
      const inputBottomY = y + h + extraKeyboardSpace;
      if (inputBottomY > visibleBottomY) {
        const delta = inputBottomY - visibleBottomY;
        innerRef.current?.scrollTo({
          y: Math.max(0, scrollOffsetYRef.current + delta),
          animated: true,
        });
      } else if (y < 64) {
        const delta = 64 - y;
        innerRef.current?.scrollTo({
          y: Math.max(0, scrollOffsetYRef.current - delta),
          animated: true,
        });
      }
    };

    if (typeof focused.measureInWindow === "function") {
      focused.measureInWindow(handleMeasured);
      return;
    }

    const nodeHandle = findNodeHandle(focused as never);
    if (nodeHandle && UIManager.measureInWindow) {
      UIManager.measureInWindow(nodeHandle, handleMeasured);
    }
  }, [extraKeyboardSpace, keyboardScreenY, keyboardVisible, windowHeight]);

  useImperativeHandle(
    forwardedRef,
    () => ({
      scrollTo: (opts) => innerRef.current?.scrollTo(opts),
      scrollToEnd: (opts) => innerRef.current?.scrollToEnd(opts),
      scrollToFocusedInput,
    }),
    [scrollToFocusedInput]
  );

  useEffect(() => {
    if (!keyboardVisible) return;
    const timer = setTimeout(() => {
      scrollToFocusedInput();
    }, 60);
    return () => clearTimeout(timer);
  }, [keyboardVisible, keyboardScreenY, scrollToFocusedInput]);

  const handleScroll = useCallback(
    (e: NativeSyntheticEvent<NativeScrollEvent>) => {
      scrollOffsetYRef.current = e.nativeEvent.contentOffset.y;
      onScroll?.(e);
    },
    [onScroll]
  );

  const mergedContentStyle = useMemo(() => {
    const flat = StyleSheet.flatten(contentContainerStyle) || {};
    const existingBottom =
      typeof flat.paddingBottom === "number"
        ? flat.paddingBottom
        : typeof flat.paddingVertical === "number"
          ? flat.paddingVertical
          : typeof flat.padding === "number"
            ? flat.padding
            : 0;
    const closedBottom = baseBottomPadding ?? existingBottom;
    const dynamicBottom =
      keyboardVisible && !disableOverlapPadding
        ? Math.max(closedBottom, 16) + keyboardOverlap + extraKeyboardSpace
        : keyboardVisible
          ? Math.max(closedBottom, extraKeyboardSpace)
          : closedBottom;

    return [contentContainerStyle, { paddingBottom: dynamicBottom }];
  }, [
    baseBottomPadding,
    contentContainerStyle,
    disableOverlapPadding,
    extraKeyboardSpace,
    keyboardOverlap,
    keyboardVisible,
  ]);

  return (
    <ScrollView
      ref={innerRef}
      keyboardShouldPersistTaps="handled"
      keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "none"}
      automaticallyAdjustKeyboardInsets={false}
      scrollEventThrottle={16}
      onScroll={handleScroll}
      onTouchStart={onTouchStart}
      contentContainerStyle={mergedContentStyle}
      {...rest}
    >
      {children}
    </ScrollView>
  );
});
