export type DailyFunKind =
  | "riddle"
  | "proverb"
  | "gk"
  | "word"
  | "math"
  | "fact";

export interface DailyFunItem {
  id: string;
  kind: DailyFunKind;
  badgeEn: string;
  badgeBn: string;
  promptEn: string;
  promptBn: string;
  hintEn: string;
  hintBn: string;
  answerEn: string;
  answerBn: string;
  explanationEn: string;
  explanationBn: string;
}

export const DAILY_FUN_CATALOG: DailyFunItem[] = [
  {
    id: "riddle-comb",
    kind: "riddle",
    badgeEn: "Bengali Riddle",
    badgeBn: "বাংলা ধাঁধা",
    promptEn: "It has many teeth, yet it never bites. What is it?",
    promptBn: "দাঁত আছে, কিন্তু কামড়াতে পারে না। সেটা কী?",
    hintEn: "You use it every morning to tidy your hair.",
    hintBn: "প্রতিদিন সকালে চুল আঁচড়াতে লাগে।",
    answerEn: "A comb",
    answerBn: "চিরুনি",
    explanationEn: "A classic Bengali household riddle loved across generations!",
    explanationBn: "চিরুনির অনেক দাঁত থাকে, কিন্তু কখনো কামড়ায় না!",
  },
  {
    id: "riddle-umbrella",
    kind: "riddle",
    badgeEn: "Bengali Riddle",
    badgeBn: "বাংলা ধাঁধা",
    promptEn: "I open wide in the rain and sunshine, and rest folded by the door. What am I?",
    promptBn: "বৃষ্টি এলে মাথায় চড়ে, রোদেও ছায়া দেয় — ঘরে ফিরলে ভাঁজ হয়ে কোণে বসে থাকে। কী সেটি?",
    hintEn: "You carry it outside in monsoon.",
    hintBn: "বর্ষাকালে বাইরে বের হলেই হাতে নিতে হয়।",
    answerEn: "An umbrella",
    answerBn: "ছাতা",
    explanationEn: "An everyday companion in every monsoon season.",
    explanationBn: "বৃষ্টি আর রোদ — দুটো থেকেই রক্ষা করে প্রিয় ছাতা।",
  },
  {
    id: "proverb-patience",
    kind: "proverb",
    badgeEn: "Bengali Proverb",
    badgeBn: "প্রবাদ-প্রবচন",
    promptEn: "Complete the classic Bangla saying: “সবুরে ___ ফলে।”",
    promptBn: "প্রবাদটি সম্পূর্ণ করুন: “সবুরে ___ ফলে।”",
    hintEn: "A sweet fruit symbolizing patience's reward.",
    hintBn: "মিষ্টি এক ফলের নাম।",
    answerEn: "Meoa (Sweet fruit) — “সবুরে মেওয়া ফলে।”",
    answerBn: "মেওয়া — “সবুরে মেওয়া ফলে।”",
    explanationEn: "Patience always brings sweet rewards.",
    explanationBn: "ধৈর্য ধরলে তার ফল সব সময় মিষ্টি হয়।",
  },
  {
    id: "gk-national-flower",
    kind: "gk",
    badgeEn: "Gentle Quiz",
    badgeBn: "সাধারণ জ্ঞান",
    promptEn: "Which serene pond flower is the national flower of Bangladesh?",
    promptBn: "বাংলাদেশের জাতীয় ফুল কোনটি, যা পুকুর আর বিলে ফুটে থাকে?",
    hintEn: "It blooms white on calm water.",
    hintBn: "সাদা রঙের এই ফুল পানিতে ভেসে থাকে।",
    answerEn: "White Water Lily (Shapla)",
    answerBn: "সাদা শাপলা",
    explanationEn: "Shapla blooms gracefully across ponds and rivers in Bengal.",
    explanationBn: "সাদা শাপলা বাংলাদেশের খাল-বিল ও পুকুরের চিরচেনা সৌন্দর্য।",
  },
  {
    id: "math-tea-cups",
    kind: "math",
    badgeEn: "Light Math",
    badgeBn: "সহজ হিসাব",
    promptEn: "If you pour 3 cups of tea in the morning and 4 cups in the evening, how many cups of tea were shared today?",
    promptBn: "সকালে ৩ কাপ চা আর বিকেলে ৪ কাপ চা বানালে, সারা দিনে মোট কয় কাপ চা হলো?",
    hintEn: "Add 3 and 4 together.",
    hintBn: "৩ আর ৪ যোগ করুন।",
    answerEn: "7 cups of tea",
    answerBn: "৭ কাপ চা",
    explanationEn: "Nothing brings a family veranda together like warm tea!",
    explanationBn: "পরিবারের সবার সাথে এক কাপ চা দিনের সেরা আড্ডা।",
  },
  {
    id: "riddle-clock",
    kind: "riddle",
    badgeEn: "Bengali Riddle",
    badgeBn: "বাংলা ধাঁধা",
    promptEn: "It has hands that never clap, and it walks day and night without leaving the wall. What is it?",
    promptBn: "হাত আছে কিন্তু তালি দিতে পারে না, দিন-রাত চলে কিন্তু জায়গা ছেড়ে নড়ে না। কী সেটি?",
    hintEn: "Look at it to check the time.",
    hintBn: "সময় দেখার জন্য আমরা এর দিকে তাকাই।",
    answerEn: "A clock",
    answerBn: "ঘড়ি",
    explanationEn: "Tick-tock — keeping track of every family moment.",
    explanationBn: "ঘড়ির কাঁটা দিন-রাত ঘুরে আমাদের সময় বলে দেয়।",
  },
  {
    id: "word-autumn",
    kind: "word",
    badgeEn: "Word Joy",
    badgeBn: "শব্দের খেলা",
    promptEn: "Which Bengal season is famous for white Kashful swaying by the river under clear blue skies?",
    promptBn: "নীল আকাশে সাদা মেঘ আর নদীর ধারে কাশফুল — বাংলার কোন ঋতুর ছবি এটি?",
    hintEn: "It arrives right after the monsoon.",
    hintBn: "বর্ষাকালের ঠিক পরেই আসে।",
    answerEn: "Sharat (Autumn)",
    answerBn: "শরৎকাল",
    explanationEn: "Sharat brings cool breezes, kashful blossoms, and clear skies.",
    explanationBn: "শরৎকালের কাশফুল আর সাদা মেঘ বাংলার অপূর্ব রূপ।",
  },
  {
    id: "fact-honey",
    kind: "fact",
    badgeEn: "Daily Wonder",
    badgeBn: "জানা-অজানা",
    promptEn: "True or False: Pure natural honey kept tightly sealed can remain edible for thousands of years.",
    promptBn: "সত্য না মিথ্যা: খাঁটি মধু ভালোভাবে মুখ বন্ধ করে রাখলে বছরের পর বছর নষ্ট হয় না।",
    hintEn: "Archaeologists even found edible honey in ancient jars!",
    hintBn: "প্রাচীন মাটির পাত্রেও ভালো মধু পাওয়া গেছে।",
    answerEn: "True!",
    answerBn: "সত্য!",
    explanationEn: "Honey's natural low moisture and gentle acidity preserve it remarkably well.",
    explanationBn: "খাঁটি মধুতে পানির পরিমাণ খুব কম থাকায় তা দীর্ঘদিন ভালো থাকে।",
  },
  {
    id: "riddle-shadow",
    kind: "riddle",
    badgeEn: "Bengali Riddle",
    badgeBn: "বাংলা ধাঁধা",
    promptEn: "It walks beside you in the sun, disappears in the dark, and never makes a sound. What is it?",
    promptBn: "রোদে হাঁটলে সাথে সাথে চলে, অন্ধকারে হারিয়ে যায়, কখনো কোনো শব্দ করে না। কী সেটি?",
    hintEn: "Look down on the ground when standing in sunlight.",
    hintBn: "রোদে দাঁড়ালে মাটিতে দেখতে পাওয়া যায়।",
    answerEn: "Your shadow",
    answerBn: "ছায়া",
    explanationEn: "Always following quietly whenever light shines!",
    explanationBn: "আলো থাকলেই ছায়া আমাদের সঙ্গী হয়ে সাথে চলে।",
  },
  {
    id: "gk-pohela-boishakh",
    kind: "gk",
    badgeEn: "Culture & Heritage",
    badgeBn: "বাংলার ঐতিহ্য",
    promptEn: "Which fragrant white jasmine-like flower is woven into garlands for festive mornings in Bengal?",
    promptBn: "সাদা রঙের কোন মিষ্টি গন্ধযুক্ত ফুলের মালা বাংলার উৎসব আর সকালে খুব প্রিয়?",
    hintEn: "Its Bangla name starts with 'বে'.",
    hintBn: "নামটি শুরু হয় ‘বে’ দিয়ে।",
    answerEn: "Beli flower (Arabian Jasmine)",
    answerBn: "বেলি ফুল",
    explanationEn: "Beli garlands fill summer evenings with unforgettable fragrance.",
    explanationBn: "গরমের সন্ধ্যায় বেলি ফুলের সুবাস মন ভরিয়ে দেয়।",
  },
  {
    id: "math-mangoes",
    kind: "math",
    badgeEn: "Light Math",
    badgeBn: "সহজ হিসাব",
    promptEn: "A basket has 12 ripe mangoes. You share 5 with your grandchildren. How many remain in the basket?",
    promptBn: "ঝুড়িতে ১২টি পাকা আম ছিল। নাতি-নাতনিদের ৫টি দিলে ঝুড়িতে আর কয়টি আম থাকবে?",
    hintEn: "Subtract 5 from 12.",
    hintBn: "১২ থেকে ৫ বিয়োগ করুন।",
    answerEn: "7 mangoes",
    answerBn: "৭টি আম",
    explanationEn: "Summer mangoes always taste sweeter when shared with family.",
    explanationBn: "সবাই মিলে ভাগ করে খেলে পাকা আমের স্বাদ আরও বেড়ে যায়।",
  },
  {
    id: "proverb-unity",
    kind: "proverb",
    badgeEn: "Bengali Proverb",
    badgeBn: "প্রবাদ-প্রবচন",
    promptEn: "Complete the Bangla saying: “দশের লাঠি, একের ___।”",
    promptBn: "প্রবাদটি সম্পূর্ণ করুন: “দশের লাঠি, একের ___।”",
    hintEn: "When ten people carry a stick, it lifts one person's heavy load.",
    hintBn: "অর্থ হলো ভার বা বোঝা।",
    answerEn: "Bojha (Load) — “দশের লাঠি, একের বোঝা।”",
    answerBn: "বোঝা — “দশের লাঠি, একের বোঝা।”",
    explanationEn: "Together as a family, every burden becomes light.",
    explanationBn: "সবার সহযোগিতায় কঠিন কাজও সহজ হয়ে যায়।",
  },
];

export function getTodayFunIndex(localDate: string): number {
  let hash = 0;
  for (let i = 0; i < localDate.length; i++) {
    hash = (hash * 31 + localDate.charCodeAt(i)) % 997;
  }
  return hash % DAILY_FUN_CATALOG.length;
}
