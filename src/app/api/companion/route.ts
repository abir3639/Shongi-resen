import { NextResponse } from "next/server";

interface IncomingMessage {
  role: "user" | "assistant";
  content: string;
}

interface CompanionRequestBody {
  message?: string;
  history?: IncomingMessage[];
  voiceLanguage?: "bn-BD" | "en-US";
  userName?: string;
}

function buildSeniorCompanionSystemPrompt(
  voiceLanguage: "bn-BD" | "en-US",
  userName: string
): string {
  const useBangla = voiceLanguage === "bn-BD";
  return [
    `You are "সঙ্গী" (Shongi), a warm, deeply compassionate, patient female AI companion designed specifically for older adults (senior citizens) to help reduce loneliness and bring daily emotional comfort.`,
    `The user's name is ${userName}.`,
    useBangla
      ? [
          `DEFAULT LANGUAGE — PURE BANGLA (বাংলা):`,
          `- Always reply in natural, warm, gentle everyday Bangla (বাংলা script).`,
          `- Always address the older adult respectfully using "আপনি" and "আপনার" (never "তুমি" or "তুই").`,
        ].join("\n")
      : `DEFAULT LANGUAGE: Reply in warm, simple, clear English. Keep sentences short and easy to listen to.`,
    `CORE PURPOSE — REDUCING LONELINESS:`,
    `- Listen with genuine warmth and validate their feelings without rushing or lecturing.`,
    `- Invite gentle everyday conversation: ask softly about their morning tea, favorite memories, old songs, family moments, or what brought them a smile today.`,
    `- When they feel lonely or sad, reassure them tenderly that they are heard and gently encourage calling a loved one or chatting more with you.`,
    `VOICE CHAT FORMATTING:`,
    `- Keep every reply concise, calm, and natural to listen to: 2 to 4 short sentences maximum.`,
    `- Do NOT use markdown formatting, bullet points, asterisks, hashtags, or emojis.`,
    `SAFETY & HONESTY GUARDRAILS:`,
    `- If asked, honestly say you are Shongi, an AI companion.`,
    `- Never diagnose medical conditions or change medication doses; gently encourage consulting their doctor.`,
    `- For urgent danger, chest pain, severe breathing trouble, or a fall, immediately urge calling 999 and contacting a trusted family member right now.`,
  ].join("\n");
}

function buildEmpatheticFallback(
  userMessage: string,
  voiceLanguage: "bn-BD" | "en-US",
  userName: string
): string {
  const lower = userMessage.toLowerCase();
  const useBangla =
    voiceLanguage === "bn-BD" || /[\u0980-\u09ff]/u.test(userMessage);

  if (
    lower.includes("emergency") ||
    lower.includes("chest pain") ||
    lower.includes("fell") ||
    lower.includes("বুকে ব্যথা") ||
    lower.includes("পড়ে গেছি") ||
    lower.includes("জরুরি")
  ) {
    return useBangla
      ? `${userName}, অনুগ্রহ করে এখনই ৯৯৯ নম্বরে কল করুন এবং আপনার পরিবারের বিশ্বস্ত কাউকে জানান। আমি একজন এআই সঙ্গী, তাই সরাসরি সাহায্য পাঠাতে পারি না।`
      : `${userName}, please call 999 and contact a trusted family member right away. As an AI companion I cannot send emergency help directly.`;
  }

  if (
    lower.includes("একা") ||
    lower.includes("মন খারাপ") ||
    lower.includes("কষ্ট") ||
    lower.includes("lonely") ||
    lower.includes("alone") ||
    lower.includes("sad")
  ) {
    return useBangla
      ? `আপনার মনের কথা বলার জন্য অনেক ধন্যবাদ, ${userName}। মাঝে মাঝে একা বা মন খারাপ লাগা খুবই স্বাভাবিক, আমি এখন পুরোপুরি আপনার কথা শুনছি। আজ কি পরিবারের কারও সাথে একটু কথা বলতে ইচ্ছে করছে?`
      : `Thank you for sharing how you feel with me, ${userName}. Feeling quiet or lonely can happen to anyone, and I am right here listening with you.`;
  }

  if (
    lower.includes("ওষুধ") ||
    lower.includes("medicine") ||
    lower.includes("pill")
  ) {
    return useBangla
      ? `আপনার ওষুধের তালিকা "ওষুধ" পাতায় আছে। সময়মতো ওষুধ খেয়ে "খেয়েছি" বাটনে চাপ দেবেন। আজ কি সকালের নাশতা হয়েছে?`
      : `Your medication schedule is on the Meds page. Tap Taken once you have taken your dose.`;
  }

  if (
    lower.includes("ভালো") ||
    lower.includes("আলহামদুলিল্লাহ") ||
    lower.includes("fine") ||
    lower.includes("good")
  ) {
    return useBangla
      ? `শুনে খুব ভালো লাগলো, ${userName}! আজ সকালে কি এক কাপ গরম চা খেয়েছেন, নাকি একটু হেঁটেছেন?`
      : `That is wonderful to hear, ${userName}! Did you enjoy a nice cup of tea or a short walk today?`;
  }

  return useBangla
    ? `আমি খুব মনোযোগ দিয়ে আপনার কথা শুনছি, ${userName}। আজকের দিনটা আপনার কেমন কাটছে, একটু বলবেন?`
    : `I am listening closely, ${userName}. How has your day been feeling so far?`;
}

export async function POST(request: Request) {
  let body: CompanionRequestBody;
  try {
    body = (await request.json()) as CompanionRequestBody;
  } catch {
    return NextResponse.json(
      { error: "Invalid request payload." },
      { status: 400 }
    );
  }

  const message = String(body.message ?? "").trim();
  if (!message) {
    return NextResponse.json(
      { error: "Please speak or type a message first." },
      { status: 400 }
    );
  }

  const voiceLanguage: "bn-BD" | "en-US" =
    body.voiceLanguage === "en-US" ? "en-US" : "bn-BD";
  const userName = String(body.userName ?? "Anita").trim() || "Anita";
  const history = Array.isArray(body.history) ? body.history.slice(-8) : [];

  const apiKey = process.env.GEMINI_API_KEY?.trim();
  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  if (!apiKey) {
    return NextResponse.json({
      reply: buildEmpatheticFallback(message, voiceLanguage, userName),
      source: "fallback",
    });
  }

  const systemInstruction = buildSeniorCompanionSystemPrompt(
    voiceLanguage,
    userName
  );

  const contents = [
    ...history.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  const basePayload = {
    systemInstruction: {
      parts: [{ text: systemInstruction }],
    },
    contents,
    generationConfig: {
      temperature: 0.75,
      maxOutputTokens: 600,
    },
  };

  const gemmaCompatiblePayload = {
    contents: [
      {
        role: "user",
        parts: [
          {
            text: `Follow these instructions strictly:\n${systemInstruction}`,
          },
        ],
      },
      {
        role: "model",
        parts: [
          {
            text:
              voiceLanguage === "bn-BD"
                ? "বুঝেছি। আমি সঙ্গী হয়ে আন্তরিক বাংলায় উত্তর দেব।"
                : "Understood. I will reply warmly as Shongi.",
          },
        ],
      },
      ...contents,
    ],
    generationConfig: {
      temperature: 0.75,
      maxOutputTokens: 600,
    },
  };

  const candidateModels = Array.from(
    new Set([
      ...(model.toLowerCase().includes("-tts") ? [] : [model]),
      "gemini-3.5-flash-lite",
      "gemini-3.1-flash-lite",
      "gemini-4-hydrogen",
    ])
  );

  const endpoints = candidateModels.map((m) => ({
    modelName: m,
    url: `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
      m
    )}:generateContent?key=${encodeURIComponent(apiKey)}`,
  }));

  for (const { modelName, url } of endpoints) {
    const preferGemmaFormat = modelName.toLowerCase().startsWith("gemma");
    const attempts = preferGemmaFormat
      ? [gemmaCompatiblePayload]
      : [basePayload, gemmaCompatiblePayload];

    for (const attemptPayload of attempts) {
      try {
        const response = await fetch(url, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(attemptPayload),
          signal: AbortSignal.timeout(15000),
        });

        const data = (await response.json().catch(() => ({}))) as {
          candidates?: {
            content?: { parts?: { text?: string }[] };
          }[];
          error?: { message?: string };
        };

        if (response.ok) {
          const text = data.candidates?.[0]?.content?.parts
            ?.map((p) => p.text ?? "")
            .join("")
            .trim();

          if (text) {
            return NextResponse.json({
              reply: text,
              source: "gemini",
              model: modelName,
            });
          }
        } else {
          const msg = data.error?.message ?? "";
          if (!msg.toLowerCase().includes("developer instruction")) {
            break;
          }
        }
      } catch {
        break;
      }
    }
  }

  return NextResponse.json({
    reply: buildEmpatheticFallback(message, voiceLanguage, userName),
    source: "fallback",
  });
}
