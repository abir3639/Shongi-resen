/**
 * Curated Bangladesh Essential Medicine General Reference Overview.
 * - Clearly separated from the user's personal confirmed prescription instructions.
 * - Returns null honestly when a medicine is not in this curated general reference.
 * - Never scrapes restricted databases and never fabricates local brand details.
 */

import type { MedicineReferenceInfo } from "@/lib/domain/medicine-types";

const SOURCE_NAME =
  "Shongi Curated General Medicine Overview (WHO Essential Medicines & Bangladesh Formulary Reference)";
const LAST_UPDATED = "2026-12-01";

const REFERENCE_ENTRIES: MedicineReferenceInfo[] = [
  {
    genericName: "Amlodipine",
    commonBangladeshBrands: ["Amdocal", "Camlo", "Amlocard", "Norvasc"],
    dosageForms: ["Tablet"],
    generalUsesEn:
      "Commonly prescribed as a calcium channel blocker to help manage high blood pressure (hypertension) and certain types of chest pain (angina).",
    generalUsesBn:
      "উচ্চ রক্তচাপ (প্রেসার) এবং কিছু ক্ষেত্রে বুকের ব্যথা (অ্যানজাইনা) নিয়ন্ত্রণে রাখতে সাধারণত এই ওষুধ দেওয়া হয়।",
    storageGuidanceEn:
      "Store in a cool, dry place below 30°C away from direct sunlight and moisture.",
    storageGuidanceBn:
      "সরাসরি রোদ ও আর্দ্রতা থেকে দূরে, ঠান্ডা ও শুষ্ক জায়গায় (৩০°সে-এর নিচে) রাখুন।",
    commonSideEffectsEn: [
      "Mild ankle or foot swelling",
      "Light dizziness when standing up quickly",
      "Mild headache or flushing",
    ],
    commonSideEffectsBn: [
      "পায়ের গোড়ালিতে হালকা ফোলাভাব",
      "হঠাৎ উঠে দাঁড়ালে হালকা মাথা ঘোরা",
      "সামান্য মাথাব্যথা বা মুখ গরম লাগা",
    ],
    warningsEn: [
      "Do not stop taking blood pressure medicine abruptly without asking your doctor.",
      "Avoid doubling a dose if you forget one.",
    ],
    warningsBn: [
      "ডাক্তারের পরামর্শ ছাড়া হঠাৎ প্রেসারের ওষুধ বন্ধ করবেন না।",
      "এক বেলা ভুলে গেলে পরের বেলা দ্বিগুণ ডোজ খাবেন না।",
    ],
    pharmacistQuestionsEn: [
      "Should I monitor my blood pressure at home at a specific time?",
      "Are any of my other medicines also for blood pressure?",
    ],
    pharmacistQuestionsBn: [
      "বাসায় কোন সময়ে প্রেসার মাপা সবচেয়ে ভালো?",
      "আমার অন্য কোনো ওষুধের সাথে কি এই ওষুধের কোনো প্রতিক্রিয়া হতে পারে?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Metformin Hydrochloride",
    commonBangladeshBrands: ["Comet", "Metfo", "Glucophage", "Bigmet"],
    dosageForms: ["Tablet", "Extended-Release Tablet"],
    generalUsesEn:
      "Commonly prescribed first-line oral medicine to help manage blood sugar levels in Type 2 diabetes.",
    generalUsesBn:
      "টাইপ-২ ডায়াবেটিসে রক্তে শর্করার (চিনির) মাত্রা নিয়ন্ত্রণে রাখতে সাধারণত এই ওষুধ ব্যবহার করা হয়।",
    storageGuidanceEn:
      "Keep tightly closed in the original blister strip or bottle at room temperature away from humidity.",
    storageGuidanceBn:
      "মূল পাতা বা বোতলে মুখ বন্ধ করে ঘরের স্বাভাবিক তাপমাত্রায় শুষ্ক জায়গায় রাখুন।",
    commonSideEffectsEn: [
      "Mild stomach upset or nausea (often gentler when taken with or after food as directed)",
      "Metallic taste",
    ],
    commonSideEffectsBn: [
      "হালকা পেট খারাপ বা বমি বমি ভাব (সাধারণত ডাক্তারের নির্দেশমতো খাবারের সাথে বা পরে খেলে কম হয়)",
      "মুখে সামান্য অন্যরকম স্বাদ লাগা",
    ],
    warningsEn: [
      "Inform your doctor before contrast imaging scans or if you have kidney disease.",
      "Do not crush extended-release (XR/SR) tablets unless confirmed by a pharmacist.",
    ],
    warningsBn: [
      "কিডনির কোনো সমস্যা থাকলে বা কোনো স্ক্যান করার আগে ডাক্তারকে জানান।",
      "এক্সআর (XR/SR) ট্যাবলেট ফার্মাসিস্টের পরামর্শ ছাড়া গুঁড়ো বা অর্ধেক করবেন না।",
    ],
    pharmacistQuestionsEn: [
      "Is this immediate-release or extended-release (XR)?",
      "What should I do if I feel unwell or cannot eat?",
    ],
    pharmacistQuestionsBn: [
      "এটি কি সাধারণ ট্যাবলেট নাকি এক্সআর (XR)?",
      "কোনো দিন খাবার খেতে না পারলে এই ওষুধ কীভাবে খাব?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Esomeprazole",
    commonBangladeshBrands: ["Sergel", "Maxpro", "Nexum", "Esoral"],
    dosageForms: ["Capsule", "Tablet", "MUPS Tablet"],
    generalUsesEn:
      "Proton pump inhibitor (PPI) commonly used to reduce excess stomach acid, acid reflux, and protect the stomach lining.",
    generalUsesBn:
      "পাকস্থলীর অতিরিক্ত অ্যাসিড, গ্যাস্ট্রিক ও বুক জ্বালাপোড়া কমাতে সাধারণত এই ওষুধ দেওয়া হয়।",
    storageGuidanceEn:
      "Store in original moisture-proof blister pack below 30°C.",
    storageGuidanceBn:
      "মূল পাতার ভেতরে ৩০°সে-এর নিচে শুষ্ক স্থানে সংরক্ষণ করুন।",
    commonSideEffectsEn: ["Mild headache", "Occasional dry mouth or mild bloating"],
    commonSideEffectsBn: ["হালকা মাথাব্যথা", "মাঝে মাঝে মুখ শুকিয়ে যাওয়া বা পেট ফাঁপা"],
    warningsEn: [
      "Long-term use should be periodically reviewed by your doctor.",
      "Swallow enteric-coated capsules/tablets whole unless your pharmacist advises otherwise.",
    ],
    warningsBn: [
      "দীর্ঘদিন নিয়মিত খাওয়ার আগে ডাক্তারের সাথে মেয়াদ যাচাই করে নিন।",
      "ক্যাপসুল বা ট্যাবলেট না চিবিয়ে আস্ত গিলে খাবেন।",
    ],
    pharmacistQuestionsEn: [
      "How long before a meal should I take this?",
      "Do I need to continue this after the prescribed duration ends?",
    ],
    pharmacistQuestionsBn: [
      "খাবারের কতক্ষণ আগে এটি খাওয়া সবচেয়ে কার্যকর?",
      "প্রেসক্রিপশনের নির্ধারিত দিন শেষে কি এটি চালিয়ে যেতে হবে?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Paracetamol",
    commonBangladeshBrands: ["Napa", "Napa Extra", "Ace", "Fast", "Renova"],
    dosageForms: ["Tablet", "Syrup", "Suspension"],
    generalUsesEn:
      "Commonly used analgesic and antipyretic to help reduce fever and relieve mild to moderate pain.",
    generalUsesBn:
      "জ্বর কমাতে এবং হালকা থেকে মাঝারি মাথাব্যথা বা শরীর ব্যথা উপশমে সাধারণত ব্যবহৃত হয়।",
    storageGuidanceEn: "Store in a dry place away from heat and moisture.",
    storageGuidanceBn: "তাপ ও আর্দ্রতা থেকে দূরে শুষ্ক স্থানে রাখুন।",
    commonSideEffectsEn: [
      "Generally well tolerated at prescribed doses",
      "Rare skin rash (stop and ask a doctor if rash occurs)",
    ],
    commonSideEffectsBn: [
      "নির্ধারিত মাত্রায় সাধারণত নিরাপদ ও সহনীয়",
      "বিরল ক্ষেত্রে ত্বকে র‍্যাশ দেখা দিলে ডাক্তারের পরামর্শ নিন",
    ],
    warningsEn: [
      "Check other cold/pain medicines carefully to avoid accidentally taking two products containing Paracetamol.",
      "Do not exceed the daily maximum dose advised by your doctor.",
    ],
    warningsBn: [
      "অন্য কোনো জ্বর বা সর্দির ওষুধেও প্যারাসিটামল আছে কি না খেয়াল রাখুন, যাতে দুইবার খাওয়া না হয়।",
      "ডাক্তারের নির্ধারিত দৈনিক মাত্রার বেশি কখনো খাবেন না।",
    ],
    pharmacistQuestionsEn: [
      "Does any other medicine I am taking already contain paracetamol?",
      "What is the safe minimum gap between doses for me?",
    ],
    pharmacistQuestionsBn: [
      "আমার অন্য কোনো ওষুধে কি প্যারাসিটামল আছে?",
      "একটি ডোজ থেকে পরের ডোজের মধ্যে অন্তত কত ঘণ্টা বিরতি দিতে হবে?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Montelukast",
    commonBangladeshBrands: ["Monas", "Montair", "Montene", "Arokast"],
    dosageForms: ["Tablet", "Chewable Tablet"],
    generalUsesEn:
      "Leukotriene receptor antagonist used for ongoing asthma control and allergic rhinitis symptom relief.",
    generalUsesBn:
      "শ্বাসকষ্ট (অ্যাজমা) নিয়ন্ত্রণে এবং অ্যালার্জির উপসর্গ কমাতে সাধারণত এই ওষুধ দেওয়া হয়।",
    storageGuidanceEn: "Protect from light and moisture; store below 30°C.",
    storageGuidanceBn: "আলো ও আর্দ্রতা থেকে দূরে ৩০°সে-এর নিচে রাখুন।",
    commonSideEffectsEn: ["Mild headache", "Mild drowsiness or vivid dreams"],
    commonSideEffectsBn: ["হালকা মাথাব্যথা", "সামান্য ঘুম ঘুম ভাব"],
    warningsEn: [
      "Not a quick-relief inhaler for a sudden severe asthma attack — keep rescue instructions from your doctor handy.",
    ],
    warningsBn: [
      "হঠাৎ তীব্র শ্বাসকষ্টের তাৎক্ষণিক চিকিৎসার জন্য এটি নয় — জরুরি ক্ষেত্রে ডাক্তারের দেওয়া নির্দেশনা অনুসরণ করুন।",
    ],
    pharmacistQuestionsEn: [
      "Is evening the right time for my schedule?",
      "Should I continue taking it even when breathing feels normal?",
    ],
    pharmacistQuestionsBn: [
      "আমার জন্য রাতে ঘুমানোর আগে খাওয়াই কি সবচেয়ে ভালো?",
      "শ্বাসকষ্ট না থাকলেও কি নির্ধারিত দিন পর্যন্ত খেতে হবে?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Atorvastatin",
    commonBangladeshBrands: ["Atova", "Lipicon", "Taven", "Avas"],
    dosageForms: ["Tablet"],
    generalUsesEn:
      "Statin medicine commonly prescribed to help manage cholesterol levels and support cardiovascular health.",
    generalUsesBn:
      "রক্তের কোলেস্টেরল নিয়ন্ত্রণে রাখতে এবং হৃদযন্ত্রের সুরক্ষায় সাধারণত এই ওষুধ দেওয়া হয়।",
    storageGuidanceEn: "Keep in a cool, dry place below 30°C.",
    storageGuidanceBn: "ঠান্ডা ও শুষ্ক স্থানে ৩০°সে-এর নিচে রাখুন।",
    commonSideEffectsEn: [
      "Mild muscle ache (report persistent or severe muscle pain to your doctor)",
      "Mild digestive discomfort",
    ],
    commonSideEffectsBn: [
      "হালকা পেশি ব্যথা (তীব্র বা স্থায়ী পেশি ব্যথা হলে ডাক্তারকে জানান)",
      "সামান্য হজমের অস্বস্তি",
    ],
    warningsEn: [
      "Tell your doctor about unexplained muscle pain, weakness, or dark urine.",
    ],
    warningsBn: [
      "অকারণে পেশি ব্যথা বা দুর্বলতা বোধ করলে ডাক্তারের সাথে কথা বলুন।",
    ],
    pharmacistQuestionsEn: [
      "Should I take this at night or any fixed time each day?",
      "When should I next check my lipid profile?",
    ],
    pharmacistQuestionsBn: [
      "এটি কি রাতে খাওয়া ভালো নাকি দিনের নির্দিষ্ট যেকোনো সময়ে?",
      "পরবর্তী লিপিড প্রোফাইল পরীক্ষা কখন করা উচিত?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
  {
    genericName: "Losartan Potassium",
    commonBangladeshBrands: ["Angilock", "Osartan", "Losardil", "Prosan"],
    dosageForms: ["Tablet"],
    generalUsesEn:
      "Angiotensin II receptor blocker (ARB) commonly used to manage high blood pressure and protect kidney function in certain patients.",
    generalUsesBn:
      "উচ্চ রক্তচাপ নিয়ন্ত্রণে রাখতে এবং কিছু ক্ষেত্রে কিডনির সুরক্ষায় এই ওষুধ ব্যবহৃত হয়।",
    storageGuidanceEn: "Store below 30°C away from moisture.",
    storageGuidanceBn: "আর্দ্রতা থেকে দূরে ৩০°সে-এর নিচে রাখুন।",
    commonSideEffectsEn: ["Mild dizziness", "Mild fatigue"],
    commonSideEffectsBn: ["হালকা মাথা ঘোরা", "সামান্য ক্লান্তি"],
    warningsEn: [
      "Avoid potassium supplements or salt substitutes unless approved by your doctor.",
    ],
    warningsBn: [
      "ডাক্তারের পরামর্শ ছাড়া অতিরিক্ত পটাশিয়াম সাপ্লিমেন্ট খাবেন না।",
    ],
    pharmacistQuestionsEn: [
      "Should I take this at the same time every day?",
      "Could this interact with pain relievers (NSAIDs)?",
    ],
    pharmacistQuestionsBn: [
      "প্রতিদিন একই সময়ে খাওয়া কি জরুরি?",
      "ব্যথানাশক ওষুধের সাথে এটি কি সতর্কতার সাথে খেতে হবে?",
    ],
    sourceName: SOURCE_NAME,
    lastUpdated: LAST_UPDATED,
  },
];

export function lookupMedicineReference(
  brandOrGeneric: string | null | undefined,
  genericHint?: string | null
): MedicineReferenceInfo | null {
  const haystack = `${brandOrGeneric ?? ""} ${genericHint ?? ""}`
    .toLowerCase()
    .trim();
  if (!haystack) return null;

  for (const entry of REFERENCE_ENTRIES) {
    const genRoot = entry.genericName.toLowerCase().split(/\s+/)[0];
    if (haystack.includes(genRoot)) return entry;
    for (const brand of entry.commonBangladeshBrands) {
      const b = brand.toLowerCase();
      if (haystack.includes(b)) return entry;
    }
  }

  return null;
}
