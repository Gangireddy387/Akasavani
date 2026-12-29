import { useEffect, useState } from "react";
import { Button, EmptyState, Panel, SearchField, Select, TextField } from "@/shared/components/ui";
import { t, tf } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { roleLabel } from "@/shared/utils/roles";
import { LinkActions } from "@/shared/components/LinkActions";
import type { User } from "../types";
import {
  AdminUserProfile,
  PersonAvatar,
  PersonBadges,
  detailsFilled,
  formatDay,
} from "./AdminUserProfile";

type TeamView = "table" | "grid";
const VIEW_KEY = "akasavani_team_view";

const CONTACT_ICONS = {
  phone:
    "M5 4h4l2 5-2.5 1.5a11 11 0 0 0 5 5L15 13l5 2v4a1 1 0 0 1-1 1A15 15 0 0 1 4 5a1 1 0 0 1 1-1z",
  email: "M4 6h16v12H4zM4 7l8 6 8-6",
};

function placeOf(u: User) {
  return [u.location.village, u.location.mandal, u.location.district].filter(Boolean).join(", ");
}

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
  error: string;
  onLoadUsers: (search?: string) => void;
  onPendingToggle: () => void;
  onClearFilters: () => void;
  onToggleSelected: (id: string) => void;
  onReviewRoleRequest: (id: string, action: "approve" | "reject") => void;
  onReviewAccountApproval: (id: string, action: "approve" | "reject") => void;
  onRecomputeTrust: (id: string) => void;
  onToggleVerified: (target: User) => void;
  onToggleBan: (target: User) => void;
  onDeleteAccount: (target: User) => void;
  onConfirmDeleteAccount: (target: User) => void;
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
  error,
  onToggleSelected,
  onReviewRoleRequest,
  onReviewAccountApproval,
  onRecomputeTrust,
  onToggleVerified,
  onToggleBan,
  onDeleteAccount,
  onConfirmDeleteAccount,
  onChangeRole,
}: Props) {
  const canDeleteAccounts = currentUser?.role === "super_admin";

  function canDelete(u: User) {
    return canDeleteAccounts && u.id !== currentUser?.id;
  }
  const [view, setView] = useState<TeamView>("grid");
  const [openId, setOpenId] = useState<string | null>(null);
  const openUser = users.find((u) => u.id === openId);

  useEffect(() => {
    // Phones always get cards; wider screens remember the last choice
    if (window.matchMedia("(max-width: 767px)").matches) return;
    setView(localStorage.getItem(VIEW_KEY) === "grid" ? "grid" : "table");
  }, []);

  function changeView(next: TeamView) {
    setView(next);
    localStorage.setItem(VIEW_KEY, next);
  }

  const missing = <em className="admin-detail-missing">{t(locale, "teamMissing")}</em>;

  function filledNote(u: User) {
    const filled = detailsFilled(u);
    return (
      <span className={filled.n < filled.total ? "admin-detail-missing" : ""}>
        {tf(locale, "teamDetailsFilled", { n: filled.n, total: filled.total })}
      </span>
    );
  }

  function requestNote(u: User) {
    if (u.accountStatus === "pending") {
      return <p className="admin-role-request">{t(locale, "accountAwaitingApproval")}</p>;
    }
    if (u.roleStatus !== "pending" || !u.requestedRole) return null;
    return (
      <p className="admin-role-request">
        {tf(locale, "requestedAwaiting", { role: roleLabel(u.requestedRole, locale) })}
      </p>
    );
  }

  function selectBox(u: User) {
    const accountWaiting = u.accountStatus === "pending" && currentUser?.role === "super_admin";
    const roleWaiting = u.accountStatus !== "pending" && u.roleStatus === "pending" && u.requestedRole;
    if (!accountWaiting && !roleWaiting) return null;
    return (
      <input
        type="checkbox"
        checked={selectedSet.has(u.id)}
        disabled={bulkBusy}
        onChange={() => onToggleSelected(u.id)}
        aria-label={tf(locale, "selectRoleRequest", { name: u.name })}
      />
    );
  }

  function contactLine(kind: "phone" | "email", value: string) {
    return (
      <li className={value ? "" : "is-empty"} title={value || undefined}>
        <svg viewBox="0 0 24 24" aria-hidden>
          <path d={CONTACT_ICONS[kind]} />
        </svg>
        <span className="chat-visually-hidden">{t(locale, kind)}: </span>
        {value ? (
          <LinkActions locale={locale} value={value} kind={kind === "phone" ? "phone" : "email"} />
        ) : (
          <span>{`${t(locale, kind)}: ${t(locale, "teamMissing")}`}</span>
        )}
      </li>
    );
  }

  /** Completeness bar, plus a button whose hit area covers the whole card. */
  function cardFooter(u: User) {
    const { n, total } = detailsFilled(u);
    return (
      <div className="admin-person-foot">
        <div className={`admin-person-progress${n === total ? " is-complete" : ""}`}>
          <span>{tf(locale, "teamDetailsFilled", { n, total })}</span>
          <span className="admin-person-track" aria-hidden>
            <span style={{ width: `${(n / total) * 100}%` }} />
          </span>
        </div>
        <div className="admin-person-foot-actions">
          {canDelete(u) ? (
            <button
              type="button"
              className="admin-person-delete"
              disabled={roleBusyId === u.id || bulkBusy}
              onClick={() => onDeleteAccount(u)}
              aria-label={`${t(locale, "deleteAccount")}: ${u.name}`}
            >
              {t(locale, "deleteAccount")}
            </button>
          ) : null}
          <button
            type="button"
            className="admin-person-open"
            onClick={() => setOpenId(u.id)}
            aria-label={`${t(locale, "teamViewProfile")}: ${u.name}`}
          >
            {t(locale, "teamViewProfile")}
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M9 6l6 6-6 6" />
            </svg>
          </button>
        </div>
      </div>
    );
  }

  function profileButton(u: User) {
    return (
      <Button
        size="sm"
        variant="ghost"
        onClick={() => setOpenId(u.id)}
        aria-label={`${t(locale, "teamViewProfile")}: ${u.name}`}
      >
        {t(locale, "teamViewProfile")}
      </Button>
    );
  }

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
        <>
          <div className="admin-view-toggle" role="group" aria-label={t(locale, "teamView")}>
            {(["table", "grid"] as const).map((id) => (
              <button
                key={id}
                type="button"
                aria-pressed={view === id}
                onClick={() => changeView(id)}
              >
                {t(locale, id === "table" ? "teamViewTable" : "teamViewGrid")}
              </button>
            ))}
          </div>

          {view === "table" ? (
            <div className="admin-people-scroll">
              <table className="admin-people-table">
                <thead>
                  <tr>
                    <th>{t(locale, "member")}</th>
                    <th>{t(locale, "phone")}</th>
                    <th>{t(locale, "location")}</th>
                    <th>{t(locale, "status")}</th>
                    <th>{t(locale, "details")}</th>
                    <th>{t(locale, "teamMemberSince")}</th>
                    <th aria-label={t(locale, "teamViewProfile")} />
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id} className={selectedSet.has(u.id) ? "is-selected" : ""}>
                      <td>
                        <div className="admin-person-id">
                          {selectBox(u)}
                          <PersonAvatar user={u} />
                          <div className="min-w-0">
                            <strong>{u.name}</strong>
                            {u.email ? (
                              <LinkActions locale={locale} value={u.email} kind="email" />
                            ) : (
                              <span>{missing}</span>
                            )}
                            {requestNote(u)}
                          </div>
                        </div>
                      </td>
                      <td>
                        {u.phone ? (
                          <LinkActions locale={locale} value={u.phone} kind="phone" />
                        ) : (
                          missing
                        )}
                      </td>
                      <td>{placeOf(u) || missing}</td>
                      <td>
                        <PersonBadges user={u} locale={locale} />
                      </td>
                      <td>{filledNote(u)}</td>
                      <td>{formatDay(u.createdAt, locale)}</td>
                      <td>
                        <div className="admin-person-foot-actions">
                          {canDelete(u) ? (
                            <Button
                              size="sm"
                              variant="danger"
                              disabled={roleBusyId === u.id || bulkBusy}
                              onClick={() => onDeleteAccount(u)}
                              aria-label={`${t(locale, "deleteAccount")}: ${u.name}`}
                            >
                              {t(locale, "deleteAccount")}
                            </Button>
                          ) : null}
                          {profileButton(u)}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="admin-people-grid">
              {users.map((u) => (
                <article
                  key={u.id}
                  className={`admin-person-card${selectedSet.has(u.id) ? " is-selected" : ""}`}
                >
                  <div className="admin-person-id">
                    <PersonAvatar user={u} />
                    <div className="min-w-0">
                      <strong>{u.name}</strong>
                      <span>{placeOf(u) || missing}</span>
                    </div>
                    {selectBox(u)}
                  </div>
                  <PersonBadges user={u} locale={locale} />
                  {requestNote(u)}
                  <ul className="admin-person-contact">
                    {contactLine("phone", u.phone)}
                    {contactLine("email", u.email)}
                  </ul>
                  {cardFooter(u)}
                </article>
              ))}
            </div>
          )}
        </>
      )}

      {openUser ? (
        <AdminUserProfile
          key={openUser.id}
          locale={locale}
          user={openUser}
          currentUser={currentUser}
          busy={roleBusyId === openUser.id || bulkBusy}
          error={error}
          onClose={() => setOpenId(null)}
          onReviewRoleRequest={onReviewRoleRequest}
          onReviewAccountApproval={onReviewAccountApproval}
          onRecomputeTrust={onRecomputeTrust}
          onToggleVerified={onToggleVerified}
          onToggleBan={onToggleBan}
          onDeleteAccount={onConfirmDeleteAccount}
          onChangeRole={onChangeRole}
        />
      ) : null}
    </Panel>
  );
}
