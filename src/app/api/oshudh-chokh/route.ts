import { NextResponse } from "next/server";

interface ActiveMedicationInput {
  label: string;
  genericName: string;
}

interface ScanRequestBody {
  imageBase64?: string;
  mimeType?: string;
  sampleId?: string;
  activeMedications?: ActiveMedicationInput[];
}

export interface MedicineScanResult {
  brandName: string;
  genericName: string;
  strength: string;
  purposeBn: string;
  purposeEn: string;
  dosageBn: string;
  mealTimingBn: string;
  spokenSummaryBn: string;
  source: "gemini" | "catalog";
  duplicateWarning: {
    isDuplicate: boolean;
    matchedActiveBrand?: string;
    sharedGeneric?: string;
    warningBn?: string;
    warningEn?: string;
  };
}

const BD_MEDICINE_CATALOG: Record<
  string,
  Omit<MedicineScanResult, "source" | "duplicateWarning">
> = {
  amdocal: {
    brandName: "Amdocal 5mg (Square)",
    genericName: "Amlodipine",
    strength: "5 mg",
    purposeBn: "উচ্চ রক্তচাপ (প্রেসার) নিয়ন্ত্রণে রাখার ওষুধ",
    purposeEn: "Blood pressure control (Calcium channel blocker)",
    dosageBn: "দিনে ১ বার, ১টি ট্যাবলেট",
    mealTimingBn: "সকালে নাশতার পরে খাওয়া ভালো",
    spokenSummaryBn:
      "এটি অ্যামডোকাল ৫ মিলিগ্রাম। এর মূল উপাদান অ্যামলোডিপিন, যা উচ্চ রক্তচাপ বা প্রেসার নিয়ন্ত্রণের ওষুধ। সাধারণত দিনে একবার, নাশতার পরে একটি ট্যাবলেট খেতে হয়।",
  },
  comet: {
    brandName: "Comet 500mg (Square)",
    genericName: "Metformin Hydrochloride",
    strength: "500 mg",
    purposeBn: "ডায়াবেটিস বা রক্তে চিনির মাত্রা নিয়ন্ত্রণের ওষুধ",
    purposeEn: "Blood sugar control for Type 2 Diabetes",
    dosageBn: "ডাক্তারের নির্দেশ অনুযায়ী দিনে ১ বা ২ বার",
    mealTimingBn: "ভরা পেটে বা খাবারের সাথে সাথে খাবেন",
    spokenSummaryBn:
      "এটি কমেট ৫০০ মিলিগ্রাম। এর মূল উপাদান মেটফরমিন, যা ডায়াবেটিস বা রক্তে চিনি নিয়ন্ত্রণের ওষুধ। এটি সবসময় ভরা পেটে বা খাবারের সাথে খেতে হয়।",
  },
  sergel: {
    brandName: "Sergel 20mg (Healthcare)",
    genericName: "Esomeprazole",
    strength: "20 mg",
    purposeBn: "গ্যাস্ট্রিক, অ্যাসিডিটি ও বুক জ্বালাপোড়া কমানোর ওষুধ",
    purposeEn: "Acid reflux and gastric protection",
    dosageBn: "দিনে ১ বা ২ বার, ১টি ক্যাপসুল",
    mealTimingBn: "খাবারের ৩০ মিনিট আগে খালি পেটে খাবেন",
    spokenSummaryBn:
      "এটি সার্জেল ২০ মিলিগ্রাম। এর মূল উপাদান ইসোমিপ্রাজল, যা গ্যাস্ট্রিক ও অ্যাসিডিটি কমানোর ওষুধ। এটি খাবারের আধা ঘণ্টা আগে খালি পেটে খেতে হয়।",
  },
  napa: {
    brandName: "Napa Extra (Beximco)",
    genericName: "Paracetamol + Caffeine",
    strength: "500 mg + 65 mg",
    purposeBn: "জ্বর ও হালকা মাথাব্যথা বা শরীর ব্যথা কমানোর ওষুধ",
    purposeEn: "Fever and mild headache / body pain relief",
    dosageBn: "প্রয়োজনে ভরা পেটে ১টি ট্যাবলেট",
    mealTimingBn: "অবশ্যই কিছু খাওয়ার পর (ভরা পেটে) খাবেন",
    spokenSummaryBn:
      "এটি নাপা এক্সট্রা। এর মূল উপাদান প্যারাসিটামল ও ক্যাফেইন, যা জ্বর ও শরীর ব্যথা কমায়। প্রয়োজনে কিছু খাওয়ার পর ভরা পেটে এটি খাবেন।",
  },
};

function checkDuplicateGeneric(
  scannedGeneric: string,
  scannedBrand: string,
  activeMeds: ActiveMedicationInput[]
): MedicineScanResult["duplicateWarning"] {
  const normScanned = scannedGeneric.toLowerCase();
  const scannedTokens = normScanned
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 5);

  for (const med of activeMeds) {
    const normActive = `${med.genericName} ${med.label}`.toLowerCase();
    const shared = scannedTokens.find((token) => normActive.includes(token));
    if (shared) {
      return {
        isDuplicate: true,
        matchedActiveBrand: med.label,
        sharedGeneric: med.genericName || scannedGeneric,
        warningBn: `সাবধান! এই ওষুধটি (${scannedBrand}) এবং আপনার চালু থাকা ওষুধ (${med.label})-এর মূল উপাদান একই (${med.genericName || scannedGeneric})। দুই ডাক্তারের একই ওষুধ একসাথে খাবেন না—অনুগ্রহ করে ডাক্তার বা পরিবারের সাথে কথা বলুন!`,
        warningEn: `Duplicate Generic Alert! ${scannedBrand} contains the same active ingredient (${med.genericName || scannedGeneric}) as your current medicine (${med.label}). Do not take both together—check with your doctor.`,
      };
    }
  }

  return { isDuplicate: false };
}

export async function POST(request: Request) {
  let body: ScanRequestBody;
  try {
    body = (await request.json()) as ScanRequestBody;
  } catch {
    return NextResponse.json({ error: "Invalid request" }, { status: 400 });
  }

  const activeMeds = Array.isArray(body.activeMedications)
    ? body.activeMedications
    : [];

  // 1. Sample Bangladesh Medicine Strip (instant reliable demo & testing)
  if (body.sampleId && BD_MEDICINE_CATALOG[body.sampleId]) {
    const item = BD_MEDICINE_CATALOG[body.sampleId];
    const duplicateWarning = checkDuplicateGeneric(
      item.genericName,
      item.brandName,
      activeMeds
    );
    return NextResponse.json<MedicineScanResult>({
      ...item,
      source: "catalog",
      duplicateWarning,
    });
  }

  // 2. Live Camera / Uploaded Photo via Gemini Multimodal AI (if active key)
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const rawModel = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";
  const model = rawModel.toLowerCase().includes("-tts")
    ? "gemini-3.5-flash-lite"
    : rawModel;

  if (body.imageBase64 && apiKey) {
    const prompt = [
      "You are Oshudh-Chokh, a Bangla medicine strip and prescription reader for elderly parents in Bangladesh.",
      "Examine the medicine strip or prescription photo carefully.",
      "Return ONLY valid JSON with these exact keys:",
      '{"brandName":"","genericName":"","strength":"","purposeBn":"","purposeEn":"","dosageBn":"","mealTimingBn":"","spokenSummaryBn":""}',
      "Write purposeBn, dosageBn, mealTimingBn, and spokenSummaryBn in clear, warm, plain everyday Bangla (no markdown, no asterisks).",
      "If the image is unclear, politely state that in spokenSummaryBn and set genericName to 'Unknown'.",
    ].join("\n");

    const base64Clean = body.imageBase64.replace(/^data:[^;]+;base64,/, "");
    const mimeType = body.mimeType || "image/jpeg";

    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      model
    )}:generateContent?key=${encodeURIComponent(apiKey)}`;

    try {
      const res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          contents: [
            {
              role: "user",
              parts: [
                { text: prompt },
                { inlineData: { mimeType, data: base64Clean } },
              ],
            },
          ],
          generationConfig: {
            temperature: 0.2,
            responseMimeType: "application/json",
          },
        }),
        signal: AbortSignal.timeout(18000),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          candidates?: { content?: { parts?: { text?: string }[] } }[];
        };
        const rawText = data.candidates?.[0]?.content?.parts?.[0]?.text ?? "";
        const parsed = JSON.parse(rawText) as Partial<
          Omit<MedicineScanResult, "source" | "duplicateWarning">
        >;
        if (parsed.brandName || parsed.genericName) {
          const brandName = parsed.brandName || "Scanned Medicine";
          const genericName = parsed.genericName || "Unknown";
          const duplicateWarning = checkDuplicateGeneric(
            genericName,
            brandName,
            activeMeds
          );
          return NextResponse.json<MedicineScanResult>({
            brandName,
            genericName,
            strength: parsed.strength || "",
            purposeBn:
              parsed.purposeBn || "ডাক্তারের পরামর্শ অনুযায়ী নির্ধারিত ওষুধ",
            purposeEn: parsed.purposeEn || "Prescribed medication",
            dosageBn: parsed.dosageBn || "প্রেসক্রিপশন অনুযায়ী খাবেন",
            mealTimingBn: parsed.mealTimingBn || "ডাক্তারের নির্দেশ অনুযায়ী",
            spokenSummaryBn:
              parsed.spokenSummaryBn ||
              `এটি ${brandName}, মূল উপাদান ${genericName}। অনুগ্রহ করে ডাক্তারের নিয়ম অনুযায়ী খাবেন।`,
            source: "gemini",
            duplicateWarning,
          });
        }
      }
    } catch {
      // Fall through cleanly to local catalog simulation for camera demo
    }
  }

  // Honest error/unconfigured state for live photo scans — NEVER fabricate fake medicine OCR results!
  if (!apiKey) {
    return NextResponse.json(
      {
        error:
          "AI strip scanning requires GEMINI_API_KEY configured on the server. Please verify the printed strip manually or use Osudh Chokh manual review.",
        errorBn:
          "এআই ওষুধ স্ক্যান চালু করতে সার্ভারে GEMINI_API_KEY যুক্ত করতে হবে। অনুগ্রহ করে সরাসরি পাতার লেখা দেখুন বা নিজ হাতে যাচাই করুন।",
        aiConfigured: false,
        source: "unconfigured",
      },
      { status: 503 }
    );
  }

  return NextResponse.json(
    {
      error:
        "Could not read the uploaded medicine photo clearly right now. Please retake in bright light or check with a pharmacist.",
      errorBn:
        "এই মুহূর্তে ছবিটি পরিষ্কারভাবে পড়া যায়নি। উজ্জ্বল আলোতে আবার ছবি তুলুন বা ফার্মাসিস্টের সাথে যাচাই করুন।",
      aiConfigured: true,
      source: "provider_error",
    },
    { status: 502 }
  );
}
