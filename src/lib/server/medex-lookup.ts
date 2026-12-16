import { lookupMedicineReference } from "@/lib/medicines/reference-catalog";
import type { MedicineReferenceInfo } from "@/lib/domain/medicine-types";

export interface MedexSearchItem {
  brandName: string;
  fullTitle: string;
  strength: string | null;
  dosageForm: string | null;
  url: string;
}

export interface MedexMedicineDetail {
  brandName: string;
  genericName: string | null;
  strength: string | null;
  dosageForm: string | null;
  manufacturer: string | null;
  unitPriceText: string | null;
  indications: string | null;
  dosageGuide: string | null;
  sideEffects: string | null;
  precautions: string | null;
  storageConditions: string | null;
  sourceUrl: string;
  sourceName: string;
  fetchedAtUtc: string;
}

export interface MedexLookupResponse {
  query: string;
  source: "medex_live" | "curated_fallback" | "unavailable";
  results: MedexSearchItem[];
  detail: MedexMedicineDetail | null;
  curatedFallback: MedicineReferenceInfo | null;
}

const MEDEX_ORIGIN = "https://medex.com.bd";
const CACHE_TTL_MS = 30 * 60_000;
const FETCH_TIMEOUT_MS = 5500;

const searchCache = new Map<
  string,
  { expiresAt: number; items: MedexSearchItem[] }
>();
const detailCache = new Map<
  string,
  { expiresAt: number; detail: MedexMedicineDetail }
>();

const HTML_ENTITIES: Record<string, string> = {
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
  "&quot;": '"',
  "&#39;": "'",
  "&apos;": "'",
  "&nbsp;": " ",
  "&deg;": "°",
  "&ndash;": "–",
  "&mdash;": "—",
};

function decodeHtmlText(raw: string): string {
  return raw
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<\/(p|li|div|h[1-6])>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&(?:amp|lt|gt|quot|#39|apos|nbsp|deg|ndash|mdash);/gi, (m) => {
      return HTML_ENTITIES[m.toLowerCase()] ?? m;
    })
    .replace(/&#(\d+);/g, (_, num) => {
      const code = Number(num);
      return Number.isFinite(code) ? String.fromCharCode(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();
}

async function fetchMedexHtml(url: string): Promise<string | null> {
  // Strict SSRF boundary: only ever fetch from https://medex.com.bd/
  if (!url.startsWith(`${MEDEX_ORIGIN}/`)) return null;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, {
      signal: controller.signal,
      headers: {
        "User-Agent":
          "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/125.0.0.0 Safari/537.36",
        Accept: "text/html,application/xhtml+xml",
        "Accept-Language": "en-US,en;q=0.9,bn;q=0.8",
      },
      cache: "no-store",
    });
    if (!res.ok) return null;
    const html = await res.text();
    // Bail cleanly if site ever returns a challenge page
    if (/cf-turnstile|g-recaptcha|captcha/i.test(html) && html.length < 15000) {
      return null;
    }
    return html;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

function parseSearchTitle(fullTitle: string, imgTitle: string | null): {
  brandName: string;
  strength: string | null;
  dosageForm: string | null;
} {
  const formMatch = fullTitle.match(/\(([^)]+)\)\s*$/);
  const dosageForm = imgTitle?.trim() || formMatch?.[1]?.trim() || null;
  const withoutForm = formMatch
    ? fullTitle.slice(0, formMatch.index).trim()
    : fullTitle.trim();

  const strengthMatch = withoutForm.match(
    /(\d+(?:\.\d+)?(?:\s*\+\s*\d+(?:\.\d+)?)?\s*(?:mg\/(?:\d*\s*)?mL|mcg\/(?:\d*\s*)?mL|IU\/(?:\d*\s*)?mL|mg\/vial|mg|mcg|mL|IU|g|%))/i
  );
  if (strengthMatch && typeof strengthMatch.index === "number") {
    return {
      brandName: withoutForm.slice(0, strengthMatch.index).trim() || withoutForm,
      strength: strengthMatch[1].replace(/\s+/g, " ").trim(),
      dosageForm,
    };
  }
  return {
    brandName: withoutForm,
    strength: null,
    dosageForm,
  };
}

export async function searchMedexBangladesh(
  query: string
): Promise<MedexSearchItem[]> {
  const clean = query.trim().slice(0, 80);
  if (clean.length < 2) return [];

  const cacheKey = clean.toLowerCase();
  const cached = searchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  const html = await fetchMedexHtml(
    `${MEDEX_ORIGIN}/search?search=${encodeURIComponent(clean)}`
  );
  if (!html) return [];

  const blocks =
    html.match(/<div class="search-result-title">[\s\S]*?<\/div>/gi) || [];
  const seenUrls = new Set<string>();
  const items: MedexSearchItem[] = [];

  for (const block of blocks) {
    // Skip sponsored ads cleanly
    if (/search-ad-label|\/to\/sad-cta/i.test(block)) continue;
    const linkMatch = block.match(
      /href="(https:\/\/medex\.com\.bd\/brands\/\d+\/[^"]+)"/i
    );
    if (!linkMatch) continue;
    const url = linkMatch[1];
    if (seenUrls.has(url)) continue;
    seenUrls.add(url);

    const anchorMatch = block.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
    const fullTitle = decodeHtmlText(anchorMatch?.[1] ?? "");
    if (!fullTitle) continue;

    const imgTitleMatch = block.match(/title=['"]([^'"]+)['"]/i);
    const parsed = parseSearchTitle(fullTitle, imgTitleMatch?.[1] ?? null);

    items.push({
      brandName: parsed.brandName,
      fullTitle,
      strength: parsed.strength,
      dosageForm: parsed.dosageForm,
      url,
    });
    if (items.length >= 8) break;
  }

  searchCache.set(cacheKey, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    items,
  });
  return items;
}

function extractSectionText(
  html: string,
  sectionId: string,
  maxLen = 520
): string | null {
  const re = new RegExp(
    `id="${sectionId}"[^>]*>[\\s\\S]*?<div[^>]*class="[^"]*ac-body[^"]*"[^>]*>([\\s\\S]*?)<\\/div>`,
    "i"
  );
  const directMatch = html.match(re);
  let raw = directMatch?.[1] ?? "";
  if (!raw) {
    const fallbackRe = new RegExp(
      `id="${sectionId}"[^>]*>([\\s\\S]{0,1600})`,
      "i"
    );
    const fb = html.match(fallbackRe);
    if (!fb) return null;
    // Stop before next section id or script/div boundary
    const cut = fb[1].split(/<h[234][^>]*class="[^"]*ac-header|<div\s+id="/i)[0];
    raw = cut;
  }
  const text = decodeHtmlText(raw)
    .replace(/^(?:Indications|Dosage|Side Effects|Precautions & Warnings|Storage Conditions)\s*/i, "")
    .replace(/\*\s*রেজিস্টার্ড চিকিৎসকের পরামর্শ মোতাবেক ঔষধ সেবন করুন\s*'?/g, "")
    .trim();
  if (!text) return null;
  return text.length > maxLen ? `${text.slice(0, maxLen).trim()}…` : text;
}

export async function fetchMedexBrandDetail(
  brandUrl: string
): Promise<MedexMedicineDetail | null> {
  if (!/^https:\/\/medex\.com\.bd\/brands\/\d+\/[a-z0-9-]+$/i.test(brandUrl)) {
    return null;
  }

  const cached = detailCache.get(brandUrl);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.detail;
  }

  const html = await fetchMedexHtml(brandUrl);
  if (!html) return null;

  const h1Match = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i);
  const h1Raw = h1Match?.[1] ?? "";
  const formSmallMatch = h1Raw.match(/<small[^>]*>([\s\S]*?)<\/small>/i);
  const dosageForm = formSmallMatch ? decodeHtmlText(formSmallMatch[1]) : null;
  const brandName = decodeHtmlText(
    h1Raw.replace(/<small[\s\S]*?<\/small>/gi, "")
  );

  const genericMatch = html.match(/title="Generic Name"[^>]*>([\s\S]*?)<\/div>/i);
  const strengthMatch = html.match(/title="Strength"[^>]*>([\s\S]*?)<\/div>/i);
  const mfgMatch = html.match(/title="Manufactured by"[^>]*>([\s\S]*?)<\/div>/i);

  let unitPriceText: string | null = null;
  const takaIdx = html.indexOf("৳");
  if (takaIdx >= 0) {
    const slice = decodeHtmlText(
      html.slice(Math.max(0, takaIdx - 40), takaIdx + 120)
    );
    const priceMatch = slice.match(
      /(?:Unit Price:\s*)?৳\s*[\d.,]+(?:\s*\([^)]+\))?/i
    );
    if (priceMatch) unitPriceText = priceMatch[0].trim();
  }

  const detail: MedexMedicineDetail = {
    brandName: brandName || "Medicine",
    genericName: genericMatch ? decodeHtmlText(genericMatch[1]) || null : null,
    strength: strengthMatch ? decodeHtmlText(strengthMatch[1]) || null : null,
    dosageForm,
    manufacturer: mfgMatch ? decodeHtmlText(mfgMatch[1]) || null : null,
    unitPriceText,
    indications: extractSectionText(html, "indications", 500),
    dosageGuide: extractSectionText(html, "dosage", 420),
    sideEffects: extractSectionText(html, "side_effects", 420),
    precautions: extractSectionText(html, "precautions", 450),
    storageConditions: extractSectionText(html, "storage_conditions", 260),
    sourceUrl: brandUrl,
    sourceName: "MedEx Bangladesh (medex.com.bd)",
    fetchedAtUtc: new Date().toISOString(),
  };

  detailCache.set(brandUrl, {
    expiresAt: Date.now() + CACHE_TTL_MS,
    detail,
  });
  return detail;
}

export async function lookupMedicineFromMedex(
  query: string,
  opts?: { fetchDetail?: boolean; brandUrl?: string | null }
): Promise<MedexLookupResponse> {
  const clean = query.trim();
  const curatedFallback = lookupMedicineReference(clean, clean);

  // Direct detail fetch if a specific MedEx URL was picked
  if (opts?.brandUrl) {
    const detail = await fetchMedexBrandDetail(opts.brandUrl);
    if (detail) {
      return {
        query: clean || detail.brandName,
        source: "medex_live",
        results: [],
        detail,
        curatedFallback,
      };
    }
  }

  if (clean.length < 2) {
    return {
      query: clean,
      source: curatedFallback ? "curated_fallback" : "unavailable",
      results: [],
      detail: null,
      curatedFallback,
    };
  }

  const results = await searchMedexBangladesh(clean);
  if (results.length > 0) {
    let detail: MedexMedicineDetail | null = null;
    if (opts?.fetchDetail) {
      detail = await fetchMedexBrandDetail(results[0].url);
    }
    return {
      query: clean,
      source: "medex_live",
      results,
      detail,
      curatedFallback,
    };
  }

  return {
    query: clean,
    source: curatedFallback ? "curated_fallback" : "unavailable",
    results: [],
    detail: null,
    curatedFallback,
  };
}
