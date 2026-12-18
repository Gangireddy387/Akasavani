import { FormEvent, type Dispatch, type SetStateAction } from "react";
import { Button, Panel, Select, Spinner, TextField } from "@/shared/components/ui";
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
  form: AddMemberForm;
  setForm: Dispatch<SetStateAction<AddMemberForm>>;
  user: User | null;
  busy: boolean;
  onSubmit: (e: FormEvent) => void;
};

export function AdminMembersTab({ form, setForm, user, busy, onSubmit }: Props) {
  return (
    <Panel as="form" id="members" className="admin-section easy-form" onSubmit={onSubmit}>
      <div className="panel-head">
        <div>
          <h2 className="section-label">Add posting member</h2>
          <p className="meta !mt-0">Create an account for someone who has not registered yet.</p>
        </div>
      </div>

      <div className="form-section">
        <p className="form-section-title">1 · Account</p>
        <div className="field-grid cols-2">
          <TextField
            size="sm"
            label="Full name"
            value={form.name}
            onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label="Email"
            type="email"
            value={form.email}
            onChange={(e) => setForm((p) => ({ ...p, email: e.target.value }))}
            required
            inputMode="email"
            hint="Login ID"
          />
          <TextField
            size="sm"
            label="Phone (optional)"
            value={form.phone}
            onChange={(e) => setForm((p) => ({ ...p, phone: e.target.value }))}
            inputMode="tel"
          />
          <TextField
            size="sm"
            label="Temp password"
            value={form.password}
            onChange={(e) => setForm((p) => ({ ...p, password: e.target.value }))}
            required
            minLength={6}
            hint="Share once, ask them to change later"
          />
        </div>
      </div>

      <div className="form-section">
        <p className="form-section-title">2 · Role &amp; place</p>
        <div className="field-grid cols-2">
          <Select
            size="sm"
            label="Role"
            value={form.role}
            onChange={(e) => setForm((p) => ({ ...p, role: e.target.value }))}
            options={[
              { value: "reporter", label: "Reporter" },
              { value: "politician", label: "Politician" },
              ...(user?.role === "super_admin"
                ? [{ value: "admin", label: "Admin" }]
                : []),
              { value: "citizen", label: "Citizen" },
            ]}
            hint="Reporter = post · Politician = live · Citizen = read"
          />
          <TextField
            size="sm"
            label="District"
            value={form.district}
            onChange={(e) => setForm((p) => ({ ...p, district: e.target.value }))}
            required
          />
          <TextField
            size="sm"
            label="Mandal"
            value={form.mandal}
            onChange={(e) => setForm((p) => ({ ...p, mandal: e.target.value }))}
          />
        </div>
      </div>

      <div className="compose-actions">
        <Button type="submit" size="sm" disabled={busy}>
          {busy ? (
            <>
              <Spinner size="sm" label="Saving" /> Saving…
            </>
          ) : (
            "Add member"
          )}
        </Button>
      </div>
    </Panel>
  );
}