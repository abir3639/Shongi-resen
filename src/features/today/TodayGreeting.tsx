"use client";

import React, { useState } from "react";
import { CloudRain, LocateFixed, MapPin, X } from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./TodayExperience.module.css";
import { useInViewActive, type WeatherState } from "./useTodayHub";

export type DayPeriod = "morning" | "afternoon" | "evening" | "night";

interface TodayGreetingProps {
  displayName: string;
  dateLabel: string;
  hour: number;
  lang: AppLanguage;
  weather: WeatherState;
  savedCity: string;
  onSaveCity: (city: string, lat?: number | null, lng?: number | null) => Promise<void>;
}

const POPULAR_CITIES = [
  "Dhaka",
  "Chattogram",
  "Sylhet",
  "Rajshahi",
  "Khulna",
  "Barishal",
  "London",
  "Toronto",
  "New York",
];

export function resolveDayPeriod(hour: number): DayPeriod {
  if (hour >= 5 && hour < 12) return "morning";
  if (hour >= 12 && hour < 17) return "afternoon";
  if (hour >= 17 && hour < 21) return "evening";
  return "night";
}

function AtmosphericArt({
  period,
  isRainy,
}: {
  period: DayPeriod;
  isRainy: boolean;
}) {
  return (
    <svg
      viewBox="0 0 132 88"
      className="w-[106px] sm:w-[132px] h-auto shrink-0 select-none"
      aria-hidden="true"
    >
      <defs>
        <radialGradient id="shongiSunGrad" cx="35%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFF4CC" />
          <stop offset="50%" stopColor="#FFB866" />
          <stop offset="100%" stopColor="#FF6B1A" />
        </radialGradient>
        <radialGradient id="shongiEveningSun" cx="40%" cy="30%" r="70%">
          <stop offset="0%" stopColor="#FFE1B8" />
          <stop offset="55%" stopColor="#FF8E4D" />
          <stop offset="100%" stopColor="#E64A19" />
        </radialGradient>
        <linearGradient id="shongiCloudGrad" x1="0%" y1="0%" x2="0%" y2="100%">
          <stop offset="0%" stopColor="#FFFFFF" />
          <stop offset="100%" stopColor="#F5ECE4" />
        </linearGradient>
      </defs>

      {period === "night" ? (
        <g>
          {/* Twinkling stars */}
          <circle cx="24" cy="20" r="1.8" fill="#8C7FE0" className={styles.starTwinkle} />
          <circle cx="48" cy="14" r="1.4" fill="#A699EE" className={styles.starTwinkle} style={{ animationDelay: "0.7s" }} />
          <circle cx="106" cy="18" r="2" fill="#8C7FE0" className={styles.starTwinkle} style={{ animationDelay: "1.4s" }} />
          <circle cx="116" cy="42" r="1.5" fill="#A699EE" className={styles.starTwinkle} style={{ animationDelay: "0.4s" }} />
          <circle cx="34" cy="42" r="1.3" fill="#B5AAF2" className={styles.starTwinkle} style={{ animationDelay: "1.9s" }} />
          {/* Crescent Moon */}
          <circle cx="76" cy="36" r="21" fill="#FDE6A8" opacity="0.24" />
          <path
            d="M84 22a16 16 0 1 0 10 28 13.5 13.5 0 1 1-10-28Z"
            fill="#F9D98C"
          />
          <g className={styles.cloudDriftSlow} opacity="0.82">
            <rect x="28" y="54" width="54" height="16" rx="8" fill="#E6E1F7" />
            <circle cx="44" cy="54" r="11" fill="#EDE9FA" />
            <circle cx="62" cy="52" r="13" fill="#F4F1FC" />
          </g>
        </g>
      ) : (
        <g>
          {/* Sun + gentle rays */}
          <g transform={period === "evening" ? "translate(84 44)" : "translate(84 34)"}>
            <g className={styles.sunRays} opacity={period === "evening" ? 0.45 : 0.65}>
              {[0, 45, 90, 135, 180, 225, 270, 315].map((deg) => (
                <line
                  key={deg}
                  x1="0"
                  y1="-25"
                  x2="0"
                  y2="-30"
                  stroke="#FF9B4E"
                  strokeWidth="2.4"
                  strokeLinecap="round"
                  transform={`rotate(${deg})`}
                />
              ))}
            </g>
            <circle
              cx="0"
              cy="0"
              r={period === "morning" ? 17 : 18.5}
              fill={period === "evening" ? "url(#shongiEveningSun)" : "url(#shongiSunGrad)"}
            />
          </g>

          {/* Morning flying birds */}
          {period === "morning" && !isRainy && (
            <g className={styles.birdGlide} stroke="#8B6348" strokeWidth="1.6" fill="none" strokeLinecap="round">
              <path d="M22 26 q4 -4 8 0 q4 -4 8 0" />
              <path d="M40 18 q3 -3 6 0 q3 -3 6 0" opacity="0.7" />
            </g>
          )}

          {/* Soft drifting clouds */}
          <g className={styles.cloudDrift}>
            <rect x="22" y="46" width="58" height="18" rx="9" fill="url(#shongiCloudGrad)" />
            <circle cx="38" cy="46" r="11" fill="#FFFFFF" />
            <circle cx="56" cy="43" r="14" fill="#FFFFFF" />
          </g>
          <g className={styles.cloudDriftSlow} opacity="0.88">
            <rect x="74" y="54" width="44" height="14" rx="7" fill="url(#shongiCloudGrad)" />
            <circle cx="90" cy="53" r="9.5" fill="#FFFFFF" />
          </g>
        </g>
      )}

      {/* Animated fine raindrops & water ripple when rainy weather is detected */}
      {isRainy && (
        <g>
          {[32, 46, 60, 74, 88].map((x, idx) => (
            <line
              key={x}
              x1={x}
              y1="62"
              x2={x - 3}
              y2="71"
              stroke="#5A8AC6"
              strokeWidth="1.8"
              strokeLinecap="round"
              className={styles.rainDrop}
              style={{ animationDelay: `${idx * 0.22}s` }}
            />
          ))}
          <ellipse cx="62" cy="82" rx="14" ry="2.4" fill="none" stroke="#8EB3DF" strokeWidth="1.2" opacity="0.7" />
        </g>
      )}
    </svg>
  );
}

export function TodayGreeting({
  displayName,
  dateLabel,
  hour,
  lang,
  weather,
  savedCity,
  onSaveCity,
}: TodayGreetingProps) {
  const { ref, inView } = useInViewActive();
  const [cityModalOpen, setCityModalOpen] = useState(false);
  const [cityInput, setCityInput] = useState(savedCity || "");
  const [locBusy, setLocBusy] = useState(false);
  const [locError, setLocError] = useState<string | null>(null);

  const isBn = lang === "bn";
  const period = resolveDayPeriod(hour);
  const isRainy = weather.condition === "rain" || weather.condition === "storm";

  const surfaceTone =
    period === "morning"
      ? styles.greetingMorning
      : period === "afternoon"
        ? styles.greetingAfternoon
        : period === "evening"
          ? styles.greetingEvening
          : styles.greetingNight;

  const greetingLine =
    period === "morning"
      ? isBn
        ? "শুভ সকাল,"
        : "Good morning,"
      : period === "afternoon"
        ? isBn
          ? "শুভ দুপুর,"
          : "Good afternoon,"
        : period === "evening"
          ? isBn
            ? "শুভ সন্ধ্যা,"
            : "Good evening,"
          : isBn
            ? "শান্তিময় রাত কাটুক,"
            : "Have a peaceful night,";

  async function handleSaveManualCity(city: string) {
    const clean = city.trim();
    if (!clean) return;
    await onSaveCity(clean, null, null);
    setCityModalOpen(false);
  }

  function handleUseBrowserLocation() {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      setLocError(
        isBn
          ? "এই ব্রাউজারে লোকেশন সুবিধা নেই। নিচে শহরের নাম লিখুন।"
          : "Location is unavailable in this browser. Choose a city below."
      );
      return;
    }
    setLocBusy(true);
    setLocError(null);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        try {
          await onSaveCity(
            cityInput.trim() || (isBn ? "আপনার এলাকা" : "Local area"),
            pos.coords.latitude,
            pos.coords.longitude
          );
          setCityModalOpen(false);
        } finally {
          setLocBusy(false);
        }
      },
      () => {
        setLocBusy(false);
        setLocError(
          isBn
            ? "লোকেশন অনুমতি দেওয়া হয়নি। আপনি যেকোনো শহর বেছে নিতে পারেন।"
            : "Location permission was declined. Pick any city manually instead."
        );
      },
      { timeout: 8000, maximumAge: 600_000 }
    );
  }

  return (
    <section
      ref={ref}
      aria-label={isBn ? "দৈনিক শুভেচ্ছা" : "Daily greeting"}
      className={`${styles.greetingSurface} ${surfaceTone} ${styles.enterUp} ${
        !inView ? styles.paused : ""
      } p-4 sm:p-5 lg:p-6`}
    >
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0 flex-1 space-y-1">
          <p className="inline-flex items-center gap-2 text-xs sm:text-sm font-semibold text-[#666666]">
            <span
              className="h-2 w-2 rounded-full bg-[#FF5900] shrink-0"
              aria-hidden="true"
            />
            <span className="truncate">{dateLabel}</span>
          </p>

          <h1
            lang={lang}
            className={`text-[clamp(1.65rem,5.2vw,2.55rem)] font-medium tracking-[-0.035em] text-[#191919] ${
              isBn ? "leading-[1.28]" : "leading-[1.08]"
            }`}
          >
            <span className="block">{greetingLine}</span>
            <span className="block text-[#555555] font-normal break-words">
              {displayName}.
            </span>
          </h1>

          <div className="pt-1 flex flex-wrap items-center gap-2">
            <button
              type="button"
              data-testid="today-weather-btn"
              onClick={() => {
                setCityInput(savedCity || weather.city || "");
                setLocError(null);
                setCityModalOpen(true);
              }}
              className="shongi-tap-scale min-h-9 px-3 rounded-full bg-white/85 hover:bg-white border border-[#EAEAEA] text-xs sm:text-sm font-semibold text-[#191919] inline-flex items-center gap-1.5 shadow-[0_2px_8px_rgba(25,25,25,0.04)] cursor-pointer"
            >
              {isRainy ? (
                <CloudRain className="h-3.5 w-3.5 text-[#3B74B8] shrink-0" />
              ) : (
                <MapPin className="h-3.5 w-3.5 text-[#FF5900] shrink-0" />
              )}
              <span>
                {weather.available && weather.temperatureC !== null
                  ? `${weather.temperatureC}°C · ${weather.city}`
                  : savedCity
                    ? savedCity
                    : isBn
                      ? "আবহাওয়ার শহর বাছাই করুন"
                      : "Set city for weather"}
              </span>
            </button>
          </div>
        </div>

        <AtmosphericArt period={period} isRainy={isRainy} />
      </div>

      <Modal
        open={cityModalOpen}
        onClose={() => setCityModalOpen(false)}
        title={isBn ? "আবহাওয়ার শহর" : "Local Weather City"}
      >
        <div className="space-y-4">
          <p className="text-sm text-[#666666] leading-relaxed">
            {isBn
              ? "আপনার এলাকার তাপমাত্রা ও আবহাওয়ার ছবি দেখাতে শহর বেছে নিন। এটি সম্পূর্ণ ঐচ্ছিক।"
              : "Choose your city to show real local temperature and sky artwork. Precise location is never required."}
          </p>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSaveManualCity(cityInput);
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={cityInput}
              onChange={(e) => setCityInput(e.target.value)}
              placeholder={isBn ? "যেমন: Dhaka, Sylhet" : "e.g. Dhaka, London"}
              className="flex-1 min-w-0 min-h-12 rounded-[14px] bg-[#F8F8F8] border border-[#EAEAEA] px-3.5 text-base text-[#191919]"
            />
            <button
              type="submit"
              className="kivo-primary-cta min-h-12 px-5 rounded-[14px] font-bold text-sm cursor-pointer shrink-0"
            >
              {isBn ? "সংরক্ষণ" : "Save"}
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {POPULAR_CITIES.map((city) => (
              <button
                key={city}
                type="button"
                onClick={() => void handleSaveManualCity(city)}
                className={`min-h-10 px-3.5 rounded-full text-xs font-bold border cursor-pointer transition-colors ${
                  savedCity.toLowerCase() === city.toLowerCase()
                    ? "bg-[#FFF3E8] border-[#FF5900] text-[#C84400]"
                    : "bg-[#F8F8F8] border-[#EAEAEA] text-[#191919] hover:bg-[#FFF3E8]"
                }`}
              >
                {city}
              </button>
            ))}
          </div>

          <div className="pt-2 border-t border-[#EAEAEA] flex flex-wrap items-center justify-between gap-2">
            <button
              type="button"
              disabled={locBusy}
              onClick={handleUseBrowserLocation}
              className="min-h-11 px-4 rounded-[12px] bg-[#F4F4F4] hover:bg-[#EAEAEA] text-xs font-bold text-[#191919] inline-flex items-center gap-1.5 cursor-pointer"
            >
              <LocateFixed className="h-4 w-4 text-[#FF5900]" />
              <span>
                {locBusy
                  ? isBn
                    ? "অবস্থান খুঁজছে..."
                    : "Checking location..."
                  : isBn
                    ? "বর্তমান অবস্থান ব্যবহার করুন (ঐচ্ছিক)"
                    : "Use current area (optional)"}
              </span>
            </button>

            {savedCity && (
              <button
                type="button"
                onClick={async () => {
                  await onSaveCity("", null, null);
                  setCityModalOpen(false);
                }}
                className="min-h-10 px-3 rounded-full text-xs font-semibold text-[#666666] inline-flex items-center gap-1 cursor-pointer"
              >
                <X className="h-3.5 w-3.5" />
                <span>{isBn ? "শহর সরান" : "Clear city"}</span>
              </button>
            )}
          </div>

          {locError && (
            <p className="text-xs font-semibold text-[#C62828]">{locError}</p>
          )}
        </div>
      </Modal>
    </section>
  );
}
