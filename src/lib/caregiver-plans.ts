export type ShongiPlanCode = "free" | "family_plus" | "family_premium";

export interface ShongiPlanSpec {
  code: ShongiPlanCode;
  nameEn: string;
  nameBn: string;
  proposedMonthlyBdt: number; // Configurable proposed experiment price only — NOT published billing
  taglineEn: string;
  taglineBn: string;
  alwaysFreeCoreGuaranteed: boolean;
  entitlements: {
    coreCareAndContact: true;
    emergencySos: true;
    medicineReminders: true;
    privacyControlsAndExport: true;
    vaultStorageMb: number;
    advancedCoordination: boolean;
    customDoctorReports: boolean;
    extendedAiSummaries: boolean;
  };
  highlightsEn: string[];
  highlightsBn: string[];
}

export function isBillingPreviewEnabled(
  envVal: string | undefined = process.env.NEXT_PUBLIC_SHONGI_BILLING_PREVIEW
): boolean {
  return String(envVal ?? "").toLowerCase() === "true";
}

export const PROPOSED_SHONGI_PLANS: ShongiPlanSpec[] = [
  {
    code: "free",
    nameEn: "Free",
    nameBn: "ফ্রি",
    proposedMonthlyBdt: 0,
    taglineEn: "All essential family care, SOS, medicines, privacy & data export — always free.",
    taglineBn: "জরুরি SOS, ওষুধের রিমাইন্ডার, গোপনীয়তা নিয়ন্ত্রণ ও তথ্য এক্সপোর্ট সবসময় ফ্রি।",
    alwaysFreeCoreGuaranteed: true,
    entitlements: {
      coreCareAndContact: true,
      emergencySos: true,
      medicineReminders: true,
      privacyControlsAndExport: true,
      vaultStorageMb: 100,
      advancedCoordination: false,
      customDoctorReports: false,
      extendedAiSummaries: false,
    },
    highlightsEn: [
      "Core parent & caregiver care workspace",
      "Emergency SOS & multi-sibling response",
      "Medicine schedules, reminders & full privacy controls",
      "Scoped data export & account deletion anytime",
    ],
    highlightsBn: [
      "অভিভাবক ও যত্নকারীর মূল যত্ন সুবিধা",
      "জরুরি SOS ও পরিবারের সমন্বয়",
      "ওষুধের সময়সূচী, রিমাইন্ডার ও সম্পূর্ণ গোপনীয়তা নিয়ন্ত্রণ",
      "যেকোনো সময় নিজের তথ্য এক্সপোর্ট",
    ],
  },
  {
    code: "family_plus",
    nameEn: "Family Plus",
    nameBn: "ফ্যামিলি প্লাস",
    proposedMonthlyBdt: 249,
    taglineEn: "Proposed internal experiment for extended vault storage & shared coordination.",
    taglineBn: "বর্ধিত ভল্ট স্টোরেজ ও উন্নত সমন্বয়ের প্রস্তাবিত অভ্যন্তরীণ প্রিভিউ।",
    alwaysFreeCoreGuaranteed: true,
    entitlements: {
      coreCareAndContact: true,
      emergencySos: true,
      medicineReminders: true,
      privacyControlsAndExport: true,
      vaultStorageMb: 2048,
      advancedCoordination: true,
      customDoctorReports: true,
      extendedAiSummaries: false,
    },
    highlightsEn: [
      "Everything in Free",
      "Extended Health Vault document archive (2 GB)",
      "Custom multi-section Bengali Doctor Visit PDF templates",
      "Multi-household task & travel handover coordination",
    ],
    highlightsBn: [
      "ফ্রি প্ল্যানের সব সুবিধা",
      "বর্ধিত স্বাস্থ্য ভল্ট স্টোরেজ (২ জিবি)",
      "কাস্টম বাংলা ডাক্তার সাক্ষাৎ PDF রিপোর্ট",
      "একাধিক পরিবার ও ভ্রমণ কভারেজ সমন্বয়",
    ],
  },
  {
    code: "family_premium",
    nameEn: "Family Premium",
    nameBn: "ফ্যামিলি প্রিমিয়াম",
    proposedMonthlyBdt: 499,
    taglineEn: "Proposed internal experiment with expanded vault & additional AI summaries.",
    taglineBn: "সর্বাধিক ভল্ট স্টোরেজ ও অতিরিক্ত AI সারাংশের প্রস্তাবিত অভ্যন্তরীণ প্রিভিউ।",
    alwaysFreeCoreGuaranteed: true,
    entitlements: {
      coreCareAndContact: true,
      emergencySos: true,
      medicineReminders: true,
      privacyControlsAndExport: true,
      vaultStorageMb: 10240,
      advancedCoordination: true,
      customDoctorReports: true,
      extendedAiSummaries: true,
    },
    highlightsEn: [
      "Everything in Family Plus",
      "Expanded family archive & vault storage (10 GB)",
      "Additional consented bilingual/Banglish AI Insights summaries",
      "No checkout or limits enforced while in preview",
    ],
    highlightsBn: [
      "ফ্যামিলি প্লাসের সব সুবিধা",
      "বর্ধিত পারিবারিক আর্কাইভ ও ভল্ট (১০ জিবি)",
      "অতিরিক্ত অনুমোদিত বাংলা/Banglish AI সারাংশ",
      "প্রিভিউ চলাকালীন কোনো পেমেন্ট বা সীমাবদ্ধতা নেই",
    ],
  },
];

export function resolvePlanEntitlements(planCode: ShongiPlanCode = "free") {
  const plan =
    PROPOSED_SHONGI_PLANS.find((p) => p.code === planCode) ??
    PROPOSED_SHONGI_PLANS[0];
  return {
    plan,
    checkoutAvailable: false, // Hidden until a real billing provider & commercial decision exist
    limitsEnforced: false, // Never impose limits on existing users during preview
  };
}
