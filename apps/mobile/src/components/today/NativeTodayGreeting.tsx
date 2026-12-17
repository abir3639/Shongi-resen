import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, TextInput, View } from "react-native";
import Svg, {
  Circle,
  Defs,
  G,
  Line,
  LinearGradient,
  Path,
  RadialGradient,
  Stop,
} from "react-native-svg";
import * as Location from "expo-location";
import { Ionicons } from "@expo/vector-icons";
import { toBanglaDigits } from "@shongi/shared";
import { shongiApi } from "@/lib/api-client";
import { useA11yTheme } from "@/theme/A11yThemeProvider";
import {
  BottomSheetModal,
  ShongiButton,
  ShongiCard,
  ShongiText,
} from "@/components/ShongiUI";
import { SHONGI_RADII, SHONGI_SPACING } from "@/theme/tokens";

export type GreetingPeriod = "morning" | "afternoon" | "evening" | "night";

export interface NativeWeatherState {
  loading: boolean;
  available: boolean;
  city: string;
  temperatureC: number | null;
  condition:
    | "clear"
    | "partly_cloudy"
    | "cloudy"
    | "rain"
    | "storm"
    | "fog"
    | "unknown";
}

const POPULAR_CITIES = [
  { name: "Dhaka", lat: 23.8103, lng: 90.4125 },
  { name: "Chattogram", lat: 22.3569, lng: 91.7832 },
  { name: "Sylhet", lat: 24.8949, lng: 91.8687 },
  { name: "Rajshahi", lat: 24.3745, lng: 88.6042 },
  { name: "Khulna", lat: 22.8456, lng: 89.5403 },
  { name: "London", lat: 51.5072, lng: -0.1276 },
  { name: "New York", lat: 40.7128, lng: -74.006 },
  { name: "Toronto", lat: 43.6532, lng: -79.3832 },
];

function AtmosphericArt({
  period,
  isRain,
}: {
  period: GreetingPeriod;
  isRain: boolean;
}) {
  return (
    <View style={styles.artWrap} accessible={false}>
      <Svg width={104} height={82} viewBox="0 0 116 90">
        <Defs>
          <RadialGradient id="sunHalo" cx="50%" cy="50%" r="50%">
            <Stop offset="0%" stopColor="#FF8A42" stopOpacity="0.45" />
            <Stop offset="100%" stopColor="#FF8A42" stopOpacity="0" />
          </RadialGradient>
          <LinearGradient id="sunCore" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFD280" />
            <Stop offset="60%" stopColor="#FF8A42" />
            <Stop offset="100%" stopColor="#FF5900" />
          </LinearGradient>
          <LinearGradient id="moonCore" x1="0%" y1="0%" x2="100%" y2="100%">
            <Stop offset="0%" stopColor="#FFF0C8" />
            <Stop offset="100%" stopColor="#F5B870" />
          </LinearGradient>
        </Defs>

        {period === "night" ? (
          <G>
            <Circle cx="64" cy="40" r="32" fill="url(#sunHalo)" opacity={0.35} />
            <Path
              d="M72 20 A22 22 0 1 0 88 52 A17 17 0 1 1 72 20 Z"
              fill="url(#moonCore)"
            />
            <Circle cx="30" cy="24" r="2.2" fill="#FFB36B" />
            <Circle cx="44" cy="14" r="1.7" fill="#FFD280" />
            <Circle cx="94" cy="24" r="2" fill="#FFD280" />
            <Circle cx="24" cy="52" r="1.6" fill="#FF9E66" />
          </G>
        ) : (
          <G>
            <Circle
              cx="62"
              cy={period === "evening" ? 48 : 38}
              r="34"
              fill="url(#sunHalo)"
            />
            <Circle
              cx="62"
              cy={period === "evening" ? 48 : 38}
              r={period === "morning" ? 18 : 16}
              fill="url(#sunCore)"
            />
            {period === "morning" ? (
              <G stroke="#FF8A42" strokeWidth={2.2} strokeLinecap="round" opacity={0.7}>
                <Line x1="62" y1="10" x2="62" y2="15" />
                <Line x1="88" y1="20" x2="84" y2="23" />
                <Line x1="36" y1="20" x2="40" y2="23" />
                <Line x1="94" y1="38" x2="88" y2="38" />
                <Line x1="30" y1="38" x2="36" y2="38" />
              </G>
            ) : null}
            {/* Gentle horizon cloud */}
            <Path
              d="M24 66 H84 C91 66 95 61 95 55 C95 49 90 45 84 45 C82 37 74 33 66 36 C61 30 50 32 47 40 C40 40 35 45 35 51 C28 51 24 56 24 62 Z"
              fill="#FFFFFF"
              stroke="#FFE0C8"
              strokeWidth={1.6}
              opacity={0.94}
            />
            {period === "morning" ? (
              <G fill="none" stroke="#9B6B4F" strokeWidth={1.5} strokeLinecap="round">
                <Path d="M22 28 Q26 24 30 28 Q34 24 38 28" />
                <Path d="M88 22 Q91 19 94 22 Q97 19 100 22" />
              </G>
            ) : null}
          </G>
        )}

        {isRain ? (
          <G stroke="#5A8FB8" strokeWidth={2} strokeLinecap="round">
            <Line x1="40" y1="71" x2="37" y2="80" />
            <Line x1="56" y1="71" x2="53" y2="82" />
            <Line x1="72" y1="71" x2="69" y2="80" />
          </G>
        ) : null}
      </Svg>
    </View>
  );
}

export function NativeTodayGreeting({
  displayName,
  period,
  greetingText,
  formattedDate,
  preferredCity,
  cityLat,
  cityLng,
  onSaveCityPreference,
}: {
  displayName: string;
  period: GreetingPeriod;
  greetingText: string;
  formattedDate: string;
  preferredCity: string;
  cityLat: number | null;
  cityLng: number | null;
  onSaveCityPreference: (patch: {
    preferredCity: string;
    cityLat: number | null;
    cityLng: number | null;
  }) => Promise<void>;
}) {
  const { palette, isBengali } = useA11yTheme();
  const [weather, setWeather] = useState<NativeWeatherState>({
    loading: false,
    available: false,
    city: preferredCity,
    temperatureC: null,
    condition: "unknown",
  });
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [cityInput, setCityInput] = useState(preferredCity);
  const [savingCity, setSavingCity] = useState(false);
  const [locError, setLocError] = useState("");

  useEffect(() => {
    setCityInput(preferredCity);
  }, [preferredCity]);

  useEffect(() => {
    const city = preferredCity.trim();
    const hasCoords = typeof cityLat === "number" && typeof cityLng === "number";
    if (!city && !hasCoords) {
      setWeather({
        loading: false,
        available: false,
        city: "",
        temperatureC: null,
        condition: "unknown",
      });
      return;
    }

    let cancelled = false;
    setWeather((prev) => ({ ...prev, loading: true }));
    const params = new URLSearchParams();
    if (city) params.set("city", city);
    if (hasCoords) {
      params.set("lat", String(cityLat));
      params.set("lon", String(cityLng));
    }

    shongiApi<{
      available?: boolean;
      city?: string;
      temperatureC?: number | null;
      condition?: NativeWeatherState["condition"];
    }>(`/api/today/weather?${params.toString()}`, { retries: 0 })
      .then((data) => {
        if (cancelled) return;
        setWeather({
          loading: false,
          available: Boolean(data?.available),
          city: data?.city || city,
          temperatureC:
            typeof data?.temperatureC === "number" ? data.temperatureC : null,
          condition: data?.condition || "unknown",
        });
      })
      .catch(() => {
        if (cancelled) return;
        setWeather({
          loading: false,
          available: false,
          city,
          temperatureC: null,
          condition: "unknown",
        });
      });

    return () => {
      cancelled = true;
    };
  }, [preferredCity, cityLat, cityLng]);

  const handleSelectPreset = async (preset: {
    name: string;
    lat: number;
    lng: number;
  }) => {
    setSavingCity(true);
    setLocError("");
    try {
      await onSaveCityPreference({
        preferredCity: preset.name,
        cityLat: preset.lat,
        cityLng: preset.lng,
      });
      setCityModalOpen(false);
    } finally {
      setSavingCity(false);
    }
  };

  const handleSaveCustomCity = async () => {
    const clean = cityInput.trim();
    setSavingCity(true);
    setLocError("");
    try {
      await onSaveCityPreference({
        preferredCity: clean,
        cityLat: null,
        cityLng: null,
      });
      setCityModalOpen(false);
    } finally {
      setSavingCity(false);
    }
  };

  const handleUseCurrentArea = async () => {
    setSavingCity(true);
    setLocError("");
    try {
      const perm = await Location.requestForegroundPermissionsAsync();
      if (perm.status !== "granted") {
        setLocError(
          isBengali
            ? "লোকেশনের অনুমতি দেওয়া হয়নি — নিচ থেকে শহরের নাম বেছে নিন।"
            : "Location permission was not granted — select your city below instead."
        );
        return;
      }
      const pos = await Location.getCurrentPositionAsync({
        accuracy: Location.Accuracy.Balanced,
      });
      await onSaveCityPreference({
        preferredCity: isBengali ? "আপনার এলাকা" : "My area",
        cityLat: pos.coords.latitude,
        cityLng: pos.coords.longitude,
      });
      setCityModalOpen(false);
    } catch {
      setLocError(
        isBengali
          ? "বর্তমান এলাকা পাওয়া যায়নি — নিচ থেকে শহর বেছে নিন।"
          : "Could not read your area — choose a city from the list."
      );
    } finally {
      setSavingCity(false);
    }
  };

  const tempLabel =
    weather.available && weather.temperatureC !== null
      ? `${isBengali ? toBanglaDigits(Math.round(weather.temperatureC)) : Math.round(weather.temperatureC)}°C`
      : null;

  const isRain = weather.condition === "rain" || weather.condition === "storm";

  return (
    <ShongiCard
      tone="peach"
      style={styles.greetingCard}
    >
      <View testID="today-greeting-section" style={styles.container}>
        {/* Date dot + Two-line editorial greeting + atmospheric SVG artwork */}
        <View style={styles.heroRow}>
          <View style={{ flex: 1, gap: 4 }}>
            <View style={styles.dateRow}>
              <View style={[styles.dot, { backgroundColor: palette.orange }]} />
              <ShongiText size={13} weight="700" color={palette.inkSecondary}>
                {formattedDate}
              </ShongiText>
            </View>
            <View style={{ gap: 0 }}>
              <ShongiText size={27} weight="800" color={palette.ink}>
                {greetingText},
              </ShongiText>
              <ShongiText size={27} weight="600" color={palette.inkSecondary}>
                {displayName || (isBengali ? "আপনি" : "Friend")}.
              </ShongiText>
            </View>
          </View>
          <AtmosphericArt period={period} isRain={isRain} />
        </View>

        <Pressable
          testID="today-weather-pill"
          onPress={() => setCityModalOpen(true)}
          accessibilityRole="button"
          accessibilityLabel={
            isBengali ? "আবহাওয়ার শহর বাছাই করুন" : "Set city for weather"
          }
          style={[
            styles.weatherPill,
            {
              backgroundColor: palette.surface,
              borderColor: palette.border,
            },
          ]}
        >
          <Ionicons
            name={isRain ? "rainy-outline" : "location-outline"}
            size={15}
            color={palette.orange}
          />
          <ShongiText size={13} weight="700" color={palette.ink}>
            {tempLabel
              ? `${weather.city} · ${tempLabel}`
              : preferredCity
                ? preferredCity
                : isBengali
                  ? "আবহাওয়ার শহর বাছাই করুন"
                  : "Set city for weather"}
          </ShongiText>
        </Pressable>
      </View>

      <BottomSheetModal
        visible={cityModalOpen}
        title={isBengali ? "আবহাওয়ার শহর বেছে নিন" : "Weather city"}
        onClose={() => setCityModalOpen(false)}
      >
        <View style={{ gap: 12 }}>
          <ShongiText size={14} color={palette.inkSecondary}>
            {isBengali
              ? "আপনার শহরের নাম দিলে আজকের তাপমাত্রা দেখাবে। এটি সম্পূর্ণ ঐচ্ছিক।"
              : "Optional: choose your city to see today's real temperature."}
          </ShongiText>

          <ShongiButton
            label={
              isBengali ? "আমার বর্তমান এলাকা ব্যবহার করুন" : "Use current area"
            }
            onPress={() => void handleUseCurrentArea()}
            loading={savingCity}
            variant="soft"
            icon="locate-outline"
          />

          <View style={styles.cityChips}>
            {POPULAR_CITIES.map((c) => (
              <Pressable
                key={c.name}
                onPress={() => void handleSelectPreset(c)}
                style={[
                  styles.cityChip,
                  {
                    backgroundColor:
                      preferredCity === c.name
                        ? palette.surfacePeachStrong
                        : palette.surfaceMuted,
                    borderColor:
                      preferredCity === c.name ? palette.orange : palette.border,
                  },
                ]}
              >
                <ShongiText
                  size={14}
                  weight="700"
                  color={
                    preferredCity === c.name ? palette.orange : palette.ink
                  }
                >
                  {c.name}
                </ShongiText>
              </Pressable>
            ))}
          </View>

          <View style={{ flexDirection: "row", gap: 8 }}>
            <TextInput
              value={cityInput}
              onChangeText={setCityInput}
              placeholder={
                isBengali ? "অন্য শহরের নাম লিখুন..." : "Or type a city name..."
              }
              placeholderTextColor={palette.inkMuted}
              style={[
                styles.input,
                {
                  flex: 1,
                  borderColor: palette.borderStrong,
                  color: palette.ink,
                  backgroundColor: palette.surface,
                },
              ]}
            />
            <ShongiButton
              label={isBengali ? "সংরক্ষণ" : "Save"}
              onPress={() => void handleSaveCustomCity()}
              loading={savingCity}
            />
          </View>

          {locError ? (
            <ShongiCard tone="danger">
              <ShongiText size={13} weight="700" color={palette.sosRed}>
                {locError}
              </ShongiText>
            </ShongiCard>
          ) : null}
        </View>
      </BottomSheetModal>
    </ShongiCard>
  );
}

const styles = StyleSheet.create({
  greetingCard: {
    padding: SHONGI_SPACING.lg,
  },
  container: {
    gap: 12,
  },
  dateRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 7,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  weatherPill: {
    alignSelf: "flex-start",
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  heroRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: SHONGI_SPACING.sm,
  },
  artWrap: {
    width: 104,
    height: 82,
    alignItems: "center",
    justifyContent: "center",
    flexShrink: 0,
  },
  cityChips: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 8,
  },
  cityChip: {
    paddingHorizontal: 13,
    paddingVertical: 9,
    borderRadius: SHONGI_RADII.pill,
    borderWidth: 1,
  },
  input: {
    minHeight: 48,
    borderWidth: 1.5,
    borderRadius: SHONGI_RADII.md,
    paddingHorizontal: 12,
    fontSize: 15,
  },
});
