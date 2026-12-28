"use client";

import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { track } from "@/shared/analytics/analytics";
import {
  useDataSaver,
  useDataSaverPref,
  writeDataSaverPref,
  type DataSaverPref,
} from "./dataSaver";

const OPTIONS: [DataSaverPref, "dataSaverAuto" | "dataSaverOn" | "dataSaverOff"][] = [
  ["auto", "dataSaverAuto"],
  ["on", "dataSaverOn"],
  ["off", "dataSaverOff"],
];

export function DataSaverSettings({ locale }: { locale: Locale }) {
  const pref = useDataSaverPref();
  const active = useDataSaver();

  return (
    <>
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "dataSaver")}</h2>
      </div>
      <p className="meta !mt-0">{t(locale, "dataSaverHint")}</p>
      <div className="feed-settings-scope mt-3" role="radiogroup" aria-label={t(locale, "dataSaver")}>
        {OPTIONS.map(([key, label]) => (
          <button
            key={key}
            type="button"
            role="radio"
            aria-checked={pref === key}
            className={`scope-btn ${pref === key ? "is-active" : ""}`}
            onClick={() => {
              writeDataSaverPref(key);
              track("data_saver_set", { pref: key });
            }}
          >
            {t(locale, label)}
          </button>
        ))}
      </div>
      <p className="meta mt-3">
        {pref === "auto" ? t(locale, "dataSaverAutoHint") : null}
        {pref === "auto" && active ? ` ${t(locale, "dataSaverActiveNow")}` : null}
      </p>
    </>
  );
}
