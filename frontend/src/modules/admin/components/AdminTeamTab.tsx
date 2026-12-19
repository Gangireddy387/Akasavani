import { Button, EmptyState, Panel, SearchField, Select, TextField } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { roleLabel } from "@/shared/utils/roles";
import type { User } from "../types";

type Props = {
  locale: Locale;
  users: User[];
  currentUser: User | null;
  q: string;
  setQ: (q: string) => void;
  roleFilter: string;
  setRoleFilter: (v: string) => void;
  districtFilter: string;
  setDistrictFilter: (v: string) => void;
  mandalFilter: string;
  setMandalFilter: (v: string) => void;
  villageFilter: string;
  setVillageFilter: (v: string) => void;
  pendingOnly: boolean;
  selectedSet: Set<string>;
  bulkBusy: boolean;
  roleBusyId: string | null;
  onLoadUsers: (search?: string) => void;
  onPendingToggle: () => void;
  onClearFilters: () => void;
  onToggleSelected: (id: string) => void;
  onReviewRoleRequest: (id: string, action: "approve" | "reject") => void;
  onRecomputeTrust: (id: string) => void;
  onToggleVerified: (target: User) => void;
  onToggleBan: (target: User) => void;
  onChangeRole: (id: string, role: string) => void;
};

export function AdminTeamTab({
  locale,
  users,
  currentUser,
  q,
  setQ,
  roleFilter,
  setRoleFilter,
  districtFilter,
  setDistrictFilter,
  mandalFilter,
  setMandalFilter,
  villageFilter,
  setVillageFilter,
  pendingOnly,
  onLoadUsers,
  onPendingToggle,
  onClearFilters,
  selectedSet,
  bulkBusy,
  roleBusyId,
  onToggleSelected,
  onReviewRoleRequest,
  onRecomputeTrust,
  onToggleVerified,
  onToggleBan,
  onChangeRole,
}: Props) {
  return (
    <Panel id="team" className="admin-section">
      <div className="panel-head">
        <div>
          <h2 className="section-label">{t(locale, "people")}</h2>
          <p className="meta !mt-0">{t(locale, "teamFilterHint")}</p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={pendingOnly ? "primary" : "ghost"}
          onClick={onPendingToggle}
        >
          {pendingOnly ? t(locale, "showingPending") : t(locale, "pendingRoles")}
        </Button>
      </div>

      <div className="form-section">
        <p className="form-section-title">{t(locale, "findPeople")}</p>
        <SearchField
          value={q}
          onChange={setQ}
          onSearch={() => onLoadUsers(q)}
          placeholder={t(locale, "searchNameEmailPhone")}
        />
        <div className="field-grid cols-2 admin-people-filters">
          <Select
            size="sm"
            label={t(locale, "role")}
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: "", label: t(locale, "allRoles") },
              { value: "citizen", label: t(locale, "roleCitizen") },
              { value: "reporter", label: t(locale, "roleReporter") },
              { value: "politician", label: t(locale, "rolePolitician") },
              { value: "admin", label: t(locale, "roleAdmin") },
              { value: "super_admin", label: t(locale, "roleSuperAdmin") },
            ]}
          />
          <TextField
            size="sm"
            label={t(locale, "district")}
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder={t(locale, "placeExampleDistrict")}
          />
          <TextField
            size="sm"
            label={t(locale, "mandal")}
            value={mandalFilter}
            onChange={(e) => setMandalFilter(e.target.value)}
            placeholder={t(locale, "placeExampleMandal")}
          />
          <TextField
            size="sm"
            label={t(locale, "village")}
            value={villageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            placeholder={t(locale, "placeExampleVillage")}
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => onLoadUsers(q)}>
            {t(locale, "applyFilters")}
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClearFilters}>
            {t(locale, "clear")}
          </Button>
        </div>
      </div>

      {users.length === 0 ? (
        <EmptyState
          className="mt-3"
          title={t(locale, "noPeopleFound")}
          description={t(locale, "noPeopleFoundHint")}
        />
      ) : (
        <div className="admin-user-list mt-3">
          {users.map((u) => {
            const pendingRole = u.roleStatus === "pending" && u.requestedRole;
            const checked = pendingRole && selectedSet.has(u.id);
            return (
              <div key={u.id} className={`admin-user-row${checked ? " is-selected" : ""}`}>
                {pendingRole ? (
                  <label className="admin-select-hit admin-select-hit--row">
                    <input
                      type="checkbox"
                      checked={Boolean(checked)}
                      disabled={bulkBusy}
                      onChange={() => onToggleSelected(u.id)}
                      aria-label={tf(locale, "selectRoleRequest", { name: u.name })}
                    />
                  </label>
                ) : null}
                <div className="min-w-0">
                  <p className="admin-user-name">{u.name}</p>
                  <p className="meta !mt-0">
                    {u.email || u.phone}
                    {" · "}
                    {[u.location.village, u.location.mandal, u.location.district]
                      .filter(Boolean)
                      .join(" · ")}
                  </p>
                  {pendingRole && u.requestedRole && (
                    <p className="admin-role-request">
                      {tf(locale, "requestedAwaiting", {
                        role: roleLabel(u.requestedRole, locale),
                      })}
                    </p>
                  )}
                </div>
                <div className="admin-user-role">
                  <span className={`role-pill role-${u.role}`}>{roleLabel(u.role, locale)}</span>
                  {u.banned ? <span className="role-pill">{t(locale, "banned")}</span> : null}
                  <span
                    className={`admin-trust-pill${u.verified ? " is-verified" : ""}`}
                    title={
                      u.verifiedLocked
                        ? t(locale, "verifiedLocked")
                        : (u.trustScore ?? 0) >= 70
                          ? t(locale, "trustedAt70")
                          : t(locale, "trustScoreAt")
                    }
                  >
                    {u.verified ? "✓ " : ""}
                    {tf(locale, "trustN", { n: u.trustScore ?? 0 })}
                  </span>
                  {pendingRole && (
                    <div className="admin-role-actions">
                      <Button
                        type="button"
                        size="sm"
                        disabled={roleBusyId === u.id || bulkBusy}
                        onClick={() => onReviewRoleRequest(u.id, "approve")}
                      >
                        {t(locale, "approve")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={roleBusyId === u.id || bulkBusy}
                        onClick={() => onReviewRoleRequest(u.id, "reject")}
                      >
                        {t(locale, "reject")}
                      </Button>
                    </div>
                  )}
                  <div className="admin-role-actions">
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={roleBusyId === u.id || bulkBusy}
                      onClick={() => onRecomputeTrust(u.id)}
                    >
                      {t(locale, "recalc")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={roleBusyId === u.id || bulkBusy}
                      onClick={() => onToggleVerified(u)}
                    >
                      {u.verified ? t(locale, "unverify") : t(locale, "verify")}
                    </Button>
                    {u.role !== "super_admin" && u.id !== currentUser?.id && (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={roleBusyId === u.id || bulkBusy}
                        onClick={() => onToggleBan(u)}
                      >
                        {u.banned ? t(locale, "unban") : t(locale, "ban")}
                      </Button>
                    )}
                  </div>
                  {u.role !== "super_admin" && u.id !== currentUser?.id && (
                    <Select
                      size="sm"
                      disabled={roleBusyId === u.id}
                      value={
                        u.role === "admin" ||
                        u.role === "reporter" ||
                        u.role === "politician" ||
                        u.role === "citizen"
                          ? u.role
                          : "citizen"
                      }
                      onChange={(e) => onChangeRole(u.id, e.target.value)}
                      options={[
                        { value: "citizen", label: t(locale, "roleCitizen") },
                        { value: "reporter", label: t(locale, "roleReporter") },
                        { value: "politician", label: t(locale, "rolePolitician") },
                        ...(currentUser?.role === "super_admin"
                          ? [{ value: "admin", label: t(locale, "roleAdmin") }]
                          : []),
                      ]}
                    />
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </Panel>
  );
}
