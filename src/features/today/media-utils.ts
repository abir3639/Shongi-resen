/**
 * Client-side helpers for compressing camera/gallery photos cleanly before upload
 * and formatting relative timestamps in English and Bangla.
 */

export async function compressImageFileToDataUrl(
  file: File,
  maxEdge = 1120,
  quality = 0.82
): Promise<string> {
  if (!/^image\/(jpeg|jpg|png|webp)$/i.test(file.type)) {
    throw new Error("Please select a JPEG, PNG, or WebP photo.");
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ""));
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.readAsDataURL(file);
  });

  // If already small enough (< 350 KB), keep directly if valid image type
  if (rawDataUrl.length < 480_000) {
    return rawDataUrl;
  }

  return new Promise<string>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, maxEdge / Math.max(img.width, img.height));
      const w = Math.max(1, Math.round(img.width * scale));
      const h = Math.max(1, Math.round(img.height * scale));
      const canvas = document.createElement("canvas");
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext("2d");
      if (!ctx) {
        resolve(rawDataUrl);
        return;
      }
      ctx.drawImage(img, 0, 0, w, h);
      const out = canvas.toDataURL("image/jpeg", quality);
      resolve(out);
    };
    img.onerror = () => reject(new Error("Could not decode image."));
    img.src = rawDataUrl;
  });
}

export function formatRelativeTime(
  isoUtc: string,
  lang: "en" | "bn",
  nowMs: number
): string {
  const ts = Date.parse(isoUtc);
  if (Number.isNaN(ts) || !nowMs) return "";
  const diffMin = Math.max(0, Math.round((nowMs - ts) / 60_000));
  if (diffMin < 1) return lang === "bn" ? "এইমাত্র" : "Just now";
  if (diffMin < 60) {
    return lang === "bn" ? `${diffMin} মিনিট আগে` : `${diffMin} min ago`;
  }
  const diffHours = Math.round(diffMin / 60);
  if (diffHours < 24) {
    return lang === "bn" ? `${diffHours} ঘণ্টা আগে` : `${diffHours} hr ago`;
  }
  const diffDays = Math.round(diffHours / 24);
  return lang === "bn" ? `${diffDays} দিন আগে` : `${diffDays}d ago`;
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "F";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
