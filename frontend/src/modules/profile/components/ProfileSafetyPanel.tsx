"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { api } from "@/shared/services/api-client";
import { useAuth } from "@/shared/providers/AuthProvider";
import { t } from "@/shared/i18n/translations";
import { Button, Panel, TextArea } from "@/shared/components/ui";

type Props = { token: string | null };

export function ProfileSafetyPanel({ token }: Props) {
  const { locale } = useAuth();
  const [blocked, setBlocked] = useState<Array<{ id: string; name: string }>>([]);
  const [hidden, setHidden] = useState<Array<{ id: string; title: string }>>([]);
  const [appeals, setAppeals] = useState<Array<{ postId: string; status: string }>>([]);
  const [appealPostId, setAppealPostId] = useState<string | null>(null);
  const [appealBody, setAppealBody] = useState("");
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");

  async function load() {
    if (!token) return;
    try {
      const [blocks, hiddenPosts, mine] = await Promise.all([
        api.blockedUsers(token),
        api.hiddenPosts(token),
        api.myAppeals(token),
      ]);
      setBlocked(blocks.users);
      setHidden(hiddenPosts.posts);
      setAppeals(mine.appeals);
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotLoadSafety"));
    }
  }

  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token]);

  async function unblock(id: string) {
    if (!token) return;
    await api.unblockUser(token, id);
    setBlocked((prev) => prev.filter((u) => u.id !== id));
    setStatus(t(locale, "unblocked"));
  }

  async function sendAppeal() {
    if (!token || !appealPostId || appealBody.trim().length < 8) return;
    setError("");
    try {
      await api.appealPost(token, appealPostId, appealBody.trim());
      setAppealPostId(null);
      setAppealBody("");
      setStatus(t(locale, "appealSent"));
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : t(locale, "couldNotSendAppeal"));
    }
  }

  const appealed = new Set(appeals.map((a) => a.postId));

  return (
    <Panel>
      <div className="panel-head">
        <h2 className="section-label">{t(locale, "safety")}</h2>
      </div>
      <p className="meta !mt-0">
        {t(locale, "safetyHint")}
      </p>
      {error && <p className="meta">{error}</p>}
      {status && <p className="meta">{status}</p>}

      <h3 className="section-label mt-4">{t(locale, "blockedPeople")}</h3>
      {blocked.length === 0 ? (
        <p className="meta">{t(locale, "noBlocked")}</p>
      ) : (
        <ul className="grid gap-2 mt-2">
          {blocked.map((person) => (
            <li key={person.id} className="flex items-center justify-between gap-2">
              <span>{person.name}</span>
              <Button type="button" size="sm" variant="ghost" onClick={() => void unblock(person.id)}>
                {t(locale, "unblock")}
              </Button>
            </li>
          ))}
        </ul>
      )}

      <h3 className="section-label mt-4">{t(locale, "hiddenPosts")}</h3>
      {hidden.length === 0 ? (
        <p className="meta">{t(locale, "noHiddenPosts")}</p>
      ) : (
        <ul className="grid gap-2 mt-2">
          {hidden.map((post) => (
            <li key={post.id}>
              <p className="body-text !mt-0">{post.title}</p>
              {appealed.has(post.id) ? (
                <p className="meta">{t(locale, "appealSubmitted")}</p>
              ) : (
                <Button
                  type="button"
                  size="sm"
                  variant="ghost"
                  onClick={() => {
                    setAppealPostId(post.id);
                    setAppealBody("");
                  }}
                >
                  {t(locale, "appeal")}
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {appealPostId && (
        <div className="mt-3 grid gap-2">
          <TextArea
            size="sm"
            label={t(locale, "appealReason")}
            value={appealBody}
            onChange={(e) => setAppealBody(e.target.value)}
            rows={3}
          />
          <div className="flex gap-2">
            <Button type="button" size="sm" disabled={appealBody.trim().length < 8} onClick={() => void sendAppeal()}>
              {t(locale, "sendAppeal")}
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setAppealPostId(null)}>
              {t(locale, "cancel")}
            </Button>
          </div>
        </div>
      )}

      <p className="meta mt-4">
        <Link href="/privacy">{t(locale, "privacy")}</Link>
        {" · "}
        <Link href="/community-guidelines">{t(locale, "communityGuidelines")}</Link>
      </p>
    </Panel>
  );
}
