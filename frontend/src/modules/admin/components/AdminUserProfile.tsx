import { useEffect, useRef, useState, type ReactNode } from "react";
import { Banner, Button, Select } from "@/shared/components/ui";
import { t, tf, type DictKey } from "@/shared/i18n/translations";
import { localeLabel } from "@/shared/i18n/locales";
import { useAuth } from "@/shared/providers/AuthProvider";
import { api } from "@/shared/services/api-client";
import type { Locale } from "@/shared/types/models";
import { resolveMediaUrl } from "@/shared/utils/mediaUrl";
import { roleLabel } from "@/shared/utils/roles";
import { LinkActions } from "@/shared/components/LinkActions";
import type { User } from "../types";


/** The role to check someone against: the one they asked for, or the one they have. */
function reviewRole(user: User) {
  return (user.roleStatus === "pending" && user.requestedRole) || user.role;
}

/**
 * Details an admin should have on file before trusting someone to publish news.
 * Reporters also need their press details.
 */
export function detailsFilled(user: User, role: string = reviewRole(user)) {
  const press = user.press;
  const required: [DictKey, unknown][] = [
    ["photo", user.avatar],
    ["phone", user.phone],
    ["email", user.email],
    ["about", user.bio],
    ["village", user.location.village],
    ["mandal", user.location.mandal],
    ["district", user.location.district],
  ];
  if (role === "reporter") {
    required.push(
      ["pressOrganisation", press?.organisation],
      ["pressDesignation", press?.designation],
      ["pressIdNumber", press?.pressId],
      ["pressCoverage", press?.coverageArea],
      ["pressExperience", press?.experienceYears != null],
      ["pressIdPhoto", press?.hasIdPhoto],
    );
  }
  const missing = required.filter(([, value]) => !value).map(([key]) => key);
  return { n: required.length - missing.length, total: required.length, missing };
}

export function formatDay(value: string | null | undefined, locale: Locale) {
  if (!value) return "";
  return new Date(value).toLocaleDateString(`${locale}-IN`, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export function PersonAvatar({ user, large = false }: { user: User; large?: boolean }) {
  const src = resolveMediaUrl(user.avatar);
  return (
    <span className={`admin-person-avatar${large ? " is-large" : ""}`} aria-hidden>
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" />
      ) : (
        user.name.trim().charAt(0).toUpperCase()
      )}
    </span>
  );
}

export function PersonBadges({ user, locale }: { user: User; locale: Locale }) {
  return (
    <span className="admin-person-badges">
      <span className={`role-pill role-${user.role}`}>{roleLabel(user.role, locale)}</span>
      <span
        className={`admin-trust-pill${user.verified ? " is-verified" : ""}`}
        title={t(locale, user.verifiedLocked ? "verifiedLocked" : "trustScoreAt")}
      >
        {user.verified ? "✓ " : ""}
        {tf(locale, "trustN", { n: user.trustScore ?? 0 })}
      </span>
      {user.banned ? (
        <span className="role-pill role-super_admin">{t(locale, "banned")}</span>
      ) : null}
      {user.accountStatus === "pending" ? (
        <span className="role-pill">{t(locale, "pendingAccounts")}</span>
      ) : null}
    </span>
  );
}

type Props = {
  locale: Locale;
  user: User;
  currentUser: User | null;
  busy: boolean;
  error: string;
  onClose: () => void;
  onReviewRoleRequest: (id: string, action: "approve" | "reject") => void;
  onReviewAccountApproval: (id: string, action: "approve" | "reject") => void;
  onRecomputeTrust: (id: string) => void;
  onToggleVerified: (target: User) => void;
  onToggleBan: (target: User) => void;
  onDeleteAccount: (target: User) => void;
  onChangeRole: (id: string, role: string) => void;
};

export function AdminUserProfile({
  locale,
  user,
  currentUser,
  busy,
  error,
  onClose,
  onReviewRoleRequest,
  onReviewAccountApproval,
  onRecomputeTrust,
  onToggleVerified,
  onToggleBan,
  onDeleteAccount,
  onChangeRole,
}: Props) {
  const { token } = useAuth();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [photoUrl, setPhotoUrl] = useState("");
  const [photoError, setPhotoError] = useState("");
  const [photoBusy, setPhotoBusy] = useState(false);
  // Set while the admin is being warned about missing details
  const [warning, setWarning] = useState<{ role: string; approve: boolean } | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const deleteConfirmRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (confirmDelete) deleteConfirmRef.current?.scrollIntoView({ block: "nearest" });
  }, [confirmDelete]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
  }, []);

  useEffect(() => () => URL.revokeObjectURL(photoUrl), [photoUrl]);

  async function viewIdPhoto() {
    if (!token) return;
    setPhotoBusy(true);
    setPhotoError("");
    try {
      setPhotoUrl(URL.createObjectURL(await api.adminPressIdPhoto(token, user.id)));
    } catch (err) {
      setPhotoError(err instanceof Error ? err.message : t(locale, "couldNotLoadAdmin"));
    } finally {
      setPhotoBusy(false);
    }
  }

  const requestedRole = user.roleStatus === "pending" ? user.requestedRole : null;
  const accountPending = user.accountStatus === "pending";
  const canApproveAccounts = currentUser?.role === "super_admin";
  const canManage =
    user.role !== "super_admin" &&
    user.id !== currentUser?.id &&
    (user.role !== "admin" || currentUser?.role === "super_admin");
  const canEditBadge =
    user.role !== "super_admin" && (user.role !== "admin" || currentUser?.role === "super_admin");
  const filled = detailsFilled(user);
  const showPress = reviewRole(user) === "reporter" || Boolean(user.press);

  function approve() {
    if (requestedRole && filled.missing.length) {
      setWarning({ role: requestedRole, approve: true });
    } else {
      onReviewRoleRequest(user.id, "approve");
    }
  }

  function changeRole(role: string) {
    if (role === "reporter" && detailsFilled(user, role).missing.length) {
      setWarning({ role, approve: false });
    } else {
      onChangeRole(user.id, role);
    }
  }

  function warningBox(approving: boolean) {
    if (!warning || warning.approve !== approving) return null;
    const list = detailsFilled(user, warning.role)
      .missing.map((key) => t(locale, key))
      .join(", ");
    return (
      <div className="admin-profile-warning" role="alert">
        <p>{tf(locale, "teamApproveMissing", { list })}</p>
        <div className="admin-role-actions">
          <Button
            size="sm"
            disabled={busy}
            onClick={() => {
              setWarning(null);
              if (approving) onReviewRoleRequest(user.id, "approve");
              else onChangeRole(user.id, warning.role);
            }}
          >
            {t(locale, approving ? "teamApproveAnyway" : "teamChangeAnyway")}
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setWarning(null)}>
            {t(locale, "cancel")}
          </Button>
        </div>
      </div>
    );
  }
  const missing = <em className="admin-detail-missing">{t(locale, "teamMissing")}</em>;

  const rows: [string, ReactNode][] = [
    ...(user.avatar ? [] : [[t(locale, "photo"), missing] as [string, ReactNode]]),
    [t(locale, "phone"), user.phone ? <LinkActions locale={locale} value={user.phone} kind="phone" /> : missing],
    [t(locale, "email"), user.email ? <LinkActions locale={locale} value={user.email} kind="email" /> : missing],
    [t(locale, "about"), user.bio || missing],
    [t(locale, "village"), user.location.village || missing],
    [t(locale, "mandal"), user.location.mandal || missing],
    [t(locale, "district"), user.location.district || missing],
    [t(locale, "state"), user.location.state || missing],
    [t(locale, "language"), localeLabel(user.language)],
    [t(locale, "teamMemberSince"), formatDay(user.createdAt, locale)],
    [t(locale, "teamLastLogin"), formatDay(user.lastLoginAt, locale) || t(locale, "teamNever")],
  ];

  const press = user.press;
  const pressRows: [string, ReactNode][] = [
    [t(locale, "pressOrganisation"), press?.organisation || missing],
    [t(locale, "pressDesignation"), press?.designation || missing],
    [t(locale, "pressIdNumber"), press?.pressId || missing],
    [t(locale, "pressCoverage"), press?.coverageArea || missing],
    [t(locale, "pressExperience"), press?.experienceYears ?? missing],
    [
      t(locale, "pressIdPhoto"),
      press?.hasIdPhoto ? (
        <>
          <Button size="sm" variant="ghost" disabled={photoBusy} onClick={() => void viewIdPhoto()}>
            {t(locale, photoBusy ? "loading" : "pressViewPhoto")}
          </Button>
          <span className="admin-profile-note">{photoError || t(locale, "pressViewLogged")}</span>
        </>
      ) : (
        missing
      ),
    ],
  ];

  return (
    <dialog
      ref={dialogRef}
      className="admin-profile"
      aria-labelledby="admin-profile-name"
      onClose={onClose}
      onClick={(e) => {
        // The dialog itself is only hit when the backdrop is clicked
        if (e.target === dialogRef.current) dialogRef.current?.close();
      }}
    >
      <div className="admin-profile-body">
        <header className="admin-profile-head">
          <PersonAvatar user={user} large />
          <div className="min-w-0">
            <h2 id="admin-profile-name">{user.name}</h2>
            <PersonBadges user={user} locale={locale} />
          </div>
          <Button size="sm" variant="ghost" onClick={() => dialogRef.current?.close()}>
            {t(locale, "close")}
          </Button>
        </header>

        {error ? (
          <Banner tone="danger" size="sm">
            {error}
          </Banner>
        ) : null}

        {accountPending ? (
          <section className="admin-profile-request">
            <p>{t(locale, "accountAwaitingApproval")}</p>
            {canApproveAccounts ? (
              <div className="admin-role-actions">
                <Button size="sm" disabled={busy} onClick={() => onReviewAccountApproval(user.id, "approve")}>
                  {t(locale, "approve")}
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={busy}
                  onClick={() => onReviewAccountApproval(user.id, "reject")}
                >
                  {t(locale, "reject")}
                </Button>
              </div>
            ) : null}
          </section>
        ) : null}

        {requestedRole && !accountPending ? (
          <section className="admin-profile-request">
            <p>
              {tf(locale, "requestedAwaiting", { role: roleLabel(requestedRole, locale) })}
            </p>
            {warningBox(true) ?? (
            <div className="admin-role-actions">
              <Button size="sm" disabled={busy} onClick={approve}>
                {t(locale, "approve")}
              </Button>
              <Button
                size="sm"
                variant="ghost"
                disabled={busy}
                onClick={() => onReviewRoleRequest(user.id, "reject")}
              >
                {t(locale, "reject")}
              </Button>
            </div>
            )}
          </section>
        ) : null}

        <section>
          <h3>
            {t(locale, "details")}
            <span className={filled.n < filled.total ? "is-incomplete" : ""}>
              {tf(locale, "teamDetailsFilled", { n: filled.n, total: filled.total })}
            </span>
          </h3>
          <dl className="admin-profile-details">
            {rows.map(([label, value]) => (
              <div key={label}>
                <dt>{label}</dt>
                <dd>{value}</dd>
              </div>
            ))}
          </dl>
        </section>

        {showPress ? (
          <section>
            <h3>{t(locale, "pressDetails")}</h3>
            <dl className="admin-profile-details">
              {pressRows.map(([label, value]) => (
                <div key={label}>
                  <dt>{label}</dt>
                  <dd>{value}</dd>
                </div>
              ))}
            </dl>
            {photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                className="admin-profile-id"
                src={photoUrl}
                alt={`${t(locale, "pressIdPhoto")}: ${user.name}`}
              />
            ) : null}
          </section>
        ) : null}

        <section>
          <h3>{t(locale, "teamAccountActions")}</h3>
          {canManage ? (
            <Select
              size="sm"
              label={t(locale, "role")}
              disabled={busy}
              value={user.role}
              onChange={(e) => changeRole(e.target.value)}
              options={[
                { value: "citizen", label: t(locale, "roleCitizen") },
                { value: "reporter", label: t(locale, "roleReporter") },
                { value: "politician", label: t(locale, "rolePolitician") },
                ...(currentUser?.role === "super_admin" || user.role === "admin"
                  ? [{ value: "admin", label: t(locale, "roleAdmin") }]
                  : []),
              ]}
            />
          ) : null}
          {warningBox(false)}
          <div className="admin-role-actions">
            {canEditBadge ? (
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => onToggleVerified(user)}>
                {t(locale, user.verified ? "unverify" : "verify")}
              </Button>
            ) : null}
            <Button
              size="sm"
              variant="ghost"
              disabled={busy}
              onClick={() => onRecomputeTrust(user.id)}
            >
              {t(locale, "recalc")}
            </Button>
            {canManage ? (
              <Button
                size="sm"
                variant={user.banned ? "ghost" : "danger"}
                disabled={busy}
                onClick={() => onToggleBan(user)}
              >
                {t(locale, user.banned ? "unban" : "ban")}
              </Button>
            ) : null}
            {currentUser?.role === "super_admin" && user.id !== currentUser.id ? (
              <Button
                size="sm"
                variant="danger"
                disabled={busy}
                onClick={() => setConfirmDelete(true)}
              >
                {t(locale, "deleteAccount")}
              </Button>
            ) : null}
          </div>
          {confirmDelete ? (
            <div
              ref={deleteConfirmRef}
              className="admin-profile-warning admin-profile-delete"
              role="alertdialog"
              aria-labelledby="admin-profile-delete-title"
            >
              <p id="admin-profile-delete-title">
                <strong>{t(locale, "deleteAccount")}</strong>
              </p>
              <p>{tf(locale, "adminDeleteAccountBody", { name: user.name })}</p>
              <div className="admin-role-actions">
                <Button size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmDelete(false)}>
                  {t(locale, "cancel")}
                </Button>
                <Button size="sm" variant="danger" disabled={busy} onClick={() => onDeleteAccount(user)}>
                  {busy ? t(locale, "working") : t(locale, "deleteAccount")}
                </Button>
              </div>
            </div>
          ) : null}
        </section>
      </div>
    </dialog>
  );
}
