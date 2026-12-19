"use client";

import { FormEvent, useMemo, useState } from "react";
import type { ChatConversation, ChatPerson } from "@/shared/services/api-client";
import { Button, SearchField, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import { placeLine } from "../utils/chatDisplay";

type Props = {
  locale: Locale;
  userId: string;
  conversation: ChatConversation;
  people: ChatPerson[];
  busy: boolean;
  onClose: () => void;
  onRename: (title: string) => void;
  onAddMembers: (memberIds: string[]) => void;
  onRemoveMember: (userId: string) => void;
  onLeave: () => void;
};

export function ChatGroupPanel({
  locale,
  userId,
  conversation,
  people,
  busy,
  onClose,
  onRename,
  onAddMembers,
  onRemoveMember,
  onLeave,
}: Props) {
  const isAdmin = conversation.createdBy === userId;
  const [title, setTitle] = useState(conversation.title);
  const [picked, setPicked] = useState<string[]>([]);
  const [confirmLeave, setConfirmLeave] = useState(false);
  const [confirmRemoveId, setConfirmRemoveId] = useState<string | null>(null);
  const [addQuery, setAddQuery] = useState("");
  const memberIds = useMemo(
    () => new Set(conversation.members.map((m) => m.id)),
    [conversation.members],
  );
  const addable = people.filter((p) => {
    if (memberIds.has(p.id)) return false;
    const q = addQuery.trim().toLowerCase();
    if (!q) return true;
    return p.name.toLowerCase().includes(q);
  });

  function submitRename(e: FormEvent) {
    e.preventDefault();
    const next = title.trim();
    if (next.length < 2 || next === conversation.title) return;
    onRename(next);
  }

  return (
    <div
      className="chat-preview-overlay"
      role="dialog"
      aria-modal="true"
      aria-label={t(locale, "groupInfo")}
      onClick={() => !busy && onClose()}
    >
      <div className="chat-group-panel" onClick={(e) => e.stopPropagation()}>
        <header className="chat-group-panel-head">
          <h3>{t(locale, "groupInfo")}</h3>
          <button type="button" className="chat-preview-close" onClick={onClose} aria-label={t(locale, "close")}>
            ×
          </button>
        </header>

        {isAdmin ? (
          <form className="chat-group-rename" onSubmit={submitRename}>
            <TextField
              label={t(locale, "groupName")}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={busy}
            />
            <Button type="submit" size="sm" variant="primary" disabled={busy || title.trim().length < 2}>
              {t(locale, "saveGroupName")}
            </Button>
          </form>
        ) : (
          <p className="chat-group-title">{conversation.title}</p>
        )}

        <ul className="chat-group-members">
          {conversation.members.map((member) => {
            const admin = member.id === conversation.createdBy;
            return (
              <li key={member.id}>
                <span className="chat-avatar" aria-hidden>
                  {member.name.charAt(0).toUpperCase()}
                </span>
                <span className="chat-group-member-text">
                  <strong>{member.name}</strong>
                  <em>{admin ? t(locale, "groupAdmin") : placeLine(member)}</em>
                </span>
                {isAdmin && member.id !== userId && (
                  confirmRemoveId === member.id ? (
                    <span className="chat-group-confirm">
                      <em>{t(locale, "removeMemberConfirm")}</em>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={busy}
                        onClick={() => setConfirmRemoveId(null)}
                      >
                        {t(locale, "cancel")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={busy}
                        onClick={() => {
                          onRemoveMember(member.id);
                          setConfirmRemoveId(null);
                        }}
                      >
                        {t(locale, "removeMember")}
                      </Button>
                    </span>
                  ) : (
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      disabled={busy}
                      onClick={() => setConfirmRemoveId(member.id)}
                    >
                      {t(locale, "removeMember")}
                    </Button>
                  )
                )}
              </li>
            );
          })}
        </ul>

        {isAdmin && (
          <div className="chat-group-add">
            <p className="chat-side-hint">{t(locale, "addMembers")}</p>
            <SearchField
              value={addQuery}
              onChange={setAddQuery}
              onSearch={() => undefined}
              placeholder={t(locale, "searchPeople")}
              aria-label={t(locale, "search")}
            />
            {addable.length === 0 ? (
              <p className="chat-side-empty">{t(locale, "noPeopleToAdd")}</p>
            ) : (
              addable.map((person) => {
                const selected = picked.includes(person.id);
                return (
                  <button
                    key={person.id}
                    type="button"
                    className={`chat-inbox-item ${selected ? "is-active" : ""}`}
                    onClick={() =>
                      setPicked((prev) =>
                        prev.includes(person.id)
                          ? prev.filter((id) => id !== person.id)
                          : [...prev, person.id],
                      )
                    }
                  >
                    <span className="chat-avatar" aria-hidden>
                      {person.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="chat-inbox-text">
                      <strong>{person.name}</strong>
                      <em>{selected ? t(locale, "selectedForGroup") : placeLine(person) || t(locale, "tapToAdd")}</em>
                    </span>
                  </button>
                );
              })
            )}
            <Button
              type="button"
              size="sm"
              variant="primary"
              disabled={busy || picked.length < 1}
              onClick={() => {
                onAddMembers(picked);
                setPicked([]);
              }}
            >
              {t(locale, "addMembers")} ({picked.length})
            </Button>
          </div>
        )}

        {confirmLeave && <p className="chat-group-leave-hint">{t(locale, "leaveGroupConfirm")}</p>}
        <div className="chat-clear-actions">
          <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={onClose}>
            {t(locale, "close")}
          </Button>
          {confirmLeave ? (
            <>
              <Button type="button" size="sm" variant="ghost" disabled={busy} onClick={() => setConfirmLeave(false)}>
                {t(locale, "cancel")}
              </Button>
              <Button type="button" size="sm" variant="primary" disabled={busy} onClick={onLeave}>
                {t(locale, "leaveGroup")}
              </Button>
            </>
          ) : (
            <Button type="button" size="sm" variant="primary" disabled={busy} onClick={() => setConfirmLeave(true)}>
              {t(locale, "leaveGroup")}
            </Button>
          )}
        </div>
      </div>
    </div>
  );
}
