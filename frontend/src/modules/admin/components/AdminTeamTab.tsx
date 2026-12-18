import { Button, EmptyState, Panel, SearchField, Select, TextField } from "@/shared/components/ui";
import { roleLabel } from "@/shared/utils/roles";
import type { User } from "../types";

type Props = {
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
  onChangeRole: (id: string, role: string) => void;
};

export function AdminTeamTab({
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
  onChangeRole,
}: Props) {
  return (
    <Panel id="team" className="admin-section">
      <div className="panel-head">
        <div>
          <h2 className="section-label">People</h2>
          <p className="meta !mt-0">
            Filter by place & role. Approve reporter/politician requests from registration.
          </p>
        </div>
        <Button
          type="button"
          size="sm"
          variant={pendingOnly ? "primary" : "ghost"}
          onClick={onPendingToggle}
        >
          {pendingOnly ? "Showing pending" : "Pending roles"}
        </Button>
      </div>

      <div className="form-section">
        <p className="form-section-title">Find people</p>
        <SearchField
          value={q}
          onChange={setQ}
          onSearch={() => onLoadUsers(q)}
          placeholder="Search name, email, or phone"
        />
        <div className="field-grid cols-2 admin-people-filters">
          <Select
            size="sm"
            label="Role"
            value={roleFilter}
            onChange={(e) => setRoleFilter(e.target.value)}
            options={[
              { value: "", label: "All roles" },
              { value: "citizen", label: "Citizen" },
              { value: "reporter", label: "Reporter" },
              { value: "politician", label: "Politician" },
              { value: "admin", label: "Admin" },
              { value: "super_admin", label: "Super admin" },
            ]}
          />
          <TextField
            size="sm"
            label="District"
            value={districtFilter}
            onChange={(e) => setDistrictFilter(e.target.value)}
            placeholder="e.g. Guntur"
          />
          <TextField
            size="sm"
            label="Mandal"
            value={mandalFilter}
            onChange={(e) => setMandalFilter(e.target.value)}
            placeholder="e.g. Tenali"
          />
          <TextField
            size="sm"
            label="Village"
            value={villageFilter}
            onChange={(e) => setVillageFilter(e.target.value)}
            placeholder="e.g. Angalakuduru"
          />
        </div>
        <div className="mt-2 flex flex-wrap gap-2">
          <Button type="button" size="sm" onClick={() => onLoadUsers(q)}>
            Apply filters
          </Button>
          <Button type="button" size="sm" variant="ghost" onClick={onClearFilters}>
            Clear
          </Button>
        </div>
      </div>

      {users.length === 0 ? (
        <EmptyState
          className="mt-3"
          title="No people found"
          description="Try another place/role filter, or clear filters."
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
                      aria-label={`Select role request for ${u.name}`}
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
                      Requested <strong>{roleLabel(u.requestedRole)}</strong> — awaiting approval
                    </p>
                  )}
                </div>
                <div className="admin-user-role">
                  <span className={`role-pill role-${u.role}`}>{roleLabel(u.role)}</span>
                  <span
                    className={`admin-trust-pill${u.verified ? " is-verified" : ""}`}
                    title={
                      u.verifiedLocked
                        ? "Verified locked by admin"
                        : "Trust score (verified at 70)"
                    }
                  >
                    {u.verified ? "✓ " : ""}
                    Trust {u.trustScore ?? 0}
                  </span>
                  {pendingRole && (
                    <div className="admin-role-actions">
                      <Button
                        type="button"
                        size="sm"
                        disabled={roleBusyId === u.id || bulkBusy}
                        onClick={() => onReviewRoleRequest(u.id, "approve")}
                      >
                        Approve
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={roleBusyId === u.id || bulkBusy}
                        onClick={() => onReviewRoleRequest(u.id, "reject")}
                      >
                        Reject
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
                      Recalc
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={roleBusyId === u.id || bulkBusy}
                      onClick={() => onToggleVerified(u)}
                    >
                      {u.verified ? "Unverify" : "Verify"}
                    </Button>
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
                        { value: "citizen", label: "Citizen" },
                        { value: "reporter", label: "Reporter" },
                        { value: "politician", label: "Politician" },
                        ...(currentUser?.role === "super_admin"
                          ? [{ value: "admin", label: "Admin" }]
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