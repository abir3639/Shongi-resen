const BANGLA_MONTHS = [
  "বৈশাখ",
  "জ্যৈষ্ঠ",
  "আষাঢ়",
  "শ্রাবণ",
  "ভাদ্র",
  "আশ্বিন",
  "কার্তিক",
  "অগ্রহায়ণ",
  "পৌষ",
  "মাঘ",
  "ফাল্গুন",
  "চৈত্র",
];

const BANGLA_MONTHS_EN = [
  "Boishakh",
  "Joishtho",
  "Asharh",
  "Srabon",
  "Bhadro",
  "Ashwin",
  "Kartik",
  "Ogrohayon",
  "Poush",
  "Magh",
  "Falgun",
  "Chaitra",
];

const BANGLA_DIGITS = ["০", "১", "২", "৩", "৪", "৫", "৬", "৭", "৮", "৯"];

export function toBanglaDigits(n: number | string): string {
  return String(n).replace(/\d/g, (d) => BANGLA_DIGITS[Number(d)] ?? d);
}

/**
 * Revised Bangladeshi Bengali Calendar (Bangla Academy standard).
 * Returns opt-in display label ONLY — canonical ISO/Gregorian dates remain authoritative
 * and medication schedules are NEVER altered by calendar preferences.
 */
export function formatOptInBengaliCalendarLabel(
  isoDate: string,
  lang: "en" | "bn"
): string {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate.trim());
  if (!m) return "";
  const year = Number(m[1]);
  const month = Number(m[2]); // 1..12
  const day = Number(m[3]);

  // Revised Bangla calendar starts April 14 (Boishakh 1)
  const isLeap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const monthLengths = [
    31, 31, 31, 31, 31, 31, // Boishakh..Ashwin (6 x 31)
    30, 30, 30, 30, // Kartik..Magh (4 x 30)
    isLeap ? 30 : 29, // Falgun
    30, // Chaitra
  ];

  const targetUtc = Date.UTC(year, month - 1, day);
  let boishakhStartUtc = Date.UTC(year, 3, 14); // April 14
  let banglaYear = year - 593;

  if (targetUtc < boishakhStartUtc) {
    boishakhStartUtc = Date.UTC(year - 1, 3, 14);
    banglaYear = year - 594;
  }

  let dayOffset = Math.floor((targetUtc - boishakhStartUtc) / 86_400_000);
  let bMonthIdx = 0;
  while (bMonthIdx < 11 && dayOffset >= monthLengths[bMonthIdx]) {
    dayOffset -= monthLengths[bMonthIdx];
    bMonthIdx++;
  }
  const bDay = dayOffset + 1;

  if (lang === "bn") {
    return `${toBanglaDigits(bDay)} ${BANGLA_MONTHS[bMonthIdx]} ${toBanglaDigits(banglaYear)} বঙ্গাব্দ`;
  }
  return `${bDay} ${BANGLA_MONTHS_EN[bMonthIdx]} ${banglaYear} BS`;
}

export function buildSafeWhatsAppShareUrl(previewText: string): string {
  return `https://wa.me/?text=${encodeURIComponent(previewText.trim())}`;
}
