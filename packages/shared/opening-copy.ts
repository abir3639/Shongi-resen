export type CareTabId = "medicines" | "meals" | "games" | "family";

export interface CareTabContent {
  panelTitle: string;
  panelSubtitle: string;
  rightEyebrow: string;
  rightHeading: string;
  steps: {
    num: string;
    title: string;
    subtitle: string;
    badge: string;
    detail: string;
  }[];
  checklistItems: { label: string; result: string; meta: string }[];
  chartTitle: string;
  chartLabels: string[];
  chartValues: number[];
  chartNote: string;
}

export interface OpeningCopy {
  brand: string;
  skip: string;
  pauseStory: string;
  resumeStory: string;
  replayStory: string;
  signIn: string;
  openApp: string;
  cyera: {
    loading: string;
    heroLine1: string;
    heroLine2: string;
    exploreCta: string;
    ringsLeft: string;
    ringsRight: string;
    guardianTitle: string;
    guardianBody: string;
    caregiverTitle: string;
    caregiverBody: string;
    seeHowItWorks: string;
  };
  header: {
    overview: string;
    care: string;
    familyPool: string;
    howItWorks: string;
    capabilities: string;
    getStarted: string;
    flyoutItems: {
      id: "medicines" | "meals" | "games" | "family";
      title: string;
      desc: string;
    }[];
  };
  overviewHero: {
    titleLine1: string;
    titleLine2: string;
    support: string;
    tabs: {
      id: "medicines" | "meals" | "games" | "family";
      label: string;
      swatch: "orange" | "silver" | "sandstone" | "charcoal";
    }[];
    sampleBadge: string;
    replay: string;
    tabsContent: {
      medicines: {
        panelTitle: string;
        panelSubtitle: string;
        rightEyebrow: string;
        rightHeading: string;
        steps: { num: string; title: string; subtitle: string; badge: string; detail: string }[];
        checklistItems: { label: string; result: string; meta: string }[];
        chartTitle: string;
        chartLabels: string[];
        chartValues: number[];
        chartNote: string;
      };
      meals: {
        panelTitle: string;
        panelSubtitle: string;
        rightEyebrow: string;
        rightHeading: string;
        steps: { num: string; title: string; subtitle: string; badge: string; detail: string }[];
        checklistItems: { label: string; result: string; meta: string }[];
        chartTitle: string;
        chartLabels: string[];
        chartValues: number[];
        chartNote: string;
      };
      games: {
        panelTitle: string;
        panelSubtitle: string;
        rightEyebrow: string;
        rightHeading: string;
        steps: { num: string; title: string; subtitle: string; badge: string; detail: string }[];
        checklistItems: { label: string; result: string; meta: string }[];
        chartTitle: string;
        chartLabels: string[];
        chartValues: number[];
        chartNote: string;
      };
      family: {
        panelTitle: string;
        panelSubtitle: string;
        rightEyebrow: string;
        rightHeading: string;
        steps: { num: string; title: string; subtitle: string; badge: string; detail: string }[];
        checklistItems: { label: string; result: string; meta: string }[];
        chartTitle: string;
        chartLabels: string[];
        chartValues: number[];
        chartNote: string;
      };
    };
  };
  familyPoolSection: {
    eyebrow: string;
    headingLine1: string;
    headingLine2: string;
    body: string;
    chips: string[];
    cardTitle: string;
    cardSubtitle: string;
    meters: { label: string; level: number; note: string }[];
  };
  threeStepsSection: {
    eyebrow: string;
    headingLine1: string;
    headingLine2: string;
    body: string;
    col1Prompt: string;
    col1Reply: string;
    col2Header: string;
    col2Steps: { title: string; sub: string; done?: boolean }[];
    col3Name: string;
    col3Role: string;
    col3Status: string;
  };
  gallerySection: {
    headingLine1: string;
    headingLine2: string;
    demoNote: string;
    langTitle: string;
    langDesc: string;
    langGreeting: string;
    mealTitle: string;
    mealDesc: string;
    mealOptions: { id: "full" | "light"; label: string }[];
    mealConfirmedLabel: string;
    consentTitle: string;
    consentDesc: string;
    consentRows: { name: string; scope: string; badge: string }[];
    sosTitle: string;
    sosDesc: string;
    sosLeftLabel: string;
    sosRightTop: string;
    sosRightBottom: string;
  };
  closing: {
    eyebrow: string;
    headingLine1: string;
    headingLine2: string;
    permissionNote: string;
    guardianTag: string;
    guardianTitle: string;
    guardianBody: string;
    guardianCta: string;
    caregiverTag: string;
    caregiverTitle: string;
    caregiverBody: string;
    caregiverCta: string;
    hasInvite: string;
  };
}

export function getOpeningCopy(lang: "en" | "bn"): OpeningCopy {
  if (lang === "bn") {
    return {
      brand: "সঙ্গী.",
      skip: "সরাসরি দেখুন",
      pauseStory: "গল্প থামান",
      resumeStory: "আবার চালান",
      replayStory: "সূচনা অ্যানিমেশন দেখুন",
      signIn: "সাইন ইন",
      openApp: "সঙ্গী খুলুন",
      cyera: {
        loading: "লোড হচ্ছে",
        heroLine1: "বাবা-মায়ের কাছেই থাকুন।",
        heroLine2: "দূরে থেকেও।",
        exploreCta: "সঙ্গী দেখুন",
        ringsLeft: "এক পরিবার।",
        ringsRight: "যত্ন নেওয়ার দুই পথ।",
        guardianTitle: "বাবা-মায়ের জন্য",
        guardianBody: "ওষুধ খাওয়ার সময় চিহ্নিত করুন, খাবারের খোঁজ দিন এবং প্রয়োজনে পরিবারকে জানান।",
        caregiverTitle: "সন্তানদের জন্য",
        caregiverBody: "অনুমোদিত আপডেট দেখুন এবং বাবা-মায়ের প্রয়োজনে দ্রুত সাড়া দিন।",
        seeHowItWorks: "কীভাবে কাজ করে দেখুন",
      },
      header: {
        overview: "সংক্ষিপ্ত",
        care: "যত্ন",
        familyPool: "ফ্যামিলি পুল",
        howItWorks: "কীভাবে কাজ করে",
        capabilities: "সুবিধাসমূহ",
        getStarted: "শুরু করুন",
        flyoutItems: [
          {
            id: "medicines",
            title: "ওষুধ অনুস্মারক",
            desc: "নির্ধারিত ডোজ, এক ট্যাপে নিশ্চিতকরণ ও সংশোধনের ইতিহাস",
          },
          {
            id: "meals",
            title: "খাবারের ডায়েরি",
            desc: "সকাল, দুপুর ও রাতের খাবার সহজভাবে জানানো",
          },
          {
            id: "games",
            title: "মগজের খেলা",
            desc: "স্মৃতিশক্তি ও আনন্দের জন্য হালকা বাংলা ও ছবির খেলা",
          },
          {
            id: "family",
            title: "ফ্যামিলি পুল",
            desc: "দ্বিমুখী আমন্ত্রণ ও প্রতি বাবা-মায়ের আলাদা সম্মতি নিয়ন্ত্রণ",
          },
        ],
      },
      overviewHero: {
        titleLine1: "বাবা-মায়ের দৈনিক যত্ন।",
        titleLine2: "প্রতিদিন কাছাকাছি থাকুন।",
        support: "ওষুধ, খাবার ও দিনের ছোট মুহূর্ত—শুধু বাবা-মা যেটুকু ভাগ করতে চান, পরিবার সেটুকুই দেখে।",
        tabs: [
          { id: "medicines", label: "ওষুধ", swatch: "orange" },
          { id: "meals", label: "খাবার", swatch: "silver" },
          { id: "games", label: "খেলা", swatch: "sandstone" },
          { id: "family", label: "পরিবার", swatch: "charcoal" },
        ],
        sampleBadge: "নমুনা পরিবার · রহমান পরিবার",
        replay: "আবার চালান",
        tabsContent: {
          medicines: {
            panelTitle: "সকালের ওষুধ",
            panelSubtitle: "নাপা এক্সট্রা ৫০০ মি.গ্রা. · নাস্তার পরে",
            rightEyebrow: "রহমান পরিবার · নমুনা",
            rightHeading: "বাবা-মায়ের প্রতিটি নিশ্চিত ডোজ সময়মতো দেখুন।",
            steps: [
              {
                num: "01 / 04",
                title: "সকালের ওষুধ",
                subtitle: "মা এটি খেয়েছেন · সকাল ৮:০৪ · পরিবারে শেয়ার হয়েছে",
                badge: "সম্পন্ন",
                detail: "নাপা এক্সট্রা ৫০০ মি.গ্রা. · নাস্তার পর · ঢাকা সময়",
              },
              {
                num: "02 / 04",
                title: "দুপুরের ওষুধ",
                subtitle: "অ্যামলোডিপিন ৫ মি.গ্রা. · দুপুর ১:৩০ নির্ধারিত",
                badge: "সামনে",
                detail: "সময় হলে মায়ের ফোনে স্মরণ করিয়ে দেওয়া হবে",
              },
              {
                num: "03 / 04",
                title: "রাতের ওষুধ",
                subtitle: "রাত ৮:৩০ · এখনও সময় হয়নি",
                badge: "অপেক্ষায়",
                detail: "মা নিজে নিশ্চিত করলেই সন্তানরা দেখবেন",
              },
              {
                num: "04 / 04",
                title: "জরুরি যোগাযোগ",
                subtitle: "৯৯৯ ও অনুমোদিত সন্তান সর্বদা সচল",
                badge: "প্রস্তুত",
                detail: "এসওএস কোনো সেন্সরের জন্য অপেক্ষা করে না",
              },
            ],
            checklistItems: [
              { label: "ডোজ", result: "নাপা এক্সট্রা ৫০০ মি.গ্রা.", meta: "১টি ট্যাবলেট" },
              { label: "অবস্থা", result: "মা নিজে নিশ্চিত করেছেন · ৮:০৪", meta: "স্বয়ংক্রিয় নয়" },
              { label: "সম্মতি", result: "নাদিয়া দেখেছেন · ৮:০৪", meta: "ওষুধ অনুমতি চালু" },
            ],
            chartTitle: "৭ দিনের সময়মতো ওষুধ নিশ্চিতকরণ (%)",
            chartLabels: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "আজ"],
            chartValues: [75, 88, 92, 85, 95, 90, 100],
            chartNote: "কেবল নমুনা ডেটা — আসল অ্যাকাউন্ট শূন্য কাল্পনিক তথ্যে শুরু হয়।",
          },
          meals: {
            panelTitle: "সকালের নাস্তা",
            panelSubtitle: "মা নিজেই জানিয়েছেন · হালকা নাস্তা",
            rightEyebrow: "রহমান পরিবার · খাবারের নমুনা",
            rightHeading: "দিনে কখন কী খেলেন, আলাদা করে জানুন।",
            steps: [
              {
                num: "01 / 04",
                title: "সকালের নাস্তা",
                subtitle: "মা নিজে জানিয়েছেন · সকাল ৮:২০ · রুটি ও ডিম",
                badge: "সম্পন্ন",
                detail: "পূর্ণ খাবার হিসেবে চিহ্নিত",
              },
              {
                num: "02 / 04",
                title: "দুপুরের খাবার",
                subtitle: "এখনও যোগ করা হয়নি · অজানা অবস্থা",
                badge: "অপেক্ষায়",
                detail: "না লেখা মানে বাদ পড়া নয়",
              },
              {
                num: "03 / 04",
                title: "বিকেলের নাশতা",
                subtitle: "হালকা ফল বা চা",
                badge: "ঐচ্ছিক",
                detail: "মা চাইলে ছোট নোট লিখতে পারেন",
              },
              {
                num: "04 / 04",
                title: "রাতের খাবার",
                subtitle: "পরিবারের সঙ্গে ভাগ করা",
                badge: "প্রস্তুত",
                detail: "খাবার অনুমতি চালু থাকলেই দেখা যাবে",
              },
            ],
            checklistItems: [
              { label: "বেলা", result: "সকালের নাস্তা", meta: "সকাল ৮:২০" },
              { label: "পরিমাণ", result: "ভালোভাবে খেয়েছেন", meta: "মা লিখেছেন" },
              { label: "নোট", result: "একটি সেদ্ধ ডিম ও রুটি", meta: "পরিবারে শেয়ার" },
            ],
            chartTitle: "সপ্তাহজুড়ে নিয়মিত খাবার লগ (নমুনা)",
            chartLabels: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "আজ"],
            chartValues: [65, 72, 80, 75, 88, 84, 92],
            chartNote: "নমুনা চার্ট — কোনো ট্যাপ থেকে স্বয়ংক্রিয় পুষ্টিমান দাবি করা হয় না।",
          },
          games: {
            panelTitle: "মগজের খেলা",
            panelSubtitle: "ছবি মেলানো খেলা · ৮ মিনিট সম্পূর্ণ",
            rightEyebrow: "সক্রিয় মন · নমুনা",
            rightHeading: "শুধু খেলা চলাকালীন বা সম্পন্ন হলেই আপডেট।",
            steps: [
              {
                num: "01 / 04",
                title: "খেলা সম্পন্ন",
                subtitle: "মা ৮ মিনিট মেমোরি পেয়ার্স খেলেছেন · সকাল ১০:১৫",
                badge: "সম্পন্ন",
                detail: "ট্যাব বন্ধ করলেই 'এখন খেলছেন' সরে যায়",
              },
              {
                num: "02 / 04",
                title: "বাজারের তালিকা মনে রাখা",
                subtitle: "প্রবাদ ও বাংলা গানের কলি মেলানো",
                badge: "তৈরি",
                detail: "বয়স্কদের উপযোগী বড় কার্ড",
              },
              {
                num: "03 / 04",
                title: "কোনো মেডিকেল স্কোর নেই",
                subtitle: "খেলা থেকে রোগ বা স্মৃতি স্কোর তৈরি হয় না",
                badge: "স্বচ্ছ",
                detail: "শুধু সময় ও উপস্থিতির তথ্য",
              },
              {
                num: "04 / 04",
                title: "গোপনীয়তা নিয়ন্ত্রণ",
                subtitle: "মা চাইলে খেলার তথ্য বন্ধ রাখতে পারেন",
                badge: "নিয়ন্ত্রিত",
                detail: "আলাদা সম্মতি সুইচ",
              },
            ],
            checklistItems: [
              { label: "খেলা", result: "মেমোরি পেয়ার্স", meta: "সকাল ১০:১৫" },
              { label: "সময়", result: "৮ মিনিট সক্রিয়", meta: "ট্যাব খোলা ছিল" },
              { label: "অবস্থা", result: "সম্পন্ন · পজ করা নেই", meta: "পরিবারে দৃশ্যমান" },
            ],
            chartTitle: "সাপ্তাহিক আনন্দদায়ক খেলার সময় (মিনিট)",
            chartLabels: ["রবি", "সোম", "মঙ্গল", "বুধ", "বৃহঃ", "শুক্র", "আজ"],
            chartValues: [6, 10, 8, 5, 12, 9, 8],
            chartNote: "খেলা থেকে কোনো ক্লিনিক্যাল স্কোর তৈরি করা হয় না।",
          },
          family: {
            panelTitle: "ফ্যামিলি পুল",
            panelSubtitle: "দ্বিমুখী আমন্ত্রণ · মা-বাবার অনুমতিতে শেয়ার",
            rightEyebrow: "পরিবার সংযোগ · নমুনা",
            rightHeading: "মা-বাবা ঠিক করেন কে কী দেখতে পাবেন।",
            steps: [
              {
                num: "01 / 04",
                title: "নাদিয়া (মেয়ে)",
                subtitle: "আমন্ত্রণ গৃহীত · ওষুধ, খাবার ও এসওএস চালু",
                badge: "অনুমোদিত",
                detail: "মা এক ক্লিকে অনুমোদন দিয়েছেন",
              },
              {
                num: "02 / 04",
                title: "তারিক (ছেলে)",
                subtitle: "লন্ডন সময় · শুধু ওষুধ ও জরুরি সতর্কতা চালু",
                badge: "অনুমোদিত",
                detail: "বাবা খাবারের তথ্য আলাদা রেখেছেন",
              },
              {
                num: "03 / 04",
                title: "নতুন ভাই/বোন আমন্ত্রণ",
                subtitle: "একবার ব্যবহারযোগ্য নিরাপদ কোড · মেয়াদোত্তীর্ণ হয়",
                badge: "অপেক্ষায়",
                detail: "গ্রহণ করলেই তথ্য খোলে না, অনুমোদন লাগে",
              },
              {
                num: "04 / 04",
                title: "যেকোনো সময় বাতিল",
                subtitle: "অনুমতি সরালেই লাইভ স্ট্রিম ও নোটিফিকেশন বন্ধ",
                badge: "নিরাপদ",
                detail: "সার্ভার-স্তরে অনুমোদন যাচাই",
              },
            ],
            checklistItems: [
              { label: "দিক", result: "মা ↔ মেয়ে বা ছেলে ↔ বাবা", meta: "উভয় দিক কাজ করে" },
              { label: "টোকেন", result: "হ্যাশড এককালীন কোড", meta: "মেয়াদ ও বাতিলযোগ্য" },
              { label: "অ্যাক্সেস", result: "৫টি আলাদা বিভাগ", meta: "তাৎক্ষণিক বাতিলযোগ্য" },
            ],
            chartTitle: "অনুমোদিত বিভাগসমূহ (রহমান পরিবার)",
            chartLabels: ["ওষুধ", "খাবার", "খেলা", "খোঁজ", "জরুরি"],
            chartValues: [100, 100, 75, 100, 100],
            chartNote: "নতুন সদস্য যোগ দিলেও মায়ের অনুমোদন ছাড়া কিছু দেখতে পান না।",
          },
        },
      },
      familyPoolSection: {
        eyebrow: "দ্বিমুখী সম্মতি",
        headingLine1: "এক ফ্যামিলি পুল।",
        headingLine2: "সবার মাঝে স্পষ্ট সীমানা।",
        body: "বাবা-মা বা সন্তান যে কেউ পুল শুরু করতে পারেন। কিন্তু ব্যক্তিগত স্বাস্থ্য তথ্য কেবল প্রতিটি বাবা-মায়ের আলাদা সম্মতির পরই দেখা যায়।",
        chips: ["আমন্ত্রণ", "গ্রহণ", "অনুমোদন", "শেয়ার", "খোঁজ নিন", "জরুরি সাড়া"],
        cardTitle: "রহমান পরিবার পুল",
        cardSubtitle: "আমিনা বেগম (মা) নিয়ন্ত্রণ করছেন",
        meters: [
          { label: "ওষুধের সূচি", level: 9, note: "নাদিয়া ও তারিক" },
          { label: "খাবারের ডায়েরি", level: 7, note: "শুধু নাদিয়া" },
          { label: "মগজের খেলা", level: 5, note: "নাদিয়া" },
          { label: "জরুরি এসওএস", level: 10, note: "সব অনুমোদিত সন্তান" },
        ],
      },
      threeStepsSection: {
        eyebrow: "এক ছোট ট্যাপ থেকে নিশ্চিন্ত পরিবার",
        headingLine1: "মা নিশ্চিত করেন।",
        headingLine2: "সন্তান সাথে সাথে জানে।",
        body: "অনুমান বা বারবার ফোন করে বিরক্ত করার বদলে বাবা-মা এক ট্যাপে জানান, আর সন্তানরা নিজ নিজ সময় অঞ্চলে পরিষ্কার তথ্য পান।",
        col1Prompt: "সকালের নাপা এক্সট্রা খেয়েছেন?",
        col1Reply: "হ্যাঁ, সকাল ৮:০৪-এ খেয়েছি।",
        col2Header: "সঙ্গী সিঙ্ক চলছে",
        col2Steps: [
          { title: "মা নিশ্চিত করেছেন", sub: "সকাল ৮:০৪ · মায়ের ফোন", done: true },
          { title: "সম্মতি যাচাই", sub: "ওষুধ বিভাগ অনুমোদিত", done: true },
          { title: "রিয়েল-টাইম আপডেট", sub: "ঢাকা ও লন্ডন সময়", done: true },
          { title: "পরিবার নিশ্চিন্ত", sub: "সন্তান দেখছেন: ১/৩ সম্পন্ন", done: false },
        ],
        col3Name: "নাদিয়া রহমান",
        col3Role: "মেয়ে · লন্ডন",
        col3Status: "সকালের ওষুধ গৃহীত · ৮:০৪ (ঢাকা)",
      },
      gallerySection: {
        headingLine1: "বাস্তব জীবনের যত্নে",
        headingLine2: "প্রতিটি ছোট সহায়ক টুল।",
        demoNote: "নিচের উদাহরণগুলো এই পৃষ্ঠাতেই স্থানীয়ভাবে চলে—কোনো আসল তথ্য বা অ্যালার্ট পাঠায় না।",
        langTitle: "বাংলা ও ইংরেজি স্বাচ্ছন্দ্য।",
        langDesc: "মা বাংলায় দেখতে পারেন, বিদেশে থাকা সন্তান ইংরেজিতে দেখতে পারেন—একই তথ্যে।",
        langGreeting: "সুপ্রভাত আমিনা বেগম, সকালের ওষুধের সময় হয়েছে।",
        mealTitle: "অভিযোগহীন খাবারের খোঁজ।",
        mealDesc: "পূর্ণ খাবার, হালকা খাবার বা না লেখা—তিনটি আলাদা থাকে, কোনো জবরদস্তি নেই।",
        mealOptions: [
          { id: "full", label: "পূর্ণ খাবার" },
          { id: "light", label: "হালকা খাবার" },
        ],
        mealConfirmedLabel: "নমুনা হিসেবে সংরক্ষিত",
        consentTitle: "কে কী দেখতে পাচ্ছে, সামনেই।",
        consentDesc: "বাবা-মা প্রতিটি সন্তানের জন্য আলাদা বিভাগ চালু বা বন্ধ রাখতে পারেন।",
        consentRows: [
          { name: "নাদিয়া (মেয়ে)", scope: "ওষুধ · খাবার · এসওএস", badge: "চালু" },
          { name: "তারিক (ছেলে)", scope: "ওষুধ · এসওএস", badge: "সীমিত" },
          { name: "নতুন কোড #৪৮২", scope: "মা-বাবার অনুমোদন বাকি", badge: "অপেক্ষায়" },
        ],
        sosTitle: "একটি বিশ্বস্ত জরুরি এসওএস প্রবাহ।",
        sosDesc: "জিপিএস বা হার্ট রেটের অপেক্ষা না করেই সাথে সাথে সতর্কতা পাঠায়, আর ভুল চাপলে বাতিল করা যায়।",
        sosLeftLabel: "জরুরি এসওএস চাপুন",
        sosRightTop: "নাদিয়া · সাড়া দিচ্ছেন",
        sosRightBottom: "৯৯৯ সরাসরি কল প্রস্তুত",
      },
      closing: {
        eyebrow: "কোথা থেকে শুরু করবেন",
        headingLine1: "এক পরিবারের জন্য",
        headingLine2: "দুটি শান্ত পরিসর।",
        permissionNote: "প্রতিটি বাবা-মা ঠিক করেন কে পরিবারের পুলে থাকবেন এবং কী শেয়ার হবে।",
        guardianTag: "গার্ডিয়ান",
        guardianTitle: "আমি বাবা অথবা মা",
        guardianBody: "আমার দিন, ওষুধ ও খাবার গুছিয়ে রাখি এবং পরিবারের সাথে যুক্ত থাকি।",
        guardianCta: "বাবা-মা হিসেবে শুরু করুন",
        caregiverTag: "কেয়ারগিভার",
        caregiverTitle: "আমি বাবা-মায়ের যত্ন নিই",
        caregiverBody: "আমার সময় অঞ্চলে আপডেট দেখি এবং প্রয়োজনে পাশে থাকি।",
        caregiverCta: "সন্তান হিসেবে শুরু করুন",
        hasInvite: "আমার কাছে ইনভাইট কোড আছে",
      },
    };
  }

  return {
    brand: "shongi.",
    skip: "Skip to overview",
    pauseStory: "Pause story",
    resumeStory: "Resume story",
    replayStory: "Replay opening story",
    signIn: "Sign in",
    openApp: "Open Shongi",
    cyera: {
      loading: "Loading",
      heroLine1: "Stay close to your parents.",
      heroLine2: "Even from far away.",
      exploreCta: "Explore Shongi",
      ringsLeft: "One family.",
      ringsRight: "Two ways to care.",
      guardianTitle: "For parents",
      guardianBody: "Check off medicine, log meals and ask family for help.",
      caregiverTitle: "For sons and daughters",
      caregiverBody: "See shared updates and respond when a parent needs you.",
      seeHowItWorks: "See how it works",
    },
    header: {
      overview: "Overview",
      care: "Care",
      familyPool: "Family Pool",
      howItWorks: "How it works",
      capabilities: "Capabilities",
      getStarted: "Get started",
      flyoutItems: [
        {
          id: "medicines",
          title: "Medicines",
          desc: "Scheduled doses, one-tap confirmation & audit trail",
        },
        {
          id: "meals",
          title: "Meals & Nutrition",
          desc: "Calm breakfast, lunch and dinner check-ins",
        },
        {
          id: "games",
          title: "Brain Games",
          desc: "Warm memory & Bangla recall without medical scoring",
        },
        {
          id: "family",
          title: "Family Pool",
          desc: "Two-way invites & per-parent category consent",
        },
      ],
    },
    overviewHero: {
      titleLine1: "Care for your parents.",
      titleLine2: "Stay close, every day.",
      support:
        "See the medicines, meals and moments your family chooses to share—across cities and timezones.",
      tabs: [
        { id: "medicines", label: "Medicines", swatch: "orange" },
        { id: "meals", label: "Meals", swatch: "silver" },
        { id: "games", label: "Games", swatch: "sandstone" },
        { id: "family", label: "Family", swatch: "charcoal" },
      ],
      sampleBadge: "Sample family · Rahman Family",
      replay: "Replay step",
      tabsContent: {
        medicines: {
          panelTitle: "Morning medicine",
          panelSubtitle: "Napa Extra 500mg · After breakfast",
          rightEyebrow: "Rahman Family · Sample view",
          rightHeading: "See every confirmed dose as it happens.",
          steps: [
            {
              num: "01 / 04",
              title: "Morning medicine",
              subtitle: "Ma marked it taken · 8:04 AM · Shared with family · 8:04 AM",
              badge: "Done",
              detail: "Napa Extra 500mg · 1 tablet after breakfast · Dhaka time",
            },
            {
              num: "02 / 04",
              title: "Afternoon dose",
              subtitle: "Amlodipine 5mg · Scheduled 1:30 PM",
              badge: "Upcoming",
              detail: "Waits gently on Ma’s Today screen",
            },
            {
              num: "03 / 04",
              title: "Night schedule",
              subtitle: "Metformin 500mg · 8:30 PM Dhaka",
              badge: "Waiting",
              detail: "Caregivers cannot mark a parent’s medicine taken",
            },
            {
              num: "04 / 04",
              title: "Emergency readiness",
              subtitle: "999 direct dial & approved family contacts ready",
              badge: "Ready",
              detail: "Fires immediately without waiting for sensors",
            },
          ],
          checklistItems: [
            { label: "Schedule", result: "Napa Extra 500mg", meta: "1 tablet · Morning" },
            { label: "Self-report", result: "Ma marked it taken · 8:04 AM", meta: "Guardian only" },
            { label: "Shared update", result: "Nadia received · 8:04 AM", meta: "Medicines consent" },
          ],
          chartTitle: "Confirmed doses across 7 days (%)",
          chartLabels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Today"],
          chartValues: [75, 88, 92, 85, 95, 90, 100],
          chartNote: "Isolated sample preview — new real accounts never include fictional meds.",
        },
        meals: {
          panelTitle: "Morning meal",
          panelSubtitle: "Self-reported breakfast · Full meal",
          rightEyebrow: "Meal check-ins · Sample view",
          rightHeading: "Honest meal status, without guilt.",
          steps: [
            {
              num: "01 / 04",
              title: "Breakfast logged",
              subtitle: "Ma reported a full breakfast · 8:20 AM · Ruti & egg",
              badge: "Done",
              detail: "Distinguishes full meal, light meal, skipped, or unlogged",
            },
            {
              num: "02 / 04",
              title: "Lunch window",
              subtitle: "Not logged yet · Shown neutrally as unknown",
              badge: "Unlogged",
              detail: "No alarming red indicators for unlogged meals",
            },
            {
              num: "03 / 04",
              title: "Warm water note",
              subtitle: "Optional note typed or spoken in Bangla",
              badge: "Optional",
              detail: "Shared only with Meals consent",
            },
            {
              num: "04 / 04",
              title: "Dinner routine",
              subtitle: "7:30 PM Dhaka check-in",
              badge: "Waiting",
              detail: "Timezone difference labeled clearly abroad",
            },
          ],
          checklistItems: [
            { label: "Meal slot", result: "Breakfast", meta: "8:20 AM · Asia/Dhaka" },
            { label: "Adequacy", result: "Ate a full meal", meta: "Ma reported" },
            { label: "Family feed", result: "Shown to approved family", meta: "Meals consent" },
          ],
          chartTitle: "Meals logged this week (%)",
          chartLabels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Today"],
          chartValues: [65, 72, 80, 75, 88, 84, 92],
          chartNote: "Sample only — Shongi never claims nutritional adequacy from a tap.",
        },
        games: {
          panelTitle: "Brain games",
          panelSubtitle: "Memory Pairs · 8 min completed",
          rightEyebrow: "Gentle engagement · Sample",
          rightHeading: "Real active presence and completion time.",
          steps: [
            {
              num: "01 / 04",
              title: "Completed session",
              subtitle: "Ma played Memory Pairs for 8 minutes · 10:15 AM",
              badge: "Done",
              detail: "Clears active presence automatically when tab closes",
            },
            {
              num: "02 / 04",
              title: "Bazar List Recall",
              subtitle: "Gentle Bengali word & grocery recall cards",
              badge: "Ready",
              detail: "Built for large taps and calm pace",
            },
            {
              num: "03 / 04",
              title: "Zero medical scoring",
              subtitle: "Activity never generates a clinical score",
              badge: "Honest",
              detail: "Only real active minutes & session status",
            },
            {
              num: "04 / 04",
              title: "Separate toggle",
              subtitle: "Parents can pause Games sharing anytime",
              badge: "Private",
              detail: "Controlled per caregiver",
            },
          ],
          checklistItems: [
            { label: "Activity", result: "Memory Pairs", meta: "10:15 AM Dhaka" },
            { label: "Duration", result: "8 minutes active", meta: "Heartbeat verified" },
            { label: "Presence", result: "Completed · Idle", meta: "Auto-paused on exit" },
          ],
          chartTitle: "Active play minutes across 7 days",
          chartLabels: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Today"],
          chartValues: [6, 10, 8, 5, 12, 9, 8],
          chartNote: "Sample only — no medical or cognitive score is derived.",
        },
        family: {
          panelTitle: "Family Pool",
          panelSubtitle: "Bidirectional invite · Granular parent approval",
          rightEyebrow: "Access control · Sample",
          rightHeading: "Every parent approves each caregiver explicitly.",
          steps: [
            {
              num: "01 / 04",
              title: "Nadia (Daughter · London)",
              subtitle: "Invite accepted · Medicines, Meals & SOS approved",
              badge: "Approved",
              detail: "Server-enforced Row Level Security per grant",
            },
            {
              num: "02 / 04",
              title: "Tariq (Son · Toronto)",
              subtitle: "Medicines & SOS shared · Meals kept private",
              badge: "Scoped",
              detail: "Different children can receive different categories",
            },
            {
              num: "03 / 04",
              title: "Single-use invite",
              subtitle: "Cryptographic expiring code · Role validated",
              badge: "Pending",
              detail: "Joining a pool never exposes parent data automatically",
            },
            {
              num: "04 / 04",
              title: "Instant revocation",
              subtitle: "Revoking closes streams & clears cached UI immediately",
              badge: "Protected",
              detail: "Audit trail kept for membership changes",
            },
          ],
          checklistItems: [
            { label: "Direction", result: "Parent ↔ Child both work", meta: "Role verified" },
            { label: "Token", result: "Hashed single-use link", meta: "Rate-limited & expiring" },
            { label: "Revoke", result: "Instant stream cut-off", meta: "5 category switches" },
          ],
          chartTitle: "Category grants active (Rahman Pool)",
          chartLabels: ["Medicines", "Meals", "Games", "Check-ins", "SOS"],
          chartValues: [100, 100, 75, 100, 100],
          chartNote: "Adding a second sibling never grants automatic read access.",
        },
      },
    },
    familyPoolSection: {
      eyebrow: "Two-way consent",
      headingLine1: "One Family Pool.",
      headingLine2: "Parents Set Every Boundary.",
      body: "Either a parent or an adult child can start the pool, send an expiring link, or preview an invite. Health updates flow only after each Guardian approves the caregiver and chooses each category.",
      chips: ["Invite", "Accept", "Approve", "Share", "Check in", "Respond"],
      cardTitle: "Rahman Family Pool",
      cardSubtitle: "Controlled by Amina Begum (Ma)",
      meters: [
        { label: "Medicines", level: 9, note: "Nadia & Tariq" },
        { label: "Meals", level: 7, note: "Nadia only" },
        { label: "Brain Games", level: 5, note: "Nadia only" },
        { label: "Emergency SOS", level: 10, note: "All approved" },
      ],
    },
    threeStepsSection: {
      eyebrow: "From one tap to calm clarity",
      headingLine1: "Ma confirms her day.",
      headingLine2: "You see what matters.",
      body: "Instead of repeated phone calls across timezones, Shongi turns one calm self-report into a timestamped update for the people Ma approved.",
      col1Prompt: "Ready for morning Napa Extra?",
      col1Reply: "I took it at 8:04 AM.",
      col2Header: "Shongi sync flow",
      col2Steps: [
        { title: "Confirm", sub: "Ma marked morning dose · 8:04 AM", done: true },
        { title: "Permission", sub: "Medicines grant verified server-side", done: true },
        { title: "Timezone", sub: "08:04 Dhaka → 02:04 AM London", done: true },
        { title: "Caregiver feed", sub: "1 of 2 doses confirmed today", done: false },
      ],
      col3Name: "Nadia Rahman",
      col3Role: "Daughter · London",
      col3Status: "Ma confirmed Napa Extra · 8:04 AM",
    },
    gallerySection: {
      headingLine1: "Designed for real days,",
      headingLine2: "two generations apart.",
      demoNote:
        "Interactive controls below run purely inside this page — no real backend writes, alerts, or calls happen here.",
      langTitle: "Full বাংলা & English.",
      langDesc:
        "Parents read in warm, natural Bangla while children abroad can switch seamlessly to English.",
      langGreeting: "Good morning, Amina Begum — ready for your morning dose.",
      mealTitle: "Meal check-ins without pressure.",
      mealDesc:
        "Full meal, light meal, or unlogged stay distinct—never forcing a fake nutrition score.",
      mealOptions: [
        { id: "full", label: "Full meal" },
        { id: "light", label: "Light meal" },
      ],
      mealConfirmedLabel: "Logged in sample view",
      consentTitle: "Clear per-parent permissions.",
      consentDesc:
        "Guardians see exactly which child receives medicines, meals, games, check-ins, and SOS.",
      consentRows: [
        { name: "Nadia (Daughter)", scope: "Medicines · Meals · SOS", badge: "Approved" },
        { name: "Tariq (Son)", scope: "Medicines · SOS only", badge: "Scoped" },
        { name: "Invite #482", scope: "Awaiting Ma’s confirmation", badge: "Pending" },
      ],
      sosTitle: "One trustworthy SOS handoff.",
      sosDesc:
        "Creates an incident immediately without waiting for sensors, lets you cancel a mistake, and keeps 999 handy.",
      sosLeftLabel: "Test SOS alert",
      sosRightTop: "Nadia · Responding",
      sosRightBottom: "Direct 999 always ready",
    },
    closing: {
      eyebrow: "Choose where to begin",
      headingLine1: "Two calm spaces,",
      headingLine2: "one connected family.",
      permissionNote:
        "Each Guardian decides who joins their Family Pool and reviews every shared category.",
      guardianTag: "Guardian",
      guardianTitle: "I’m a parent",
      guardianBody: "Manage my day, medicines, meals and stay connected.",
      guardianCta: "Continue as a parent",
      caregiverTag: "Caregiver",
      caregiverTitle: "I’m supporting my parents",
      caregiverBody: "See updates in my timezone and respond when needed.",
      caregiverCta: "Continue as family",
      hasInvite: "I have an invitation code",
    },
  };
}
