import { FormEvent, type Dispatch, type SetStateAction } from "react";
import { Button, Panel, Select, Spinner, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import type { User } from "../types";

export type AddMemberForm = {
  name: string;
  email: string;
  phone: string;
  password: string;
  district: string;
  mandal: string;
  village: string;
  state: string;
  role: string;
};

type Props = {
  locale: Locale;
  form: AddMemberForm;
  setForm: Dispatch<SetStateAction<AddMemberForm>>;
  user: User | null;
  busy: boolean;
  onSubmit: (e: FormEvent) => void;
};

export function AdminMembersTab({ locale, form, setForm, user, busy, onSubmit }: Props) {
  return (
    <Panel as="form" id="members" className="admin-section easy-form" onSubmit={onSubmit}>
      <div className="panel-head">
        <div>
          <h2 className="section-label">{t(locale, "addPostingMember")}</h2>
          <p className="meta !mt-0">{t(locale, "addMemberHint")}</p>
        </div>
      </div>

      <div className="form-section">
        <p className="form-section-title">{t(locale, "accountSection")}</p>
        <div className="field-grid cols-2">
          <TextField
            size="sm"
            label={t(locale, "fullName")}
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label={t(locale, "email")}
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            required
            inputMode="email"
            hint={t(locale, "loginId")}
          />
          <TextField
            size="sm"
            label={t(locale, "phoneOptional")}
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            inputMode="tel"
          />
          <TextField
            size="sm"
            label={t(locale, "tempPassword")}
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            required
            minLength={8}
            hint={t(locale, "tempPasswordHint")}
          />
        </div>
      </div>

      <div className="form-section">
        <p className="form-section-title">{t(locale, "rolePlaceSection")}</p>
        <div className="field-grid cols-2">
          <Select
            size="sm"
            label={t(locale, "role")}
            value={form.role}
            onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            options={[
              { value: "reporter", label: t(locale, "roleReporter") },
              { value: "politician", label: t(locale, "rolePolitician") },
              ...(user?.role === "super_admin"
                ? [{ value: "admin", label: t(locale, "roleAdmin") }]
                : []),
              { value: "citizen", label: t(locale, "roleCitizen") },
            ]}
            hint={t(locale, "roleDeskHint")}
          />
          <TextField
            size="sm"
            label={t(locale, "district")}
            value={form.district}
            onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label={t(locale, "mandal")}
            value={form.mandal}
            onChange={(e) => setForm((p) => ({ ...p, mandal: e.target.value }))}
          />
        </div>
      </div>

      <div className="compose-actions">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? (
            <>
              <Spinner size="sm" label={t(locale, "saving")} /> {t(locale, "saving")}
            </>
          ) : (
            t(locale, "addMember")
          )}
        </Button>
      </div>
    </Panel>
  );
}
