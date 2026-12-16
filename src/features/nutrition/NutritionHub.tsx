"use client";

import React, { useEffect, useRef, useState } from "react";
import Image from "next/image";
import {
  Camera,
  Check,
  Clock,
  Droplet,
  Minus,
  Pencil,
  Phone,
  Plus,
  ScanLine,
  Search,
  Sparkles,
  Star,
  Trash2,
  Utensils,
  Volume2,
  X,
} from "lucide-react";
import { Modal } from "@/components/ui/Modal";
import { CalorieArc } from "@/features/nutrition/CalorieArc";
import {
  AI_PLATE_SAMPLES,
  ELDER_DAILY_DIET_PLAN,
  ELDER_DIET_RULES,
  ELDER_QUICK_PRESETS,
  ELDER_RECIPES,
  ELDER_RECIPE_CATEGORIES,
  type AiPlateSample,
  type DailyDietSlot,
  type DietConditionFilter,
  type ElderRecipe,
  type ElderRecipeCategory,
} from "@/features/nutrition/elder-diet-data";
import { speakWarmFemaleVoice, stopBanglaSpeech } from "@/lib/bangla-voice";
import { useShongi } from "@/lib/store";
import type { FoodDiaryEntry, SugarTiming } from "@/lib/types";

export type FoodTab = "food" | "diet" | "scan" | "sugar";

interface NutritionHubProps {
  showSugarAndHotlines?: boolean;
  initialTab?: FoodTab;
}

function getSugarStatus(mmol: number, timing: SugarTiming) {
  if (mmol < 4.0) {
    return {
      label: "Low",
      bn: "কম",
      badgeClass: "bg-danger-soft text-danger",
      barColor: "#D93B3B",
      voiceBn: `আপনার রক্তের সুগার ${mmol.toFixed(1)} মিলিমোল, এটি একটু কম আছে। অনুগ্রহ করে এখনই একটু ফলের রস বা মিষ্টি পানি খান।`,
      voiceEn: `Your blood sugar is ${mmol.toFixed(1)} millimoles, which is low. Please take a sip of fruit juice or water now.`,
    };
  }
  const highThreshold = timing === "Fasting" ? 7.0 : 8.5;
  if (mmol > highThreshold) {
    return {
      label: "High",
      bn: "বেশি",
      badgeClass: "bg-danger-soft text-danger",
      barColor: "#E6675C",
      voiceBn: `আপনার রক্তের সুগার ${mmol.toFixed(1)} মিলিমোল, এটি কিছুটা বেশি। পর্যাপ্ত পানি খান এবং হালকা খাবার বেছে নিন।`,
      voiceEn: `Your blood sugar is ${mmol.toFixed(1)} millimoles, which is slightly high. Drink plenty of water and choose light fiber-rich foods.`,
    };
  }
  return {
    label: "Normal",
    bn: "স্বাভাবিক",
    badgeClass: "bg-sage-soft text-[#22967D]",
    barColor: "#45CBB0",
    voiceBn: `আপনার রক্তের সুগার ${mmol.toFixed(1)} মিলিমোল, এটি একদম স্বাভাবিক আছে। খুব ভালো!`,
    voiceEn: `Your blood sugar is ${mmol.toFixed(1)} millimoles, which is right in the normal range.`,
  };
}

export function NutritionHub({
  showSugarAndHotlines = true,
  initialTab = "food",
}: NutritionHubProps) {
  const {
    state,
    logMeal,
    updateFoodEntry,
    deleteFoodEntry,
    toggleFavoriteRecipe,
    incrementWater,
    addSugarReading,
    deleteSugarReading,
    notify,
  } = useShongi();

  const isBn = state.profile.language === "bn";

  const safeInitialTab: FoodTab =
    !showSugarAndHotlines && initialTab === "sugar" ? "food" : initialTab;

  const [activeTab, setActiveTab] = useState<FoodTab>(safeInitialTab);
  const [dietSubTab, setDietSubTab] = useState<"recipes" | "plan">("recipes");
  const [nowMs, setNowMs] = useState(0);

  useEffect(() => {
    const id = setTimeout(() => setNowMs(Date.now()), 0);
    return () => clearTimeout(id);
  }, []);

  const dateLabel =
    nowMs > 0
      ? new Intl.DateTimeFormat(isBn ? "bn-BD" : "en-GB", {
          day: "numeric",
          month: "short",
        }).format(new Date(nowMs))
      : isBn
        ? "আজ"
        : "Today";

  // Diet & Recipes filters
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState<ElderRecipeCategory>("all");
  const [showAllRecipes, setShowAllRecipes] = useState(false);
  const [dietFilter, setDietFilter] = useState<DietConditionFilter>("all");

  // Scan Plate carousel + optional photo upload
  const [activeAiSlide, setActiveAiSlide] = useState(0);
  const [uploadedPhotoUrl, setUploadedPhotoUrl] = useState<string | null>(null);
  const uploadedUrlRef = useRef<string | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);

  // Modals
  const [mealModalOpen, setMealModalOpen] = useState(false);
  const [editingMeal, setEditingMeal] = useState<FoodDiaryEntry | null>(null);
  const [selectedRecipe, setSelectedRecipe] = useState<ElderRecipe | null>(
    null
  );
  const [sugarModalOpen, setSugarModalOpen] = useState(false);

  // Add / Edit Food form (Zero calories / zero macros)
  const [mealType, setMealType] = useState<FoodDiaryEntry["meal"]>("Lunch");
  const [mealAdequacy, setMealAdequacy] = useState<"full" | "light" | "skipped" | "unsure">("full");
  const [foodName, setFoodName] = useState("");
  const [portion, setPortion] = useState("1 bowl");

  // Blood sugar modal stepper state
  const [sugarVal, setSugarVal] = useState(6.5);
  const [sugarTiming, setSugarTiming] = useState<SugarTiming>("Fasting");

  useEffect(() => {
    return () => {
      if (uploadedUrlRef.current) {
        URL.revokeObjectURL(uploadedUrlRef.current);
      }
      stopBanglaSpeech();
    };
  }, []);

  const filteredRecipes = ELDER_RECIPES.filter((r) => {
    const matchesCat =
      category === "all" ||
      r.category === category ||
      r.categories.includes(category);
    const q = search.trim().toLowerCase();
    const matchesSearch =
      !q ||
      r.title.toLowerCase().includes(q) ||
      r.titleBn.toLowerCase().includes(q) ||
      r.dietTag.toLowerCase().includes(q) ||
      r.description.toLowerCase().includes(q);
    return matchesCat && matchesSearch;
  });

  const visibleRecipes = showAllRecipes
    ? filteredRecipes
    : filteredRecipes.slice(0, 2);

  const latestSugar = state.sugarReadings[0];
  const latestSugarStatus = latestSugar
    ? getSugarStatus(latestSugar.mmol, latestSugar.timing)
    : null;
  const chartReadings = [...state.sugarReadings].slice(0, 7).reverse();

  const currentHeroPlate = AI_PLATE_SAMPLES[activeAiSlide] ?? AI_PLATE_SAMPLES[0];

  function speakText(bnText: string, enText: string) {
    speakWarmFemaleVoice(isBn ? bnText : enText, {
      lang: isBn ? "bn" : "en",
      rate: 0.92,
    });
  }

  function addSimpleMeal(
    meal: FoodDiaryEntry["meal"],
    food: string,
    mealPortion: string
  ) {
    const slotMap = {
      Breakfast: "breakfast",
      Lunch: "lunch",
      Dinner: "dinner",
      Snack: "snack",
    } as const;
    void logMeal({
      mealSlot: slotMap[meal],
      adequacy: "full",
      foodNote: `${food}${mealPortion ? ` (${mealPortion})` : ""}`,
    });
    notify(isBn ? `${food} যোগ হয়েছে।` : `Added ${food} to today's meals.`);
  }

  function openAddMeal() {
    setEditingMeal(null);
    setMealType("Lunch");
    setMealAdequacy("full");
    setFoodName("");
    setPortion(isBn ? "১ বাটি" : "1 bowl");
    setMealModalOpen(true);
  }

  function openEditMeal(entry: FoodDiaryEntry) {
    setEditingMeal(entry);
    setMealType(entry.meal);
    setFoodName(entry.food);
    setPortion(entry.portion);
    setMealModalOpen(true);
  }

  function handleSaveMeal(e: React.FormEvent) {
    e.preventDefault();
    const cleanName = foodName.trim();
    if (!cleanName) return;
    if (editingMeal) {
      updateFoodEntry(editingMeal.id, {
        meal: mealType,
        food: cleanName,
        portion: portion.trim() || (isBn ? "১ বাটি" : "1 bowl"),
      });
    } else {
      const slotMap = {
        Breakfast: "breakfast",
        Lunch: "lunch",
        Dinner: "dinner",
        Snack: "snack",
      } as const;
      void logMeal({
        mealSlot: slotMap[mealType],
        adequacy: mealAdequacy,
        foodNote: `${cleanName}${portion.trim() ? ` (${portion.trim()})` : ""}`,
      });
      notify(isBn ? `${cleanName} যোগ হয়েছে।` : `Added ${cleanName} to today's meals.`);
    }
    setMealModalOpen(false);
  }

  function handleLogRecipe(recipe: ElderRecipe) {
    const title = isBn ? recipe.titleBn : recipe.title;
    addSimpleMeal(
      recipe.category === "snacks" ? "Snack" : "Lunch",
      title,
      isBn ? "১ বাটি" : "1 elder bowl"
    );
    setSelectedRecipe(null);
  }

  function handleLogDietSlot(slot: DailyDietSlot) {
    addSimpleMeal(
      slot.slot,
      isBn ? slot.mealBn : slot.mealEn,
      isBn ? slot.portionBn : slot.portionEn
    );
  }

  function handleLogAiPlate(plate: AiPlateSample) {
    addSimpleMeal(
      plate.meal,
      isBn ? plate.nameBn : plate.name,
      isBn ? "১ প্লেট" : "1 balanced plate"
    );
    setActiveTab("food");
  }

  function clearUploadedPhoto() {
    if (uploadedUrlRef.current) {
      URL.revokeObjectURL(uploadedUrlRef.current);
      uploadedUrlRef.current = null;
    }
    setUploadedPhotoUrl(null);
  }

  function handlePhotoUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (uploadedUrlRef.current) {
      URL.revokeObjectURL(uploadedUrlRef.current);
    }
    const nextUrl = URL.createObjectURL(file);
    uploadedUrlRef.current = nextUrl;
    setUploadedPhotoUrl(nextUrl);
    notify(isBn ? "প্লেটের ছবি প্রস্তুত হয়েছে" : "Plate photo ready");
    e.target.value = "";
  }

  function handleSaveSugar(e: React.FormEvent) {
    e.preventDefault();
    addSugarReading(sugarVal, sugarTiming);
    const st = getSugarStatus(sugarVal, sugarTiming);
    speakText(st.voiceBn, st.voiceEn);
    setSugarModalOpen(false);
  }

  const coTabs: {
    id: FoodTab;
    labelEn: string;
    labelBn: string;
    icon: React.ComponentType<{ className?: string; strokeWidth?: number }>;
  }[] = [
    { id: "food", labelEn: "Add Food", labelBn: "খাবার যোগ", icon: Utensils },
    {
      id: "diet",
      labelEn: "Diet & Recipes",
      labelBn: "ডায়েট",
      icon: Star,
    },
    { id: "scan", labelEn: "Scan Plate", labelBn: "স্ক্যান", icon: ScanLine },
    ...(showSugarAndHotlines
      ? [
          {
            id: "sugar" as const,
            labelEn: "Blood Sugar",
            labelBn: "সুগার",
            icon: Droplet,
          },
        ]
      : []),
  ];

  return (
    <div className="space-y-6 text-ink">
      {/* =================================================================
          1. MINIMAL TOP HEADER
         ================================================================= */}
      <header className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-[clamp(1.6rem,6.5vw,2.25rem)] font-extrabold tracking-tight text-ink leading-tight">
          {showSugarAndHotlines
            ? isBn
              ? "স্বাস্থ্য"
              : "Health"
            : isBn
              ? "খাবার"
              : "Food"}
        </h1>

        <div className="flex flex-wrap items-center gap-2">
          <span className="px-3.5 py-1.5 rounded-full bg-sage-soft border border-[#C6ECE0] text-xs font-bold text-[#156F5B]">
            {isBn ? "সুগার বান্ধব" : "Diabetic Safe"}
          </span>
          <span className="px-3.5 py-1.5 rounded-full bg-sky-soft border border-border-soft text-xs font-bold text-brand-ink">
            {isBn ? "কম লবণ · নরম" : "Low Salt · Soft"}
          </span>
        </div>
      </header>

      {/* =================================================================
          2. UNIFIED SKY-TO-MINT CO-TAB BAR (DESKTOP & MOBILE)
         ================================================================= */}
      <div
        role="tablist"
        aria-label={
          showSugarAndHotlines
            ? isBn
              ? "স্বাস্থ্য বিভাগ"
              : "Health sections"
            : isBn
              ? "খাবারের বিভাগ"
              : "Food sections"
        }
        className={`shongi-card rounded-[1.5rem] sm:rounded-[1.6rem] p-2 grid gap-1.5 ${
          showSugarAndHotlines
            ? "grid-cols-2 min-[520px]:grid-cols-4"
            : "grid-cols-3"
        }`}
      >
        {coTabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-13 sm:min-h-14 rounded-2xl px-2.5 sm:px-4 flex items-center justify-center gap-1.5 sm:gap-2 text-xs min-[360px]:text-sm min-w-0 transition-all cursor-pointer ${
                !showSugarAndHotlines ? "flex-col sm:flex-row" : ""
              } ${
                active
                  ? "elder-gradient text-white shadow-md font-extrabold"
                  : "bg-transparent text-ink-secondary hover:bg-sky-soft hover:text-ink font-bold"
              }`}
            >
              <Icon
                className={`h-4.5 w-4.5 shrink-0 ${
                  !active && tab.id === "scan" ? "text-brand-ink" : ""
                }`}
                strokeWidth={2.2}
              />
              <span className="leading-tight text-center break-words">
                {isBn ? tab.labelBn : tab.labelEn}
              </span>
            </button>
          );
        })}
      </div>

      {/* =================================================================
          CO-TAB 1: ADD FOOD (TODAY'S MEALS + WATER + GROCERY CALLS)
         ================================================================= */}
      {activeTab === "food" && (
        <section
          role="tabpanel"
          aria-label={isBn ? "খাবার যোগ" : "Add Food"}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start"
        >
          {/* Left: Clean Segmented Meal Arc + Water Row + Sky-Soft '+' Bar */}
          <div className="lg:col-span-5 shongi-peach-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-6 space-y-5">
            <h2 className="text-center text-base font-extrabold text-ink">
              {isBn ? "আজকের খাবার" : "Today's Meals"}
            </h2>

            <CalorieArc
              completed={Math.min(4, state.foodDiary.length)}
              goal={4}
              segments={8}
              dateLabel={dateLabel}
              valueLabel={
                isBn
                  ? `${state.foodDiary.length} / 4 বেলা`
                  : `${state.foodDiary.length} / 4 Meals`
              }
              subLabel={isBn ? "দৈনিক ৪ বেলা খাবার" : "Balanced daily meals"}
              ariaLabel={`${state.foodDiary.length} of 4 daily meals logged`}
            />

            {/* Single Calm Water Row */}
            <div className="rounded-2xl bg-surface border border-border-soft p-3.5 flex flex-wrap items-center justify-between gap-2.5">
              <div className="flex items-center gap-2.5 min-w-0">
                <Droplet className="h-5 w-5 text-brand-ink shrink-0" />
                <span className="text-sm sm:text-base font-bold text-ink">
                  {isBn
                    ? `পানি · ${state.vitals.waterCups}/${state.vitals.waterGoal} গ্লাস`
                    : `Water · ${state.vitals.waterCups}/${state.vitals.waterGoal} cups`}
                </span>
              </div>
              <button
                type="button"
                onClick={incrementWater}
                aria-label={
                  isBn ? "১ গ্লাস পানি যোগ করুন" : "Add 1 cup of water"
                }
                className="min-h-12 px-4 rounded-full bg-sky-soft hover:bg-peach border border-border-soft text-brand-ink text-sm font-extrabold cursor-pointer transition-colors shrink-0"
              >
                +1 💧
              </button>
            </div>

            {/* Primary Sky-to-Mint '+' Add Food Bar */}
            <button
              type="button"
              onClick={openAddMeal}
              className="w-full min-h-13 rounded-2xl elder-gradient elder-gradient-hover text-white font-extrabold text-base inline-flex items-center justify-center gap-2 shadow-sm transition-all cursor-pointer"
            >
              <Plus className="h-5 w-5 shrink-0" strokeWidth={2.4} />
              <span>{isBn ? "খাবার যোগ করুন" : "Add Food"}</span>
            </button>
          </div>

          {/* Right: Clean Meal Cards + Optional Grocery Call Bar */}
          <div className="lg:col-span-7 space-y-4">
            <div className="flex items-center justify-between gap-2 px-1">
              <div className="flex items-center gap-2">
                <h2 className="text-xl font-extrabold text-ink">
                  {isBn ? "আজ যা খেয়েছেন" : "Logged Today"}
                </h2>
                <span className="h-6 min-w-6 px-2 rounded-full bg-brand text-white text-xs font-bold inline-flex items-center justify-center">
                  {state.foodDiary.length}
                </span>
              </div>
            </div>

            {state.foodDiary.length === 0 ? (
              <div className="shongi-card rounded-[1.85rem] p-6 sm:p-7 text-center space-y-3">
                <p className="text-base font-bold text-ink-secondary">
                  {isBn
                    ? "আজ এখনো কোনো খাবার যোগ করা হয়নি"
                    : "No meals added yet today"}
                </p>
                <button
                  type="button"
                  onClick={openAddMeal}
                  className="min-h-12 px-6 rounded-full elder-gradient elder-gradient-hover text-white text-sm font-bold inline-flex items-center gap-1.5 shadow-sm cursor-pointer"
                >
                  <Plus className="h-4 w-4" />
                  <span>{isBn ? "প্রথম খাবার যোগ করুন" : "Add First Meal"}</span>
                </button>
              </div>
            ) : (
              <div className="space-y-3">
                {state.foodDiary.map((entry) => (
                  <article
                    key={entry.id}
                    className="shongi-card rounded-[1.5rem] sm:rounded-[1.75rem] p-3.5 sm:p-5 flex items-center justify-between gap-3"
                  >
                    <div className="flex items-center gap-3 sm:gap-3.5 min-w-0 flex-1">
                      <div className="relative h-12 w-12 sm:h-14 sm:w-14 rounded-full overflow-hidden border border-border-soft bg-canvas shrink-0">
                        {entry.image ? (
                          <Image
                            src={entry.image}
                            alt={entry.food}
                            fill
                            sizes="56px"
                            className="object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-brand">
                            <Utensils className="h-5 w-5" />
                          </div>
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <span className="text-xs font-extrabold uppercase tracking-wide text-brand-ink">
                          {entry.meal}
                        </span>
                        <p className="font-extrabold text-base sm:text-lg text-ink leading-snug line-clamp-2 break-words">
                          {entry.food}
                        </p>
                        <p className="text-xs sm:text-sm font-medium text-ink-secondary mt-0.5">
                          {entry.portion} · {entry.timeLabel}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      <button
                        type="button"
                        onClick={() => openEditMeal(entry)}
                        aria-label={`Edit ${entry.food}`}
                        className="min-h-12 min-w-12 rounded-full bg-canvas hover:bg-sky-soft border border-border-soft text-ink flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => deleteFoodEntry(entry.id)}
                        aria-label={`Remove ${entry.food}`}
                        className="min-h-12 min-w-12 rounded-full hover:bg-danger-soft text-ink-muted hover:text-danger flex items-center justify-center transition-colors cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}

            {/* Compact Grocery Hotline Call Bar */}
            {showSugarAndHotlines && (
              <div className="shongi-card rounded-[1.75rem] sm:rounded-[1.85rem] p-4 space-y-2.5">
                <p className="text-xs font-extrabold uppercase tracking-wider text-ink-secondary">
                  {isBn ? "বাজার হটলাইন কল" : "Food & Grocery Hotlines"}
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <a
                    href="tel:16469"
                    className="min-h-13 rounded-2xl bg-[#3B89DE] hover:bg-[#2F79CA] text-white px-4 py-2.5 flex items-center justify-center gap-2 font-bold text-sm sm:text-base text-center leading-snug shadow-xs"
                  >
                    <Phone className="h-4 w-4 shrink-0" />
                    <span>স্বপ্ন · Shwapno (16469)</span>
                  </a>
                  <a
                    href="tel:01933117755"
                    className="min-h-13 rounded-2xl bg-[#2FB69D] hover:bg-[#259F88] text-white px-4 py-2.5 flex items-center justify-center gap-2 font-bold text-sm sm:text-base text-center leading-snug shadow-xs"
                  >
                    <Phone className="h-4 w-4 shrink-0" />
                    <span>মীনা বাজার · 01933-117755</span>
                  </a>
                </div>
              </div>
            )}
          </div>
        </section>
      )}

      {/* =================================================================
          CO-TAB 2: DIET & RECIPES (SUB-TABS: RECIPES | DAILY DIET PLAN)
         ================================================================= */}
      {activeTab === "diet" && (
        <section
          role="tabpanel"
          aria-label={isBn ? "ডায়েট ও রেসিপি" : "Diet & Recipes"}
          className="space-y-5"
        >
          {/* Clean 2-Pill Inner Sub-Tab Switcher */}
          <div className="flex justify-center sm:justify-start">
            <div className="w-full sm:w-auto grid grid-cols-2 sm:inline-flex rounded-full bg-surface border border-border-soft p-1.5 gap-1 shadow-xs">
              <button
                type="button"
                onClick={() => setDietSubTab("recipes")}
                className={`min-h-12 px-4 sm:px-5 rounded-full text-sm font-bold transition-all cursor-pointer ${
                  dietSubTab === "recipes"
                    ? "elder-gradient text-white shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {isBn ? "রেসিপি" : "Recipes"}
              </button>
              <button
                type="button"
                onClick={() => setDietSubTab("plan")}
                className={`min-h-12 px-4 sm:px-5 rounded-full text-sm font-bold transition-all cursor-pointer ${
                  dietSubTab === "plan"
                    ? "elder-gradient text-white shadow-sm"
                    : "text-ink-secondary hover:text-ink"
                }`}
              >
                {isBn ? "দৈনিক ডায়েট" : "Daily Diet Plan"}
              </button>
            </div>
          </div>

          {dietSubTab === "recipes" ? (
            <div className="shongi-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-6 space-y-5">
              {/* Search Bar */}
              <div className="relative">
                <Search className="h-5 w-5 text-ink-muted absolute left-4 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder={
                    isBn
                      ? "নরম খাবার, মাছ, ডাল খুঁজুন..."
                      : "Search gentle meals, dal, fish..."
                  }
                  aria-label={isBn ? "রেসিপি খুঁজুন" : "Search recipes"}
                  className="w-full min-h-13 rounded-full bg-canvas border border-border-soft pl-12 pr-4 text-base text-ink placeholder:text-ink-muted shadow-xs"
                />
              </div>

              {/* Category Square Tiles */}
              <div className="flex items-center gap-3 overflow-x-auto snap-x snap-mandatory pb-2">
                {ELDER_RECIPE_CATEGORIES.map((cat) => {
                  const active = category === cat.id;
                  return (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setCategory(cat.id)}
                      className="flex flex-col items-center gap-1.5 min-w-16 shrink-0 snap-start cursor-pointer group"
                    >
                      <span
                        className={`h-16 w-16 rounded-2xl border flex items-center justify-center text-2xl transition-all shadow-xs ${
                          active
                            ? "bg-sky-soft border-brand ring-1 ring-brand/40 scale-[1.03]"
                            : "bg-canvas border-border-soft group-hover:bg-sky-soft"
                        }`}
                      >
                        <span aria-hidden="true">{cat.emoji}</span>
                      </span>
                      <span
                        className={`text-xs ${
                          active
                            ? "font-bold text-brand-ink"
                            : "font-medium text-ink-secondary"
                        }`}
                      >
                        {isBn ? cat.labelBn : cat.label}
                      </span>
                    </button>
                  );
                })}
              </div>

              {/* Header + Brand Count Pill + See All */}
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 min-w-0">
                  <h2 className="text-lg sm:text-xl font-extrabold text-ink">
                    {isBn ? "বয়স্কদের স্বাস্থ্যকর রেসিপি" : "Elder Recipes"}
                  </h2>
                  <span className="h-6 min-w-6 px-2 rounded-full bg-brand text-white text-xs font-bold inline-flex items-center justify-center shrink-0">
                    {filteredRecipes.length}
                  </span>
                </div>

                {filteredRecipes.length > 2 && (
                  <button
                    type="button"
                    onClick={() => setShowAllRecipes((v) => !v)}
                    className="text-sm font-semibold text-brand-ink hover:underline cursor-pointer min-h-12 px-2 shrink-0"
                  >
                    {showAllRecipes
                      ? isBn
                        ? "কম দেখুন"
                        : "Show less"
                      : isBn
                        ? "সব দেখুন"
                        : "See All"}
                  </button>
                )}
              </div>

              {/* Spacious White Bowl Cards */}
              {visibleRecipes.length === 0 ? (
                <div className="rounded-3xl bg-canvas border border-border-soft p-6 text-center space-y-2">
                  <p className="font-bold text-base text-ink">
                    {isBn ? "কোনো রেসিপি পাওয়া যায়নি" : "No matching recipes"}
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setCategory("all");
                      setSearch("");
                    }}
                    className="min-h-12 px-5 rounded-full elder-gradient text-white text-sm font-bold cursor-pointer"
                  >
                    {isBn ? "সব দেখুন" : "Reset filter"}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 sm:gap-5">
                  {visibleRecipes.map((recipe) => {
                    const isFav = state.favoriteRecipeIds.includes(recipe.id);
                    return (
                      <article
                        key={recipe.id}
                        className="bg-canvas rounded-[1.5rem] sm:rounded-[1.85rem] border border-border-soft shadow-xs p-4 sm:p-5 flex flex-col justify-between gap-4 hover:border-brand/40 transition-colors"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="font-extrabold text-base sm:text-lg text-ink leading-snug break-words">
                                {isBn ? recipe.titleBn : recipe.title}
                              </h3>
                              <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-ink-secondary mt-1">
                                <span className="h-5 w-5 rounded-full bg-brand text-white inline-flex items-center justify-center shrink-0">
                                  <Clock className="h-3 w-3" />
                                </span>
                                <span>
                                  {recipe.prepMinutes} {isBn ? "মি." : "min"}
                                </span>
                              </p>
                            </div>

                            <button
                              type="button"
                              onClick={() => toggleFavoriteRecipe(recipe.id)}
                              aria-label={
                                isFav
                                  ? `Remove ${recipe.title} from favorites`
                                  : `Save ${recipe.title} to favorites`
                              }
                              className="min-h-12 min-w-12 rounded-full hover:bg-surface flex items-center justify-center cursor-pointer shrink-0"
                            >
                              <Star
                                className={`h-5 w-5 transition-colors ${
                                  isFav
                                    ? "text-brand fill-brand"
                                    : "text-ink-muted"
                                }`}
                              />
                            </button>
                          </div>

                          <span className="inline-block px-2.5 py-0.5 rounded-full bg-sage-soft text-[#156F5B] text-xs font-bold">
                            {isBn ? recipe.dietTagBn : recipe.dietTag}
                          </span>
                        </div>

                        {/* Centered Overhead Bowl */}
                        <button
                          type="button"
                          onClick={() => setSelectedRecipe(recipe)}
                          className="relative mx-auto h-36 w-36 sm:h-44 sm:w-44 rounded-full overflow-hidden border-4 border-surface shadow-sm hover:scale-[1.03] transition-transform cursor-pointer"
                        >
                          <Image
                            src={recipe.image}
                            alt={isBn ? recipe.titleBn : recipe.title}
                            fill
                            sizes="180px"
                            className="object-cover"
                          />
                        </button>

                        {/* Metrics Row (Zero calories!) */}
                        <div className="space-y-3 pt-1">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2">
                              <span className="text-xs font-semibold text-ink-secondary">
                                {isBn ? "সহজ" : recipe.difficulty}
                              </span>
                              <div
                                className="flex items-center gap-1"
                                aria-label={`Difficulty ${recipe.difficultyLevel} of 5`}
                              >
                                {[1, 2, 3, 4, 5].map((bar) => (
                                  <span
                                    key={bar}
                                    className={`h-4.5 w-1.5 rounded-full ${
                                      bar <= recipe.difficultyLevel
                                        ? "bg-brand"
                                        : "bg-[#DCEEFB]"
                                    }`}
                                  />
                                ))}
                              </div>
                            </div>

                            <span className="text-sm sm:text-base font-extrabold text-ink">
                              {isBn ? recipe.shortTagBn : recipe.shortTag}
                            </span>
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <button
                              type="button"
                              onClick={() => setSelectedRecipe(recipe)}
                              className="min-h-12 rounded-full bg-sky-soft hover:bg-peach border border-border-soft text-sm font-bold text-brand-ink transition-colors cursor-pointer"
                            >
                              {isBn ? "বিস্তারিত" : "View"}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleLogRecipe(recipe)}
                              className="min-h-12 rounded-full elder-gradient elder-gradient-hover text-white text-sm font-bold transition-all cursor-pointer"
                            >
                              {isBn ? "+ যোগ করুন" : "+ Add"}
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div className="shongi-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-6 space-y-5">
              {/* Condition Filters */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-xl sm:text-2xl font-extrabold text-ink">
                    {isBn
                      ? "বয়স্কদের দৈনিক খাদ্যতালিকা"
                      : "Elder Daily Diet Plan"}
                  </h2>
                  <p className="text-sm font-medium text-ink-secondary">
                    {isBn
                      ? "৪ বেলা · নরম ও সহজপাচ্য খাবার"
                      : "Balanced 4 meals · gentle portions"}
                  </p>
                </div>

                <div className="flex flex-wrap gap-2">
                  {(
                    [
                      { id: "all", en: "All", bn: "সব" },
                      { id: "diabetic", en: "Diabetic", bn: "সুগার" },
                      { id: "bp", en: "High BP", bn: "প্রেশার" },
                      { id: "soft", en: "Soft Food", bn: "নরম" },
                    ] as const
                  ).map((pill) => {
                    const active = dietFilter === pill.id;
                    return (
                      <button
                        key={pill.id}
                        type="button"
                        onClick={() => setDietFilter(pill.id)}
                        className={`min-h-11 px-3.5 rounded-full text-sm font-bold transition-all cursor-pointer ${
                          active
                            ? "elder-gradient text-white shadow-sm"
                            : "bg-canvas border border-border-soft text-ink-secondary hover:bg-sky-soft"
                        }`}
                      >
                        {isBn ? pill.bn : pill.en}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* 4 Clean Elder Meal Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {ELDER_DAILY_DIET_PLAN.map((slot) => {
                  const tip =
                    dietFilter === "all"
                      ? isBn
                        ? slot.tipBn
                        : slot.tipEn
                      : isBn
                        ? slot.conditionTips[dietFilter].bn
                        : slot.conditionTips[dietFilter].en;

                  return (
                    <article
                      key={slot.id}
                      className="bg-canvas rounded-[1.5rem] sm:rounded-[1.75rem] border border-border-soft p-4 flex flex-col justify-between gap-3"
                    >
                      <div className="flex items-start gap-3">
                        <div className="relative h-14 w-14 rounded-full overflow-hidden border border-border-soft shrink-0">
                          <Image
                            src={slot.image}
                            alt={isBn ? slot.mealBn : slot.mealEn}
                            fill
                            sizes="56px"
                            className="object-cover"
                          />
                        </div>
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center justify-between gap-1.5">
                            <span className="text-xs font-extrabold text-brand-ink uppercase tracking-wide">
                              {isBn
                                ? slot.labelBn
                                : `${slot.labelEn} · ${slot.timeLabel}`}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-sage-soft text-[#156F5B] text-xs font-bold shrink-0">
                              {isBn ? slot.tagBn : slot.tagEn}
                            </span>
                          </div>
                          <h3 className="font-extrabold text-base text-ink leading-snug mt-0.5 break-words">
                            {isBn ? slot.mealBn : slot.mealEn}
                          </h3>
                          <p className="text-xs sm:text-sm font-semibold text-ink-secondary mt-0.5">
                            {isBn ? slot.portionBn : slot.portionEn}
                          </p>
                        </div>
                      </div>

                      <p className="rounded-xl bg-surface border border-border-soft px-3 py-2 text-xs sm:text-sm font-medium text-ink-secondary leading-relaxed">
                        {tip}
                      </p>

                      <div className="flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => speakText(slot.voiceBn, slot.voiceEn)}
                          aria-label={
                            isBn
                              ? `${slot.mealBn} শুনুন`
                              : `Listen to ${slot.mealEn}`
                          }
                          className="min-h-12 px-4 rounded-full bg-sky-soft hover:bg-peach text-brand-ink text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer"
                        >
                          <Volume2 className="h-4 w-4 shrink-0" />
                          <span>{isBn ? "শুনুন" : "Listen"}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => handleLogDietSlot(slot)}
                          className="min-h-12 px-4 rounded-full elder-gradient elder-gradient-hover text-white text-sm font-bold inline-flex items-center gap-1 cursor-pointer"
                        >
                          <Plus className="h-4 w-4 shrink-0" />
                          <span>{isBn ? "যোগ" : "+ Add"}</span>
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>

              {/* Eat Daily vs Limit Guide */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="rounded-2xl bg-sage-soft border border-[#C6ECE0] p-4 space-y-2.5">
                  <p className="text-sm font-extrabold text-[#22967D] flex items-center gap-1.5">
                    <Check className="h-4 w-4" />
                    <span>{isBn ? "প্রতিদিন খাবেন" : "Eat Daily"}</span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ELDER_DIET_RULES.eatMore.map((item) => (
                      <span
                        key={item.en}
                        className="px-2.5 py-1 rounded-full bg-surface text-xs font-bold text-ink border border-[#C6ECE0]"
                      >
                        {isBn ? item.bn : item.en}
                      </span>
                    ))}
                  </div>
                </div>

                <div className="rounded-2xl bg-danger-soft border border-[#F8D0D0] p-4 space-y-2.5">
                  <p className="text-sm font-extrabold text-danger flex items-center gap-1.5">
                    <X className="h-4 w-4" />
                    <span>
                      {isBn ? "কম খাবেন / এড়িয়ে চলুন" : "Limit / Avoid"}
                    </span>
                  </p>
                  <div className="flex flex-wrap gap-1.5">
                    {ELDER_DIET_RULES.limit.map((item) => (
                      <span
                        key={item.en}
                        className="px-2.5 py-1 rounded-full bg-surface text-xs font-bold text-ink border border-[#F8D0D0]"
                      >
                        {isBn ? item.bn : item.en}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
        </section>
      )}

      {/* =================================================================
          CO-TAB 3: SCAN PLATE (SINGLE CLEAN HERO CARD)
         ================================================================= */}
      {activeTab === "scan" && (
        <section
          role="tabpanel"
          aria-label={isBn ? "প্লেট স্ক্যান" : "Scan Plate"}
          className="max-w-xl mx-auto shongi-card rounded-[1.75rem] sm:rounded-[2.2rem] overflow-hidden"
        >
          <input
            ref={photoInputRef}
            type="file"
            accept="image/*"
            onChange={handlePhotoUpload}
            className="hidden"
          />

          <div className="relative w-full aspect-[4/3] sm:aspect-[16/9] bg-canvas overflow-hidden">
            {uploadedPhotoUrl ? (
              /* eslint-disable-next-line @next/next/no-img-element */
              <img
                src={uploadedPhotoUrl}
                alt={isBn ? "আপনার প্লেটের ছবি" : "Your uploaded plate"}
                className="h-full w-full object-cover"
              />
            ) : (
              <Image
                src={currentHeroPlate.image}
                alt={isBn ? currentHeroPlate.nameBn : currentHeroPlate.name}
                fill
                sizes="(max-width: 768px) 100vw, 600px"
                className="object-cover object-center transition-all duration-300"
              />
            )}

            <div className="pointer-events-none absolute inset-x-0 top-0 h-12 bg-gradient-to-b from-surface via-surface/55 to-transparent" />
            <div className="pointer-events-none absolute inset-x-0 bottom-0 h-28 bg-gradient-to-t from-surface via-surface/80 to-transparent" />

            {/* 3 Floating Quality Pins + Sky-Blue Anchor Dots */}
            {!uploadedPhotoUrl &&
              currentHeroPlate.pins.map((pin) => (
                <div
                  key={pin.labelEn}
                  className={`absolute ${pin.positionClass} flex flex-col items-center`}
                >
                  <span className="px-2 py-1 sm:px-3.5 sm:py-1.5 rounded-full bg-surface/95 backdrop-blur-xs border border-border-soft text-[11px] sm:text-sm font-extrabold text-ink shadow-sm whitespace-nowrap">
                    {isBn ? pin.labelBn : pin.labelEn}
                  </span>
                  <span className="w-px h-5 sm:h-11 bg-surface/90" />
                  <span className="h-2.5 w-2.5 rounded-full bg-brand ring-2 ring-surface shadow-xs" />
                </div>
              ))}
          </div>

          <div className="px-4 sm:px-6 pb-6 sm:pb-7 pt-1 text-center flex flex-col items-center gap-4">
            <span className="px-3.5 py-1 rounded-full bg-sage-soft text-[#156F5B] text-xs font-extrabold">
              {uploadedPhotoUrl
                ? isBn
                  ? "সুষম ও নিরাপদ"
                  : "Balanced Home Plate"
                : isBn
                  ? currentHeroPlate.safetyBadgeBn
                  : currentHeroPlate.safetyBadge}
            </span>

            <div className="space-y-1.5 max-w-md">
              <h2 className="text-[clamp(1.35rem,5.5vw,1.85rem)] font-extrabold text-ink leading-tight tracking-tight">
                {isBn
                  ? "সহজে খাবার যাচাই করুন"
                  : "Your Food, Checked Simply"}
              </h2>
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                {uploadedPhotoUrl
                  ? isBn
                    ? "আপনার প্লেটের ছবি প্রস্তুত — চাইলে আজকের খাবারে যোগ করুন।"
                    : "Your plate photo is ready to save to today's meals."
                  : isBn
                    ? `${currentHeroPlate.nameBn} — সুগার ও প্রেশারের জন্য নিরাপদ খাবার দেখুন।`
                    : `${currentHeroPlate.name} — gentle nutrition check without confusing numbers.`}
              </p>
            </div>

            {!uploadedPhotoUrl && (
              <div className="flex flex-wrap justify-center gap-2">
                {currentHeroPlate.items.map((it) => (
                  <span
                    key={it.label}
                    className="text-xs px-3 py-1 rounded-full bg-canvas border border-border-soft text-ink-secondary"
                  >
                    <strong className="text-ink">
                      {isBn ? it.labelBn : it.label}
                    </strong>{" "}
                    · {isBn ? it.benefitBn : it.benefit}
                  </span>
                ))}
              </div>
            )}

            {/* Interactive Carousel Dots (44x44px touch targets) */}
            <div className="flex items-center gap-1">
              {AI_PLATE_SAMPLES.map((sample, idx) => {
                const isActive = !uploadedPhotoUrl && idx === activeAiSlide;
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      clearUploadedPhoto();
                      setActiveAiSlide(idx);
                    }}
                    aria-label={`View sample ${sample.name}`}
                    className="min-h-12 min-w-12 inline-flex items-center justify-center cursor-pointer"
                  >
                    <span
                      className={`h-2.5 rounded-full transition-all ${
                        isActive
                          ? "w-6 bg-brand"
                          : "w-2.5 bg-border-soft hover:bg-ink-muted"
                      }`}
                    />
                  </button>
                );
              })}
            </div>

            {/* Clean Action Buttons */}
            <div className="w-full max-w-sm space-y-2.5 pt-1">
              <button
                type="button"
                onClick={() => photoInputRef.current?.click()}
                className="w-full min-h-13 rounded-full elder-gradient elder-gradient-hover text-white text-base font-bold transition-all cursor-pointer inline-flex items-center justify-center gap-2 shadow-sm"
              >
                <Camera className="h-4.5 w-4.5 shrink-0" />
                <span>
                  {isBn ? "প্লেটের ছবি আপলোড করুন" : "Upload Plate Photo"}
                </span>
              </button>

              <button
                type="button"
                onClick={() => {
                  if (uploadedPhotoUrl) {
                    addSimpleMeal(
                      "Lunch",
                      isBn ? "আমার প্লেটের খাবার" : "My Checked Plate",
                      isBn ? "১ প্লেট" : "1 balanced plate"
                    );
                    clearUploadedPhoto();
                    setActiveTab("food");
                  } else {
                    handleLogAiPlate(currentHeroPlate);
                  }
                }}
                className="w-full min-h-12 rounded-full bg-sky-soft hover:bg-peach border border-border-soft text-brand-ink text-sm font-extrabold transition-colors cursor-pointer inline-flex items-center justify-center gap-1.5"
              >
                <Sparkles className="h-4 w-4 shrink-0" />
                <span>{isBn ? "+ আমার খাবারে যোগ করুন" : "+ Add to My Food"}</span>
              </button>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================
          CO-TAB 4: BLOOD SUGAR TRACKER + GROCERY HOTLINES
         ================================================================= */}
      {showSugarAndHotlines && activeTab === "sugar" && (
        <section
          role="tabpanel"
          aria-label={isBn ? "রক্তের সুগার" : "Blood Sugar"}
          className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start"
        >
          {/* Left: Current Reading + 7-Reading Trend Chart + Log CTA */}
          <div className="lg:col-span-6 shongi-peach-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-6 space-y-5">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1.5 min-w-0">
                <div className="inline-flex items-center gap-2 text-sm font-bold text-ink-secondary">
                  <Droplet className="h-4.5 w-4.5 text-brand fill-brand/20 shrink-0" />
                  <span>
                    {isBn ? "রক্তের সুগার স্তর" : "Blood Sugar Level"}
                  </span>
                </div>

                {latestSugar && latestSugarStatus ? (
                  <>
                    <p className="text-[clamp(2.1rem,9vw,3rem)] font-extrabold text-brand tracking-tight leading-none tabular-nums">
                      {latestSugar.mmol.toFixed(1)}{" "}
                      <span className="text-lg font-bold text-ink-secondary">
                        mmol/L
                      </span>
                    </p>
                    <p className="text-sm font-bold text-ink-secondary">
                      ({Math.round(latestSugar.mmol * 18)} mg/dL)
                    </p>
                    <div className="flex flex-wrap items-center gap-2 pt-1">
                      <span
                        className={`px-3.5 py-1 rounded-full text-xs font-extrabold ${latestSugarStatus.badgeClass}`}
                      >
                        {isBn ? latestSugarStatus.bn : latestSugarStatus.label}
                      </span>
                      <span className="text-xs font-semibold text-ink-secondary">
                        {latestSugar.timing} · {latestSugar.timeLabel}
                      </span>
                    </div>
                  </>
                ) : (
                  <p className="text-base font-semibold text-ink-secondary">
                    {isBn ? "এখনো কোনো মাপ নেই" : "No reading yet"}
                  </p>
                )}
              </div>

              {latestSugar && latestSugarStatus && (
                <button
                  type="button"
                  aria-label={
                    isBn ? "রক্তের সুগার শুনুন" : "Hear blood sugar level"
                  }
                  onClick={() =>
                    speakText(
                      latestSugarStatus.voiceBn,
                      latestSugarStatus.voiceEn
                    )
                  }
                  className="min-h-12 px-4 rounded-full bg-surface border border-border-soft text-brand-ink text-sm font-bold inline-flex items-center gap-1.5 shadow-xs hover:bg-sky-soft cursor-pointer shrink-0"
                >
                  <Volume2 className="h-4 w-4 shrink-0" />
                  <span>{isBn ? "শুনুন" : "Listen"}</span>
                </button>
              )}
            </div>

            {chartReadings.length > 0 && (
              <div className="rounded-3xl bg-surface/95 border border-border-soft p-3.5 sm:p-4 space-y-2.5">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {isBn ? "সাম্প্রতিক সুগার ধারা" : "Recent Trend (mmol/L)"}
                </p>
                <div className="flex items-end justify-between gap-1 sm:gap-2 h-32 pt-1">
                  {chartReadings.map((r) => {
                    const st = getSugarStatus(r.mmol, r.timing);
                    const pct = Math.max(
                      22,
                      Math.min(100, Math.round((r.mmol / 14) * 100))
                    );
                    return (
                      <div
                        key={r.id}
                        className="flex-1 min-w-0 flex flex-col items-center justify-end gap-1 h-full"
                      >
                        <span className="text-[11px] font-extrabold text-ink tabular-nums">
                          {r.mmol.toFixed(1)}
                        </span>
                        <div className="w-full max-w-8 flex-1 flex items-end justify-center">
                          <span
                            style={{
                              height: `${pct}%`,
                              backgroundColor: st.barColor,
                            }}
                            className="w-full rounded-t-lg rounded-b-sm transition-all"
                          />
                        </div>
                        <span className="text-[10px] font-semibold text-ink-muted truncate max-w-full">
                          {r.timing === "After Meal"
                            ? "Meal"
                            : r.timing.slice(0, 4)}
                        </span>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Compact Safe Reference Pills */}
            <div className="flex flex-wrap gap-2">
              <span className="px-3 py-1.5 rounded-full bg-surface border border-border-soft text-xs font-bold text-ink-secondary">
                {isBn ? "খালি পেটে: ৪.০–৭.০" : "Fasting: 4.0–7.0 mmol/L"}
              </span>
              <span className="px-3 py-1.5 rounded-full bg-surface border border-border-soft text-xs font-bold text-ink-secondary">
                {isBn ? "খাওয়ার পর: < ৮.৫" : "After Meal: < 8.5 mmol/L"}
              </span>
            </div>

            <button
              type="button"
              onClick={() => setSugarModalOpen(true)}
              className="w-full min-h-14 rounded-full elder-gradient elder-gradient-hover text-white font-bold text-base flex items-center justify-center gap-2 shadow-md cursor-pointer"
            >
              <Plus className="h-5 w-5 shrink-0" />
              <span>
                {isBn ? "নতুন সুগার মাপ যোগ করুন" : "Log Blood Sugar"}
              </span>
            </button>
          </div>

          {/* Right: Spacious Sugar History + Grocery Hotlines */}
          <div className="lg:col-span-6 space-y-5">
            <div className="shongi-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-6 space-y-3.5">
              <h2 className="text-xl font-extrabold text-ink">
                {isBn ? "সুগার তালিকা" : "Sugar History"}
              </h2>

              <div className="space-y-2.5">
                {state.sugarReadings.slice(0, 6).map((item) => {
                  const st = getSugarStatus(item.mmol, item.timing);
                  return (
                    <div
                      key={item.id}
                      className="rounded-2xl bg-canvas border border-border-soft px-3.5 sm:px-4 py-3 flex flex-col min-[380px]:flex-row min-[380px]:items-center justify-between gap-2.5"
                    >
                      <div className="flex items-center gap-3 min-w-0 flex-1">
                        <span className="text-2xl font-extrabold text-brand shrink-0 tabular-nums">
                          {item.mmol.toFixed(1)}
                        </span>
                        <div className="min-w-0 flex-1">
                          <p className="font-bold text-sm text-ink break-words">
                            {item.timing} ·{" "}
                            <span className="text-ink-secondary font-semibold">
                              {Math.round(item.mmol * 18)} mg/dL
                            </span>
                          </p>
                          <p className="text-xs text-ink-muted">
                            {item.timeLabel}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center justify-end gap-1.5 shrink-0">
                        <span
                          className={`px-3 py-1 rounded-full text-xs font-extrabold ${st.badgeClass}`}
                        >
                          {isBn ? st.bn : st.label}
                        </span>
                        <button
                          type="button"
                          onClick={() => deleteSugarReading(item.id)}
                          aria-label={isBn ? "মুছুন" : "Delete reading"}
                          className="min-h-12 min-w-12 rounded-full hover:bg-danger-soft text-ink-muted hover:text-danger flex items-center justify-center cursor-pointer"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="shongi-card rounded-[1.75rem] sm:rounded-[2.2rem] p-4 sm:p-5 space-y-3">
              <h2 className="text-lg font-extrabold text-ink">
                {isBn ? "বাজার হটলাইন কল" : "Food & Grocery Hotlines"}
              </h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <a
                  href="tel:16469"
                  className="min-h-13 rounded-2xl bg-[#3B89DE] hover:bg-[#2F79CA] text-white px-4 py-3 flex items-center justify-center gap-2 font-bold text-sm sm:text-base text-center leading-snug shadow-xs"
                >
                  <Phone className="h-4 w-4 shrink-0" />
                  <span>স্বপ্ন · Shwapno (16469)</span>
                </a>
                <a
                  href="tel:01933117755"
                  className="min-h-13 rounded-2xl bg-[#2FB69D] hover:bg-[#259F88] text-white px-4 py-3 flex items-center justify-center gap-2 font-bold text-sm sm:text-base text-center leading-snug shadow-xs"
                >
                  <Phone className="h-4 w-4 shrink-0" />
                  <span>মীনা বাজার · 01933-117755</span>
                </a>
              </div>
            </div>
          </div>
        </section>
      )}

      {/* =================================================================
          SIMPLIFIED MODALS (ZERO CALORIES!)
         ================================================================= */}

      {/* Add / Edit Food Modal */}
      <Modal
        open={mealModalOpen}
        onClose={() => setMealModalOpen(false)}
        title={
          editingMeal
            ? isBn
              ? "খাবার সম্পাদনা"
              : "Edit Meal"
            : isBn
              ? "নতুন খাবার যোগ করুন"
              : "Add Food"
        }
      >
        <form onSubmit={handleSaveMeal} className="space-y-4">
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {(
              [
                { id: "Breakfast", bn: "নাশতা" },
                { id: "Lunch", bn: "দুপুর" },
                { id: "Dinner", bn: "রাত" },
                { id: "Snack", bn: "হালকা" },
              ] as const
            ).map((m) => (
              <button
                key={m.id}
                type="button"
                onClick={() => setMealType(m.id)}
                className={`min-h-12 rounded-full text-sm font-bold border transition-all cursor-pointer ${
                  mealType === m.id
                    ? "elder-gradient text-white border-transparent shadow-sm"
                    : "bg-canvas border-border-soft text-ink-secondary"
                }`}
              >
                {isBn ? m.bn : m.id}
              </button>
            ))}
          </div>

          {!editingMeal && (
            <div className="space-y-2">
              <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                {isBn ? "সহজ খাবার বেছে নিন" : "Quick Tap Elder Meals"}
              </p>
              <div className="flex flex-wrap gap-2">
                {ELDER_QUICK_PRESETS.map((preset) => {
                  const label = isBn ? preset.labelBn : preset.label;
                  const nextPortion = isBn ? preset.portionBn : preset.portion;
                  return (
                    <button
                      key={preset.label}
                      type="button"
                      onClick={() => {
                        setFoodName(label);
                        setPortion(nextPortion);
                      }}
                      className={`min-h-11 px-3 rounded-full border text-xs sm:text-sm font-bold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        foodName === label
                          ? "bg-sky-soft border-brand text-brand-ink"
                          : "bg-canvas border-border-soft text-ink hover:bg-sky-soft"
                      }`}
                    >
                      <span aria-hidden="true">{preset.emoji}</span>
                      <span>{label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          <label className="block space-y-1">
            <span className="text-sm font-bold text-ink">
              {isBn ? "খাবারের নাম" : "Meal Name"}
            </span>
            <input
              value={foodName}
              onChange={(e) => setFoodName(e.target.value)}
              required
              placeholder={
                isBn ? "যেমন: ভাপা মাছ, ডাল ও নরম ভাত" : "e.g. Steamed Fish & Dal"
              }
              className="w-full min-h-12 rounded-xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>

          <label className="block space-y-1">
            <span className="text-sm font-bold text-ink">
              {isBn ? "পরিমাণ" : "Portion"}
            </span>
            <input
              value={portion}
              onChange={(e) => setPortion(e.target.value)}
              placeholder={isBn ? "যেমন: ১ বাটি" : "e.g. 1 bowl"}
              className="w-full min-h-12 rounded-xl bg-canvas border border-border-soft px-4 text-base text-ink"
            />
          </label>

          {!editingMeal && (
            <div className="space-y-2">
              <span className="text-sm font-bold text-ink block">
                {isBn ? "আপনি কি পর্যাপ্ত খেয়েছেন?" : "Did you eat enough?"}
              </span>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {(
                  [
                    { id: "full", en: "Full meal", bn: "ভালোমতো খেয়েছি" },
                    { id: "light", en: "Light meal", bn: "অল্প খেয়েছি" },
                    { id: "skipped", en: "Skipped", bn: "খাওয়া হয়নি" },
                    { id: "unsure", en: "Unsure", bn: "নিশ্চিত নই" },
                  ] as const
                ).map((opt) => (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setMealAdequacy(opt.id)}
                    className={`min-h-11 px-2.5 rounded-xl border text-xs font-bold cursor-pointer ${
                      mealAdequacy === opt.id
                        ? "bg-brand text-white border-brand"
                        : "bg-canvas border-border-soft text-ink"
                    }`}
                  >
                    {isBn ? opt.bn : opt.en}
                  </button>
                ))}
              </div>
              <p className="text-xs text-ink-muted">
                {isBn
                  ? "শুধুমাত্র আপনার জানানো তথ্য সংরক্ষিত হয় — কোনো পুষ্টি হিসাব অনুমান করা হয় না।"
                  : "Saved strictly from your self-report — never calculated from photos or taps."}
              </p>
            </div>
          )}

          <div className="flex gap-2.5 pt-1">
            <button
              type="submit"
              className="flex-1 min-h-13 rounded-full elder-gradient elder-gradient-hover text-white font-bold transition-all cursor-pointer"
            >
              {editingMeal
                ? isBn
                  ? "পরিবর্তন সংরক্ষণ"
                  : "Save Changes"
                : isBn
                  ? "তালিকায় যোগ করুন"
                  : "Add Food"}
            </button>
            {editingMeal && (
              <button
                type="button"
                onClick={() => {
                  deleteFoodEntry(editingMeal.id);
                  setMealModalOpen(false);
                }}
                aria-label="Delete meal"
                className="min-h-13 px-4 rounded-full bg-danger-soft text-danger font-bold hover:bg-danger hover:text-white transition-colors cursor-pointer"
              >
                <Trash2 className="h-5 w-5" />
              </button>
            )}
          </div>
        </form>
      </Modal>

      {/* Recipe Detail Modal (Zero calories / macros) */}
      <Modal
        open={Boolean(selectedRecipe)}
        onClose={() => setSelectedRecipe(null)}
        title={
          selectedRecipe
            ? isBn
              ? selectedRecipe.titleBn
              : selectedRecipe.title
            : "Recipe"
        }
      >
        {selectedRecipe && (
          <div className="space-y-4">
            <div className="relative mx-auto h-36 w-36 sm:h-48 sm:w-48 rounded-full overflow-hidden border-4 border-sky-soft shadow-sm">
              <Image
                src={selectedRecipe.image}
                alt={isBn ? selectedRecipe.titleBn : selectedRecipe.title}
                fill
                sizes="192px"
                className="object-cover"
              />
            </div>

            <div className="text-center space-y-2">
              <span className="inline-block px-3 py-1 rounded-full bg-sage-soft text-[#156F5B] text-xs font-bold">
                {isBn ? selectedRecipe.safetyNoteBn : selectedRecipe.safetyNote}
              </span>
              <p className="text-sm sm:text-base text-ink-secondary leading-relaxed">
                {isBn
                  ? selectedRecipe.descriptionBn
                  : selectedRecipe.description}
              </p>
            </div>

            <div className="grid grid-cols-1 min-[360px]:grid-cols-3 gap-2 text-center">
              {selectedRecipe.highlights.map((hl) => (
                <div
                  key={hl.en}
                  className="rounded-2xl bg-sky-soft border border-border-soft p-2.5"
                >
                  <p className="font-extrabold text-xs sm:text-sm text-ink">
                    {isBn ? hl.bn : hl.en}
                  </p>
                </div>
              ))}
            </div>

            <div className="rounded-2xl bg-canvas border border-border-soft p-4 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-xs font-bold uppercase tracking-wider text-ink-muted">
                  {isBn ? "সহজ উপকরণ" : "Simple Ingredients"}
                </p>
                <button
                  type="button"
                  onClick={() =>
                    speakText(selectedRecipe.voiceBn, selectedRecipe.voiceEn)
                  }
                  className="min-h-11 px-3.5 rounded-full bg-surface border border-border-soft text-xs font-bold text-brand-ink inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Volume2 className="h-4 w-4" />
                  <span>{isBn ? "শুনুন" : "Listen"}</span>
                </button>
              </div>

              <ul className="space-y-1.5 text-sm text-ink">
                {(isBn
                  ? selectedRecipe.ingredientsBn
                  : selectedRecipe.ingredients
                ).map((ing) => (
                  <li key={ing}>• {ing}</li>
                ))}
              </ul>
            </div>

            <button
              type="button"
              onClick={() => handleLogRecipe(selectedRecipe)}
              className="w-full min-h-13 rounded-full elder-gradient elder-gradient-hover text-white font-bold transition-all cursor-pointer"
            >
              {isBn ? "+ আমার খাবারে যোগ করুন" : "+ Add to My Food"}
            </button>
          </div>
        )}
      </Modal>

      {/* Log Blood Sugar Modal */}
      {showSugarAndHotlines && (
        <Modal
          open={sugarModalOpen}
          onClose={() => setSugarModalOpen(false)}
          title={isBn ? "সুগার মাপ যোগ করুন" : "Log Blood Sugar"}
        >
          <form onSubmit={handleSaveSugar} className="space-y-6">
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: "Fasting", bn: "খালি পেটে" },
                  { id: "After Meal", bn: "খাওয়ার পর" },
                  { id: "Bedtime", bn: "রাতে" },
                ] as const
              ).map((slot) => (
                <button
                  key={slot.id}
                  type="button"
                  onClick={() => setSugarTiming(slot.id)}
                  className={`min-h-12 px-2 rounded-full text-xs sm:text-sm font-extrabold border transition-all cursor-pointer ${
                    sugarTiming === slot.id
                      ? "elder-gradient text-white border-transparent shadow-sm"
                      : "bg-canvas border-border-soft text-ink"
                  }`}
                >
                  {isBn ? slot.bn : slot.id}
                </button>
              ))}
            </div>

            <div className="rounded-3xl bg-canvas border border-border-soft p-3.5 sm:p-5 flex items-center justify-between gap-2 sm:gap-4">
              <button
                type="button"
                onClick={() =>
                  setSugarVal((v) =>
                    Math.max(2.0, Number((v - 0.2).toFixed(1)))
                  )
                }
                aria-label="Decrease sugar reading"
                className="h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-surface border border-border-soft text-ink flex items-center justify-center shadow-xs hover:bg-sky-soft cursor-pointer shrink-0"
              >
                <Minus className="h-6 w-6 sm:h-7 sm:w-7" />
              </button>

              <div className="text-center min-w-0">
                <p className="text-4xl sm:text-5xl font-extrabold text-brand leading-none tabular-nums">
                  {sugarVal.toFixed(1)}
                </p>
                <p className="text-xs sm:text-sm font-bold text-ink-secondary mt-1">
                  mmol/L ({Math.round(sugarVal * 18)} mg/dL)
                </p>
              </div>

              <button
                type="button"
                onClick={() =>
                  setSugarVal((v) =>
                    Math.min(25.0, Number((v + 0.2).toFixed(1)))
                  )
                }
                aria-label="Increase sugar reading"
                className="h-12 w-12 sm:h-14 sm:w-14 rounded-full bg-surface border border-border-soft text-ink flex items-center justify-center shadow-xs hover:bg-sky-soft cursor-pointer shrink-0"
              >
                <Plus className="h-6 w-6 sm:h-7 sm:w-7" />
              </button>
            </div>

            <button
              type="submit"
              className="w-full min-h-14 rounded-full elder-gradient elder-gradient-hover text-white font-extrabold text-lg shadow-md cursor-pointer"
            >
              {isBn ? "সংরক্ষণ করুন" : "Save Sugar Reading"}
            </button>
          </form>
        </Modal>
      )}
    </div>
  );
}
