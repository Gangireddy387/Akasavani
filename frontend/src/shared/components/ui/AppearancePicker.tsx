"use client";

import { useAppearance } from "@/shared/providers/AppearanceProvider";
import { useAuth } from "@/shared/providers/AuthProvider";
import { appearanceToChatTheme, type AppearanceId } from "@/shared/appearance/themes";
import { t, type DictKey } from "@/shared/i18n/translations";

const APPEARANCE_COPY: Record<AppearanceId, { name: DictKey; tagline: DictKey }> = {
  coastal: { name: "themeCoastal", tagline: "themeCoastalHint" },
  monsoon: { name: "themeMonsoon", tagline: "themeMonsoonHint" },
  harbor: { name: "themeHarbor", tagline: "themeHarborHint" },
  leaf: { name: "themeLeaf", tagline: "themeLeafHint" },
  classic: { name: "themeClassic", tagline: "themeClassicHint" },
  ocean: { name: "themeOcean", tagline: "themeOceanHint" },
  dusk: { name: "themeDusk", tagline: "themeDuskHint" },
  warm: { name: "themeSunset", tagline: "themeSunsetHint" },
  night: { name: "themeNight", tagline: "themeNightHint" },
};

export function AppearancePicker() {
  const { appearance, themes, setAppearance, setScheme } = useAppearance();
  const { user, token, locale, updateProfile } = useAuth();

  async function pickAppearance(id: AppearanceId) {
    const nextScheme = id === "night" ? "dark" : "light";
    setAppearance(id);
    // Night theme is the dark look — no separate Dark toggle
    setScheme(nextScheme);
    if (!token || !user) return;
    try {
      await updateProfile({
        name: user.name,
        bio: user.bio || "",
        avatar: user.avatar || "",
        state: user.location.state,
        district: user.location.district,
        mandal: user.location.mandal,
        village: user.location.village,
        language: user.language,
        appearance: id,
        colorScheme: nextScheme,
        chatTheme: appearanceToChatTheme(id),
      });
    } catch {
      /* local appearance still applied for this account */
    }
  }

  return (
    <div className="appearance-picker">
      <div className="appearance-picker-head">
        <h2 className="section-label">{t(locale, "appearance")}</h2>
        <p className="meta !mt-0">
          {t(locale, "appearanceHint")}
        </p>
      </div>

      <div className="appearance-grid" role="radiogroup" aria-label={t(locale, "appearance")}>
        {themes.map((theme) => {
          const active = theme.id === appearance;
          const copy = APPEARANCE_COPY[theme.id];
          return (
            <button
              key={theme.id}
              type="button"
              role="radio"
              aria-checked={active}
              className={`appearance-card ${active ? "is-active" : ""}`}
              onClick={() => void pickAppearance(theme.id)}
            >
              <span className="appearance-swatches" aria-hidden>
                {theme.swatches.map((c) => (
                  <i key={c} style={{ background: c }} />
                ))}
              </span>
              <span className="appearance-name">{t(locale, copy.name)}</span>
              <span className="appearance-tag">{t(locale, copy.tagline)}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
