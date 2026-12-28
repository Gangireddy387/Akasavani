export type WeatherKind =
  | "clear"
  | "partlyCloudy"
  | "cloudy"
  | "fog"
  | "drizzle"
  | "rain"
  | "snow"
  | "thunder";

/** Groups WMO weather codes (as returned by Open-Meteo) into the conditions we show. */
export function weatherKind(code: number): WeatherKind {
  if (code === 0) return "clear";
  if (code === 1 || code === 2) return "partlyCloudy";
  if (code === 3) return "cloudy";
  if (code === 45 || code === 48) return "fog";
  if (code >= 51 && code <= 57) return "drizzle";
  if ((code >= 61 && code <= 67) || (code >= 80 && code <= 82)) return "rain";
  if ((code >= 71 && code <= 77) || code === 85 || code === 86) return "snow";
  if (code >= 95) return "thunder";
  return "cloudy";
}

export const WEATHER_LABEL_KEYS = {
  clear: "wxClear",
  partlyCloudy: "wxPartlyCloudy",
  cloudy: "wxCloudy",
  fog: "wxFog",
  drizzle: "wxDrizzle",
  rain: "wxRain",
  snow: "wxSnow",
  thunder: "wxThunder",
} as const satisfies Record<WeatherKind, string>;
