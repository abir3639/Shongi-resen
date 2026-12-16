import { connection } from "next/server";
import { requireServerSession } from "@/lib/server/auth";
import { jsonError, jsonOk } from "@/lib/server/http";

interface WeatherCacheEntry {
  expiresAt: number;
  payload: WeatherResponse;
}

export interface WeatherResponse {
  available: boolean;
  city: string;
  temperatureC: number | null;
  condition: "clear" | "partly_cloudy" | "cloudy" | "rain" | "storm" | "fog" | "unknown";
  isDay: boolean | null;
  weatherCode: number | null;
  observedAtUtc: string | null;
}

const WEATHER_CACHE = new Map<string, WeatherCacheEntry>();
const CACHE_TTL_MS = 10 * 60 * 1000;

const KNOWN_CITIES: Record<string, { name: string; lat: number; lon: number }> = {
  dhaka: { name: "Dhaka", lat: 23.8103, lon: 90.4125 },
  chattogram: { name: "Chattogram", lat: 22.3569, lon: 91.7832 },
  chittagong: { name: "Chattogram", lat: 22.3569, lon: 91.7832 },
  sylhet: { name: "Sylhet", lat: 24.8949, lon: 91.8687 },
  rajshahi: { name: "Rajshahi", lat: 24.3745, lon: 88.6042 },
  khulna: { name: "Khulna", lat: 22.8456, lon: 89.5403 },
  barishal: { name: "Barishal", lat: 22.701, lon: 90.3535 },
  rangpur: { name: "Rangpur", lat: 25.7439, lon: 89.2752 },
  mymensingh: { name: "Mymensingh", lat: 24.7471, lon: 90.4203 },
  london: { name: "London", lat: 51.5072, lon: -0.1276 },
  toronto: { name: "Toronto", lat: 43.6532, lon: -79.3832 },
  "new york": { name: "New York", lat: 40.7128, lon: -74.006 },
  sydney: { name: "Sydney", lat: -33.8688, lon: 151.2093 },
};

function mapWmoCode(code: number): WeatherResponse["condition"] {
  if (code === 0 || code === 1) return "clear";
  if (code === 2) return "partly_cloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if ((code >= 51 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if (code >= 95) return "storm";
  return "partly_cloudy";
}

export async function GET(request: Request) {
  await connection();
  try {
    await requireServerSession();
    const url = new URL(request.url);
    const cityParam = (url.searchParams.get("city") || "").trim();
    const latParam = url.searchParams.get("lat");
    const lonParam = url.searchParams.get("lon");

    let lat: number | null =
      latParam !== null && Number.isFinite(Number(latParam))
        ? Number(latParam)
        : null;
    let lon: number | null =
      lonParam !== null && Number.isFinite(Number(lonParam))
        ? Number(lonParam)
        : null;
    let resolvedCity = cityParam;

    if (lat === null || lon === null) {
      const key = cityParam.toLowerCase();
      if (key && KNOWN_CITIES[key]) {
        lat = KNOWN_CITIES[key].lat;
        lon = KNOWN_CITIES[key].lon;
        resolvedCity = KNOWN_CITIES[key].name;
      } else if (cityParam) {
        try {
          const geoRes = await fetch(
            `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(
              cityParam
            )}&count=1&language=en&format=json`,
            { signal: AbortSignal.timeout(4500) }
          );
          if (geoRes.ok) {
            const geoJson = (await geoRes.json()) as {
              results?: { name?: string; latitude?: number; longitude?: number }[];
            };
            const first = geoJson.results?.[0];
            if (
              first &&
              typeof first.latitude === "number" &&
              typeof first.longitude === "number"
            ) {
              lat = first.latitude;
              lon = first.longitude;
              resolvedCity = first.name || cityParam;
            }
          }
        } catch {
          // Graceful offline/network fallback below — never invent a temperature
        }
      }
    }

    if (lat === null || lon === null) {
      return jsonOk<WeatherResponse>({
        available: false,
        city: resolvedCity,
        temperatureC: null,
        condition: "unknown",
        isDay: null,
        weatherCode: null,
        observedAtUtc: null,
      });
    }

    const cacheKey = `${lat.toFixed(2)},${lon.toFixed(2)}`;
    const cached = WEATHER_CACHE.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return jsonOk<WeatherResponse>({
        ...cached.payload,
        city: resolvedCity || cached.payload.city,
      });
    }

    try {
      const wRes = await fetch(
        `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current=temperature_2m,weather_code,is_day&timezone=auto`,
        { signal: AbortSignal.timeout(5000) }
      );
      if (!wRes.ok) {
        throw new Error(`Open-Meteo returned ${wRes.status}`);
      }
      const wJson = (await wRes.json()) as {
        current?: {
          temperature_2m?: number;
          weather_code?: number;
          is_day?: number;
        };
      };
      const temp = wJson.current?.temperature_2m;
      const code = wJson.current?.weather_code;
      const isDay = wJson.current?.is_day;

      if (typeof temp !== "number") {
        throw new Error("Missing temperature");
      }

      const payload: WeatherResponse = {
        available: true,
        city: resolvedCity || "Local area",
        temperatureC: Math.round(temp),
        condition: typeof code === "number" ? mapWmoCode(code) : "unknown",
        isDay: typeof isDay === "number" ? isDay === 1 : null,
        weatherCode: typeof code === "number" ? code : null,
        observedAtUtc: new Date().toISOString(),
      };

      WEATHER_CACHE.set(cacheKey, {
        expiresAt: Date.now() + CACHE_TTL_MS,
        payload,
      });
      return jsonOk<WeatherResponse>(payload);
    } catch {
      return jsonOk<WeatherResponse>({
        available: false,
        city: resolvedCity,
        temperatureC: null,
        condition: "unknown",
        isDay: null,
        weatherCode: null,
        observedAtUtc: null,
      });
    }
  } catch (err) {
    return jsonError(err);
  }
}
