import { TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale, PressDetails } from "@/shared/types/models";

export const ID_PHOTO_TYPES = "image/png,image/jpeg,image/webp";
const ID_PHOTO_MAX = 8 * 1024 * 1024;

export type PressForm = {
  organisation: string;
  designation: string;
  pressId: string;
  coverageArea: string;
  experienceYears: string;
};

export const EMPTY_PRESS: PressForm = {
  organisation: "",
  designation: "",
  pressId: "",
  coverageArea: "",
  experienceYears: "",
};

export function pressPayload(form: PressForm): Omit<PressDetails, "hasIdPhoto"> {
  const years = form.experienceYears.trim();
  return {
    organisation: form.organisation.trim(),
    designation: form.designation.trim(),
    pressId: form.pressId.trim(),
    coverageArea: form.coverageArea.trim(),
    experienceYears: years ? Number(years) : null,
  };
}

/** Returns an error message, or "" when the file is fine to upload. */
export function idPhotoProblem(file: File, locale: Locale) {
  if (!ID_PHOTO_TYPES.split(",").includes(file.type)) return t(locale, "choosePhoto");
  if (file.size > ID_PHOTO_MAX) return t(locale, "photoTooLarge");
  return "";
}

type Props = {
  locale: Locale;
  value: PressForm;
  onChange: (next: PressForm) => void;
};

/** Reporter details, shared by sign-up and the profile page. */
export function PressFields({ locale, value, onChange }: Props) {
  const set = (key: keyof PressForm, next: string) => onChange({ ...value, [key]: next });
  return (
    <div className="field-grid cols-2">
      <TextField
        size="sm"
        label={t(locale, "pressOrganisation")}
        value={value.organisation}
        onChange={(e) => set("organisation", e.target.value)}
        maxLength={120}
        autoComplete="organization"
      />
      <TextField
        size="sm"
        label={t(locale, "pressDesignation")}
        value={value.designation}
        onChange={(e) => set("designation", e.target.value)}
        maxLength={80}
        autoComplete="organization-title"
      />
      <TextField
        size="sm"
        label={t(locale, "pressIdNumber")}
        value={value.pressId}
        onChange={(e) => set("pressId", e.target.value)}
        maxLength={60}
        autoComplete="off"
      />
      <TextField
        size="sm"
        label={t(locale, "pressExperience")}
        value={value.experienceYears}
        onChange={(e) =>
          set("experienceYears", e.target.value.replace(/\D/g, "").slice(0, 2))
        }
        inputMode="numeric"
      />
      <TextField
        className="span-2"
        size="sm"
        label={t(locale, "pressCoverage")}
        value={value.coverageArea}
        onChange={(e) => set("coverageArea", e.target.value)}
        maxLength={160}
      />
    </div>
  );
}
