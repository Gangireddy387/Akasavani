"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { Banner, Button, TextField } from "@/shared/components/ui";

export function DeleteAccountForm({ onDeleted }: { onDeleted?: () => void }) {
  const { locale, deleteAccount } = useAuth();
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (confirm.trim() !== "DELETE") {
      setError(t(locale, "deleteAccountConfirmHint"));
      return;
    }
    setBusy(true);
    setError("");
    try {
      await deleteAccount(password);
      onDeleted?.();
      router.push("/delete-account?done=1");
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "deleteAccountFailed"));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={(e) => void onSubmit(e)} className="grid gap-2.5">
      <p className="meta !mt-0">{t(locale, "deleteAccountBody")}</p>
      <TextField
        size="sm"
        label={t(locale, "password")}
        type="password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
        required
        autoComplete="current-password"
        revealLabel={t(locale, "showPassword")}
        hideLabel={t(locale, "hidePassword")}
      />
      <TextField
        size="sm"
        label={t(locale, "deleteAccountConfirm")}
        value={confirm}
        onChange={(e) => setConfirm(e.target.value)}
        required
        autoComplete="off"
        placeholder="DELETE"
      />
      {error && (
        <Banner tone="danger" size="sm" title={t(locale, "deleteAccountFailed")}>
          {error}
        </Banner>
      )}
      <Button type="submit" variant="danger" size="sm" disabled={busy || !password || confirm.trim() !== "DELETE"}>
        {busy ? t(locale, "deletingAccount") : t(locale, "deleteAccount")}
      </Button>
    </form>
  );
}
