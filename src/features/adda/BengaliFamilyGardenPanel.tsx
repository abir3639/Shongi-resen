"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Droplets,
  Flower2,
  Mic,
  Sparkles,
  Square,
  Volume2,
} from "lucide-react";
import type {
  AddaHubPayload,
  BengaliFlowerVariety,
  GardenPlantRecord,
} from "@/lib/domain/adda-types";
import type { AppLanguage } from "@/lib/domain/types";
import styles from "./AddaTheme.module.css";

export const BENGALI_FLOWERS: {
  id: BengaliFlowerVariety;
  bn: string;
  en: string;
  petal: string;
  center: string;
}[] = [
  { id: "golap", bn: "গোলাপ", en: "Rose", petal: "#C84B5B", center: "#F6C270" },
  { id: "joba", bn: "জবা", en: "Hibiscus", petal: "#D9433B", center: "#F3CA52" },
  { id: "shiuli", bn: "শিউলি", en: "Shiuli", petal: "#FFFDF7", center: "#E06D2B" },
  { id: "beli", bn: "বেলি", en: "Beli Jasmine", petal: "#FFFDF8", center: "#DCE9D8" },
  { id: "ganda", bn: "গাঁদা", en: "Marigold", petal: "#EA9A2E", center: "#C65D36" },
  { id: "rojonigondha", bn: "রজনীগন্ধা", en: "Tuberose", petal: "#FAF8F2", center: "#B5C99A" },
  { id: "surjomukhi", bn: "সূর্যমুখী", en: "Sunflower", petal: "#F0BA3E", center: "#5A3D28" },
  { id: "oporajita", bn: "অপরাজিতা", en: "Aparajita", petal: "#4769B0", center: "#F7DF9C" },
];

const STAGE_LABELS: Record<number, { bn: string; en: string }> = {
  1: { bn: "বীজ", en: "Seed" },
  2: { bn: "চারা", en: "Sprout" },
  3: { bn: "কচি গাছ", en: "Young plant" },
  4: { bn: "কলি", en: "Bud" },
  5: { bn: "পূর্ণ ফুল", en: "Full Bloom" },
};

function FlowerSvg({
  variety,
  stage,
}: {
  variety: BengaliFlowerVariety;
  stage: number;
}) {
  const meta =
    BENGALI_FLOWERS.find((f) => f.id === variety) ?? BENGALI_FLOWERS[0];

  return (
    <svg viewBox="0 0 64 76" className="w-12 h-14 sm:w-14 sm:h-16 drop-shadow-xs" aria-hidden="true">
      {/* Soil mound */}
      <ellipse cx="32" cy="68" rx="18" ry="6" fill="#73533E" opacity="0.45" />
      {stage === 1 && <ellipse cx="32" cy="64" rx="6" ry="4" fill="#A6744C" />}
      {stage >= 2 && (
        <>
          <path
            d={`M32 66 Q30 ${stage >= 4 ? 38 : 48} 32 ${stage >= 4 ? 26 : 44}`}
            stroke="#285943"
            strokeWidth="3.5"
            fill="none"
            strokeLinecap="round"
          />
          <ellipse cx="23" cy="52" rx="8" ry="4.2" transform="rotate(-24 23 52)" fill="#4E8B63" />
          <ellipse cx="41" cy="50" rx="8" ry="4.2" transform="rotate(24 41 50)" fill="#3C7652" />
        </>
      )}
      {stage === 4 && (
        <ellipse cx="32" cy="24" rx="7" ry="10" fill={meta.petal} stroke="#285943" strokeWidth="1.2" />
      )}
      {stage >= 5 && (
        <g transform="translate(32, 22)">
          {[0, 60, 120, 180, 240, 300].map((deg) => (
            <ellipse
              key={deg}
              cx="0"
              cy="-10"
              rx="6.2"
              ry="9.5"
              transform={`rotate(${deg})`}
              fill={meta.petal}
              stroke="#73533E"
              strokeWidth="0.6"
            />
          ))}
          <circle cx="0" cy="0" r="6" fill={meta.center} />
        </g>
      )}
    </svg>
  );
}

export function BengaliFamilyGardenPanel({
  hub,
  lang,
  onGardenAction,
}: {
  hub: AddaHubPayload;
  lang: AppLanguage;
  onGardenAction: (input: {
    actionKind:
      | "plant"
      | "water"
      | "send_flower"
      | "send_butterfly"
      | "decorate";
    variety?: BengaliFlowerVariety;
    plantId?: string;
    decoration?: string;
    messageText?: string;
    voiceNoteUrl?: string | null;
    idempotencyKey?: string;
  }) => Promise<void>;
}) {
  const isBn = lang === "bn";
  const garden = hub.garden;

  const [selectedVariety, setSelectedVariety] =
    useState<BengaliFlowerVariety>("shiuli");
  const [selectedPlantId, setSelectedPlantId] = useState<string | null>(
    garden.plants[0]?.id ?? null
  );
  const [noteText, setNoteText] = useState("");
  const [voiceNoteUrl, setVoiceNoteUrl] = useState<string | null>(null);
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<string | null>(null);

  const recRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  useEffect(() => {
    return () => {
      if (recRef.current?.state === "recording") recRef.current.stop();
    };
  }, []);

  const selectedPlant: GardenPlantRecord | null =
    garden.plants.find((p) => p.id === selectedPlantId) ??
    garden.plants[0] ??
    null;

  async function startVoiceNote() {
    if (
      typeof navigator === "undefined" ||
      !navigator.mediaDevices?.getUserMedia ||
      typeof MediaRecorder === "undefined"
    ) {
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = () => {
        stream.getTracks().forEach((tr) => tr.stop());
        const blob = new Blob(chunksRef.current, { type: "audio/webm" });
        const reader = new FileReader();
        reader.onload = () => {
          if (typeof reader.result === "string") setVoiceNoteUrl(reader.result);
        };
        reader.readAsDataURL(blob);
      };
      recRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      // ignore cleanly
    }
  }

  function stopVoiceNote() {
    if (recRef.current?.state === "recording") recRef.current.stop();
    setRecording(false);
  }

  async function runAction(
    actionKind: "plant" | "water" | "send_flower" | "send_butterfly" | "decorate",
    extra?: { plantId?: string; decoration?: string }
  ) {
    if (busy) return;
    setBusy(true);
    setFeedback(null);
    try {
      await onGardenAction({
        actionKind,
        variety: selectedVariety,
        plantId: extra?.plantId,
        decoration: extra?.decoration,
        messageText: noteText,
        voiceNoteUrl,
        idempotencyKey: `${actionKind}:${extra?.plantId || selectedVariety}:${Math.floor(Date.now() / 3000)}`,
      });
      setNoteText("");
      setVoiceNoteUrl(null);
      setFeedback(
        actionKind === "water"
          ? isBn
            ? "গাছে পানি দেওয়া হয়েছে — সুন্দর বেড়ে উঠছে!"
            : "Watered with care — watch it bloom!"
          : actionKind === "send_butterfly"
            ? isBn
              ? "বাগানে একটি রঙিন প্রজাপতি উড়ছে!"
              : "A butterfly joined your family garden!"
            : isBn
              ? "বাগানে নতুন ফুলের চারা লাগানো হয়েছে!"
              : "Planted in your shared family garden!"
      );
    } catch (err) {
      setFeedback(err instanceof Error ? err.message : "Could not update garden.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section
      data-testid="shared-bengali-garden-panel"
      className={`${styles.paperSurface} rounded-[28px] p-5 sm:p-7 space-y-6`}
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-xs sm:text-sm font-bold text-[#285943]">
            {isBn ? "আমাদের বাগান" : "Our Shared Family Garden"}
          </p>
          <h2 className={`${styles.headingSerif} text-2xl sm:text-3xl font-bold text-[#243B30]`}>
            {isBn ? "সবাই মিলে গড়ে তুলি ফুলের বাগান" : "Growing Bengali Flowers Together"}
          </h2>
          <p className="text-sm sm:text-base text-[#536451] mt-1">
            {isBn
              ? "কোনো দিন ব্যস্ত থাকলেও গাছ কখনো শুকিয়ে যাবে না — যখন ইচ্ছা পানি দিন ও ফুল লাগান।"
              : "Plants never wither if a day is missed — visit, water, and share notes anytime."}
          </p>
        </div>

        <button
          type="button"
          data-testid="garden-send-butterfly-btn"
          disabled={busy}
          onClick={() => void runAction("send_butterfly")}
          className="min-h-12 px-4 rounded-2xl bg-[#FFF3DF] border border-[#E9B65B] text-sm font-bold text-[#73533E] inline-flex items-center gap-1.5 cursor-pointer"
        >
          <Sparkles className="h-4 w-4 text-[#C65D36]" />
          <span>
            {isBn
              ? `প্রজাপতি পাঠান (${garden.butterfliesCount})`
              : `Send Butterfly (${garden.butterfliesCount})`}
          </span>
        </button>
      </div>

      {feedback && (
        <p role="status" className="rounded-2xl bg-[#DCE9D8] px-4 py-3 text-sm font-bold text-[#243B30]">
          {feedback}
        </p>
      )}

      {/* Living Interactive Courtyard Garden Stage */}
      <div className="relative rounded-[26px] overflow-hidden border-2 border-[#C8DEC2] bg-gradient-to-b from-[#E6F2E4] via-[#DCEBD7] to-[#C6DEC0] min-h-[280px] sm:min-h-[320px] p-4">
        {/* Sunbeams & Decorative Butterflies */}
        <div className="pointer-events-none absolute top-4 right-6 flex gap-3">
          {Array.from({ length: Math.min(4, Math.max(1, garden.butterfliesCount)) }).map(
            (_, idx) => (
              <span
                key={idx}
                className={`inline-block h-4 w-6 rounded-full bg-[#E9B65B]/80 border border-[#C65D36] ${styles.butterflyAnim}`}
                style={{ animationDelay: `${idx * 700}ms` }}
              />
            )
          )}
        </div>

        {garden.plants.length === 0 ? (
          <div className="h-[240px] flex flex-col items-center justify-center text-center gap-2">
            <Flower2 className="h-12 w-12 text-[#285943]" />
            <p className={`${styles.headingSerif} text-xl font-bold text-[#243B30]`}>
              {isBn
                ? "চলুন, আজ আমাদের বাগানে প্রথম ফুলটি লাগাই।"
                : "Let us plant the first flower in our family garden today."}
            </p>
          </div>
        ) : (
          <div className="relative w-full h-[260px] sm:h-[290px]">
            {garden.plants.map((plant) => {
              const meta =
                BENGALI_FLOWERS.find((f) => f.id === plant.variety) ??
                BENGALI_FLOWERS[0];
              const isSelected = selectedPlant?.id === plant.id;
              return (
                <button
                  key={plant.id}
                  type="button"
                  data-testid={`garden-plant-${plant.id}`}
                  onClick={() => setSelectedPlantId(plant.id)}
                  style={{
                    left: `${plant.plotX}%`,
                    top: `${plant.plotY}%`,
                  }}
                  className={`absolute -translate-x-1/2 -translate-y-1/2 flex flex-col items-center cursor-pointer transition-transform ${
                    isSelected ? "scale-110 z-10" : "hover:scale-105"
                  }`}
                >
                  <FlowerSvg variety={plant.variety} stage={plant.growthStage} />
                  <span
                    className={`mt-0.5 px-2.5 py-0.5 rounded-full text-xs font-bold border ${
                      isSelected
                        ? "bg-[#285943] text-white border-[#285943]"
                        : "bg-white/95 text-[#243B30] border-[#D8E5D4]"
                    }`}
                  >
                    {isBn ? meta.bn : meta.en}
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Selected Plant Detail & Water Action */}
      {selectedPlant && (
        <div className="rounded-[22px] bg-white border border-[#E7DCC8] p-4 sm:p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1 min-w-0">
            <p className="text-lg font-bold text-[#243B30]">
              {isBn
                ? BENGALI_FLOWERS.find((f) => f.id === selectedPlant.variety)?.bn
                : BENGALI_FLOWERS.find((f) => f.id === selectedPlant.variety)?.en}{" "}
              ·{" "}
              <span className="text-[#285943]">
                {isBn
                  ? STAGE_LABELS[selectedPlant.growthStage].bn
                  : STAGE_LABELS[selectedPlant.growthStage].en}
              </span>
            </p>
            <p className="text-sm text-[#536451]">
              {isBn
                ? `লাগিয়েছেন: ${selectedPlant.plantedByName} · পানি দেওয়া হয়েছে ${selectedPlant.waterCount} বার`
                : `Planted by ${selectedPlant.plantedByName} · Watered ${selectedPlant.waterCount} time(s)`}
              {selectedPlant.lastWateredByName
                ? isBn
                  ? ` (সর্বশেষ: ${selectedPlant.lastWateredByName})`
                  : ` (last by ${selectedPlant.lastWateredByName})`
                : ""}
            </p>
            {selectedPlant.noteText && (
              <p className="text-sm font-semibold text-[#73533E] bg-[#FFF8ED] rounded-xl px-3 py-1.5 inline-block mt-1">
                “{selectedPlant.noteText}”
              </p>
            )}
            {selectedPlant.voiceNoteUrl && (
              <div className="pt-1">
                <audio
                  controls
                  src={selectedPlant.voiceNoteUrl}
                  className="h-10 max-w-full"
                />
              </div>
            )}
          </div>

          <button
            type="button"
            data-testid="garden-water-plant-btn"
            disabled={busy}
            onClick={() =>
              void runAction("water", { plantId: selectedPlant.id })
            }
            className={`${styles.forestBtn} min-h-14 px-6 rounded-2xl text-base font-bold inline-flex items-center gap-2 cursor-pointer disabled:opacity-50`}
          >
            <Droplets className="h-5 w-5" />
            <span>{isBn ? "পানি দিন" : "Water Plant"}</span>
          </button>
        </div>
      )}

      {/* Flower Variety Selector + Optional Short Message / Voice Note + Plant Button */}
      <div className="rounded-[24px] bg-white border border-[#E7DCC8] p-5 space-y-4">
        <h3 className={`${styles.headingSerif} text-xl font-bold text-[#243B30]`}>
          {isBn ? "বাগানে নতুন ফুল লাগান" : "Plant a Bengali Flower"}
        </h3>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          {BENGALI_FLOWERS.map((fl) => {
            const active = selectedVariety === fl.id;
            return (
              <button
                key={fl.id}
                type="button"
                data-testid={`flower-choice-${fl.id}`}
                onClick={() => setSelectedVariety(fl.id)}
                className={`min-h-14 rounded-2xl px-3 py-2.5 border-2 flex items-center gap-2.5 text-left cursor-pointer transition-all ${
                  active
                    ? "bg-[#FFF8ED] border-[#C65D36]"
                    : "bg-[#FFFDF7] border-[#E7DCC8] hover:border-[#285943]"
                }`}
              >
                <span
                  className="h-6 w-6 rounded-full shrink-0 border border-[#73533E]/25"
                  style={{ backgroundColor: fl.petal }}
                />
                <span className="text-sm sm:text-base font-bold text-[#243B30]">
                  {isBn ? fl.bn : fl.en}
                </span>
              </button>
            );
          })}
        </div>

        <div className="flex flex-col sm:flex-row gap-2.5">
          <input
            value={noteText}
            onChange={(e) => setNoteText(e.target.value)}
            placeholder={
              isBn
                ? "ফুল বা পানির সাথে ছোট্ট বার্তা (ঐচ্ছিক)"
                : "Optional warm note with your flower or watering..."
            }
            className="flex-1 min-h-12 rounded-xl bg-[#FFF8ED] border border-[#E2D5BE] px-4 text-base"
          />
          {recording ? (
            <button
              type="button"
              onClick={stopVoiceNote}
              className="min-h-12 px-4 rounded-xl bg-[#A53520] text-white text-sm font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>{isBn ? "থামান" : "Stop"}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void startVoiceNote()}
              className="min-h-12 px-4 rounded-xl bg-[#FFF3DF] border border-[#E9B65B] text-sm font-bold text-[#73533E] inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <Mic className="h-4 w-4" />
              <span>{isBn ? "ভয়েস নোট" : "Voice note"}</span>
            </button>
          )}
          <button
            type="button"
            data-testid="garden-plant-flower-btn"
            disabled={busy}
            onClick={() => void runAction("plant")}
            className={`${styles.terracottaBtn} min-h-12 px-6 rounded-xl text-base font-bold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50`}
          >
            <Flower2 className="h-5 w-5" />
            <span>{isBn ? "ফুল লাগান" : "Plant Flower"}</span>
          </button>
        </div>
        {voiceNoteUrl && (
          <audio controls src={voiceNoteUrl} className="w-full h-10" />
        )}
      </div>

      {/* Family Garden Activity Log */}
      {garden.contributions.length > 0 && (
        <div className="rounded-[24px] bg-white border border-[#E7DCC8] p-5 space-y-3">
          <h3 className="font-bold text-lg text-[#243B30]">
            {isBn ? "বাগানে পরিবারের ভালোবাসা" : "Recent Family Garden Activity"}
          </h3>
          <div className="space-y-2">
            {garden.contributions.slice(0, 6).map((c) => (
              <div
                key={c.id}
                className="rounded-2xl bg-[#FFF8ED] border border-[#E7DCC8] px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <div>
                  <p className="font-bold text-[#243B30]">
                    {c.actorName}{" "}
                    <span className="font-normal text-[#536451]">
                      {c.actionKind === "water"
                        ? isBn
                          ? "বাগানে পানি দিয়েছেন।"
                          : "watered a plant in the garden."
                        : c.actionKind === "send_butterfly"
                          ? isBn
                            ? "একটি প্রজাপতি পাঠিয়েছেন।"
                            : "sent a butterfly."
                          : isBn
                            ? "নতুন ফুল লাগিয়েছেন।"
                            : "planted a flower."}
                    </span>
                  </p>
                  {c.messageText && (
                    <p className="text-xs sm:text-sm text-[#73533E] mt-0.5">
                      “{c.messageText}”
                    </p>
                  )}
                </div>
                {c.voiceNoteUrl && (
                  <button
                    type="button"
                    onClick={() => {
                      const a = new Audio(c.voiceNoteUrl!);
                      void a.play().catch(() => {});
                    }}
                    className="min-h-10 px-3 rounded-xl bg-white border border-[#E2D5BE] text-xs font-bold text-[#285943] inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Volume2 className="h-4 w-4 text-[#C65D36]" />
                    <span>{isBn ? "শুনুন" : "Listen"}</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
