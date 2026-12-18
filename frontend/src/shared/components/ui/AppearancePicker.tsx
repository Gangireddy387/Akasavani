"use client";

import { useAppearance } from "@/shared/providers/AppearanceProvider";
import { useAuth } from "@/shared/providers/AuthProvider";
import { appearanceToChatTheme } from "@/shared/appearance/themes";

export function AppearancePicker({
  compact = false,
}: {
  compact?: boolean;
}) {
  const { appearance, themes, setAppearance, setScheme } = useAppearance();
  const { user, token, updateProfile } = useAuth();

  async function pickAppearance(id: (typeof themes)[number]["id"]) {
    setAppearance(id);
    // Night theme is the dark look — no separate Dark toggle
    setScheme(id === "night" ? "dark" : "light");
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
        chatTheme: appearanceToChatTheme(id),
      });
    } catch {
      /* local appearance still applied */
    }
  }

  return (
    <div className={`appearance-picker ${compact ? "is-compact" : ""}`}>
      {!compact && (
        <div className="appearance-picker-head">
          <h2 className="section-label">Appearance</h2>
          <p className="meta !mt-0">
            Pick a look for the app and Messages. Use Night for a dark chat style.
          </p>
        </div>
      )}

      <div className="appearance-grid" role="radiogroup" aria-label="Appearance">
        {themes.map((theme) => {
          const active = theme.id === appearance;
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
              <span className="appearance-name">{theme.name}</span>
              {!compact && <span className="appearance-tag">{theme.tagline}</span>}
            </button>
          );
        })}
      </div>
    </div>
  );
}
