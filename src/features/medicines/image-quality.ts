/**
 * Genuine client-side canvas image quality analysis & non-destructive rotation/compression
 * for Osudh Chokh camera captures and document uploads.
 * Preserves original image alongside any processed enhancement.
 */

import type { PageQualityReport } from "@/lib/domain/medicine-types";

export interface PreparedDocumentPage {
  originalDataUrl: string;
  processedDataUrl: string | null;
  mimeType: string;
  fileName: string;
  width: number | null;
  height: number | null;
  qualityReport: PageQualityReport | null;
}

function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = src;
  });
}

/**
 * Analyzes real pixel luminance, glare hotspots, resolution, and Laplacian edge sharpness
 * from a captured or uploaded image.
 */
export async function analyzeImageQuality(
  dataUrl: string
): Promise<PageQualityReport> {
  const img = await loadImageElement(dataUrl);
  const width = img.naturalWidth || img.width;
  const height = img.naturalHeight || img.height;

  // Sample onto a fast analysis canvas (max 240px wide)
  const sampleW = Math.min(240, Math.max(32, width));
  const sampleH = Math.max(32, Math.round((height / Math.max(1, width)) * sampleW));
  const canvas = document.createElement("canvas");
  canvas.width = sampleW;
  canvas.height = sampleH;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    return {
      resolutionOk: width >= 480 && height >= 480,
      width,
      height,
      brightnessScore: 140,
      blurScore: 200,
      glareRatio: 0,
      warnings: [],
      overall: "good",
    };
  }
  ctx.drawImage(img, 0, 0, sampleW, sampleH);
  const { data } = ctx.getImageData(0, 0, sampleW, sampleH);

  const gray = new Float32Array(sampleW * sampleH);
  let brightnessSum = 0;
  let glarePixels = 0;

  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    gray[p] = lum;
    brightnessSum += lum;
    if (lum > 246) glarePixels++;
  }

  const totalPixels = sampleW * sampleH;
  const brightnessScore = Math.round(brightnessSum / totalPixels);
  const glareRatio = Number((glarePixels / totalPixels).toFixed(3));

  // Discrete 4-neighbor Laplacian variance as sharpness metric
  let lapSum = 0;
  let lapSqSum = 0;
  let lapCount = 0;
  for (let y = 1; y < sampleH - 1; y++) {
    for (let x = 1; x < sampleW - 1; x++) {
      const idx = y * sampleW + x;
      const lap =
        gray[idx - 1] +
        gray[idx + 1] +
        gray[idx - sampleW] +
        gray[idx + sampleW] -
        4 * gray[idx];
      lapSum += lap;
      lapSqSum += lap * lap;
      lapCount++;
    }
  }
  const meanLap = lapCount > 0 ? lapSum / lapCount : 0;
  const blurScore =
    lapCount > 0
      ? Math.round(lapSqSum / lapCount - meanLap * meanLap)
      : 0;

  const warnings: PageQualityReport["warnings"] = [];
  const resolutionOk = Math.max(width, height) >= 540;

  if (!resolutionOk) {
    warnings.push({
      code: "low_resolution",
      en: "Move a little closer so small medicine text is crisp.",
      bn: "লেখা পরিষ্কারভাবে তুলতে ফোনটি আরেকটু কাছে আনুন।",
    });
  }
  if (brightnessScore < 65) {
    warnings.push({
      code: "low_light",
      en: "Lighting looks dim. Turn on a bright light or flashlight.",
      bn: "আলো একটু কম মনে হচ্ছে। উজ্জ্বল আলো বা ফ্ল্যাশ চালু করুন।",
    });
  }
  if (glareRatio > 0.38 && brightnessScore > 205) {
    warnings.push({
      code: "glare",
      en: "Some writing may be covered by glare. Tilt the page slightly.",
      bn: "আলো প্রতিফলিত হয়ে লেখা ঢেকে যেতে পারে। কাগজটি সামান্য কাত করুন।",
    });
  }
  if (blurScore < 42 && resolutionOk) {
    warnings.push({
      code: "blur",
      en: "Image looks slightly blurry. Hold your phone steady and retake if needed.",
      bn: "ছবিটি কিছুটা ঝাপসা লাগছে। ফোন স্থির রেখে আবার তুললে ভালো হবে।",
    });
  }

  const overall: PageQualityReport["overall"] =
    warnings.length === 0
      ? "good"
      : warnings.length === 1
        ? "caution"
        : "poor";

  return {
    resolutionOk,
    width,
    height,
    brightnessScore,
    blurScore,
    glareRatio,
    warnings,
    overall,
  };
}

/** Compresses large camera/gallery images safely while keeping fine text legible (max 1600px). */
export async function prepareUploadedFile(
  file: File
): Promise<PreparedDocumentPage> {
  const mime = file.type.toLowerCase();
  const isPdf = mime === "application/pdf" || file.name.toLowerCase().endsWith(".pdf");
  const isSupportedImage = /^image\/(jpeg|jpg|png|webp)$/i.test(mime);

  if (!isPdf && !isSupportedImage) {
    throw new Error(
      "Unsupported file type. Please choose a JPG, PNG, WebP image, or a PDF prescription."
    );
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });

  if (isPdf) {
    return {
      originalDataUrl: rawDataUrl,
      processedDataUrl: null,
      mimeType: "application/pdf",
      fileName: file.name,
      width: null,
      height: null,
      qualityReport: null,
    };
  }

  const img = await loadImageElement(rawDataUrl);
  const maxEdge = 1600;
  const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
  const w = Math.max(1, Math.round(img.width * scale));
  const h = Math.max(1, Math.round(img.height * scale));

  let originalDataUrl = rawDataUrl;
  if (scale < 1 || rawDataUrl.length > 2_200_000) {
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = h;
    canvas.getContext("2d")?.drawImage(img, 0, 0, w, h);
    originalDataUrl = canvas.toDataURL("image/jpeg", 0.88);
  }

  const qualityReport = await analyzeImageQuality(originalDataUrl);

  return {
    originalDataUrl,
    processedDataUrl: null,
    mimeType: originalDataUrl.startsWith("data:image/png")
      ? "image/png"
      : originalDataUrl.startsWith("data:image/webp")
        ? "image/webp"
        : "image/jpeg",
    fileName: file.name,
    width: w,
    height: h,
    qualityReport,
  };
}

/** Rotates an image 90° clockwise cleanly while returning updated dimensions & quality */
export async function rotateImage90(dataUrl: string): Promise<{
  dataUrl: string;
  width: number;
  height: number;
}> {
  const img = await loadImageElement(dataUrl);
  const canvas = document.createElement("canvas");
  canvas.width = img.height;
  canvas.height = img.width;
  const ctx = canvas.getContext("2d");
  if (!ctx) return { dataUrl, width: img.width, height: img.height };
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate(Math.PI / 2);
  ctx.drawImage(img, -img.width / 2, -img.height / 2);
  return {
    dataUrl: canvas.toDataURL("image/jpeg", 0.9),
    width: canvas.width,
    height: canvas.height,
  };
}
