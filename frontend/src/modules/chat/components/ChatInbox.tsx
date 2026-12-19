import { FormEvent, TouchEvent, type Dispatch, type SetStateAction } from "react";
import type {
  ChatConversation,
  ChatPerson,
  ChatRequest,
} from "@/shared/services/api-client";
import { Button, LoadMoreBar, Spinner, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import type { Locale } from "@/shared/types/models";
import type { SideTab } from "../constants";
import { chatPeer, peerRole, placeLine } from "../utils/chatDisplay";

type Props = {
  sideTab: SideTab;
  tabSlide: "next" | "prev";
  peopleQ: string;
  setPeopleQ: (v: string) => void;
  groupOpen: boolean;
  setGroupOpen: Dispatch<SetStateAction<boolean>>;
  groupTitle: string;
  setGroupTitle: (v: string) => void;
  picked: string[];
  setPicked: Dispatch<SetStateAction<string[]>>;
  loading: boolean;
  busyPeople: boolean;
  people: ChatPerson[];
  filteredPeople: ChatPerson[];
  filteredChats: ChatConversation[];
  conversations: ChatConversation[];
  hasMoreInbox: boolean;
  loadingMoreInbox: boolean;
  hasMorePeople: boolean;
  loadingMorePeople: boolean;
  incomingRequests: ChatRequest[];
  activeId: string | null;
  openingId: string | null;
  requestBusyId: string | null;
  directPeerIds: Set<string>;
  user: { id: string; chatPeopleScope?: string } | null | undefined;
  locale: Locale;
  onSwitchSideTab: (next: SideTab) => void;
  onLoadPeople: (q: string) => void;
  onLoadInbox: (q: string) => void;
  onLoadMoreInbox: () => void;
  onLoadMorePeople: () => void;
  onInboxTouchStart: (e: TouchEvent) => void;
  onInboxTouchEnd: (e: TouchEvent) => void;
  onCreateGroup: (e: FormEvent) => void;
  onOpenDirect: (personId: string) => void;
  onAcceptRequest: (id: string) => void;
  onRejectRequest: (id: string) => void;
  onSelectConversation: (id: string) => void;
};

export function ChatInbox({
  sideTab,
  tabSlide,
  peopleQ,
  setPeopleQ,
  groupOpen,
  setGroupOpen,
  groupTitle,
  setGroupTitle,
  picked,
  setPicked,
  loading,
  busyPeople,
  people,
  filteredPeople,
  filteredChats,
  conversations,
  hasMoreInbox,
  loadingMoreInbox,
  hasMorePeople,
  loadingMorePeople,
  incomingRequests,
  activeId,
  openingId,
  requestBusyId,
  directPeerIds,
  user,
  locale,
  onSwitchSideTab,
  onLoadPeople,
  onLoadInbox,
  onLoadMoreInbox,
  onLoadMorePeople,
  onInboxTouchStart,
  onInboxTouchEnd,
  onCreateGroup,
  onOpenDirect,
  onAcceptRequest,
  onRejectRequest,
  onSelectConversation,
}: Props) {
  return (
    <aside className="chat-inbox" aria-label={t(locale, "contactsAndChats")}>
      <div className="chat-inbox-head">
        <div className="chat-inbox-title-row">
          <h1>{t(locale, "messages")}</h1>
          <Button
            type="button"
            size="sm"
            variant="tonal"
            onClick={() => {
              setGroupOpen((v) => !v);
              onSwitchSideTab("people");
              if (!people.length) onLoadPeople("");
            }}
          >
            {groupOpen ? t(locale, "cancel") : t(locale, "newGroup")}
          </Button>
        </div>
        <label className="chat-search">
          <span className="chat-visually-hidden">{t(locale, "search")}</span>
          <input
            value={peopleQ}
            onChange={(e) => {
              const v = e.target.value;
              setPeopleQ(v);
              if (sideTab === "people" || groupOpen) onLoadPeople(v);
              if (sideTab === "chats" && !groupOpen) onLoadInbox(v);
            }}
            placeholder={t(locale, "searchPeople")}
          />
        </label>
        {!groupOpen && (
          <div className="chat-side-tabs chat-side-tabs-3" role="tablist">
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === "people"}
              className={sideTab === "people" ? "is-active" : ""}
              onClick={() => onSwitchSideTab("people")}
            >
              {t(locale, "people")}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === "requests"}
              className={sideTab === "requests" ? "is-active" : ""}
              onClick={() => onSwitchSideTab("requests")}
            >
              {t(locale, "requests")}
              {incomingRequests.length > 0 && (
                <span className="chat-unread chat-tab-count">{incomingRequests.length}</span>
              )}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === "chats"}
              className={sideTab === "chats" ? "is-active" : ""}
              onClick={() => onSwitchSideTab("chats")}
            >
              {t(locale, "chats")}
              {conversations.some((c) => c.unreadCount > 0) && (
                <span className="chat-tab-dot" aria-hidden />
              )}
            </button>
          </div>
        )}
      </div>

      {groupOpen && (
        <form className="chat-group-form" onSubmit={(e) => void onCreateGroup(e)}>
          <TextField
            label={t(locale, "groupName")}
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder={t(locale, "groupNameHint")}
            maxLength={60}
          />
          <p className="chat-side-hint">{t(locale, "groupCreateHint")}</p>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={picked.length < 1 || !groupTitle.trim()}
          >
            {t(locale, "createGroup")} ({picked.length})
          </Button>
        </form>
      )}

      <div
        className="chat-inbox-list"
        onTouchStart={onInboxTouchStart}
        onTouchEnd={onInboxTouchEnd}
      >
        <div
          key={groupOpen ? "group" : sideTab}
          className={`chat-inbox-pane is-slide-${tabSlide}`}
        >
          {loading && sideTab === "chats" ? (
            <div className="chat-loading">
              <Spinner label={t(locale, "loading")} />
            </div>
          ) : sideTab === "requests" && !groupOpen ? (
            incomingRequests.length === 0 ? (
              <p className="chat-side-empty">
                {t(locale, "noChatRequests")}
              </p>
            ) : (
              incomingRequests.map((req) => {
                const from = req.fromUser;
                const name = from?.name || t(locale, "someone");
                return (
                  <div key={req.id} className="chat-request-item">
                    <span className="chat-avatar" aria-hidden>
                      {name.charAt(0).toUpperCase()}
                    </span>
                    <span className="chat-inbox-text">
                      <strong>
                        <span className="chat-name">{name}</span>
                        {from && (
                          <span className={`chat-role-tag role-${from.role || "citizen"}`}>
                            {peerRole(from, locale)}
                          </span>
                        )}
                      </strong>
                      <em>
                        {req.note?.trim() ||
                          (from ? placeLine(from) : null) ||
                          t(locale, "wantsToChat")}
                      </em>
                    </span>
                    <div className="chat-request-actions">
                      <Button
                        type="button"
                        size="sm"
                        variant="primary"
                        disabled={requestBusyId === req.id}
                        onClick={() => void onAcceptRequest(req.id)}
                      >
                        {t(locale, "accept")}
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={requestBusyId === req.id}
                        onClick={() => void onRejectRequest(req.id)}
                      >
                        {t(locale, "reject")}
                      </Button>
                    </div>
                  </div>
                );
              })
            )
          ) : groupOpen || sideTab === "people" ? (
            busyPeople && !people.length ? (
              <div className="chat-loading">
                <Spinner label={t(locale, "loadingPeople")} />
              </div>
            ) : filteredPeople.length === 0 ? (
              <p className="chat-side-empty">{t(locale, "noPeopleInArea")}</p>
            ) : (
              filteredPeople.map((p) => {
                const selected = picked.includes(p.id);
                const hasChat = directPeerIds.has(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    className={`chat-inbox-item ${
                      groupOpen && selected ? "is-active" : ""
                    } ${openingId === p.id ? "is-opening" : ""}`}
                    disabled={!!openingId}
                    onClick={() => {
                      if (groupOpen) {
                        setPicked((prev) =>
                          selected ? prev.filter((id) => id !== p.id) : [...prev, p.id],
                        );
                        return;
                      }
                      void onOpenDirect(p.id);
                    }}
                  >
                    <span className="chat-avatar" aria-hidden>
                      {p.name.charAt(0).toUpperCase()}
                    </span>
                    <span className="chat-inbox-text">
                      <strong>
                        <span className="chat-name">{p.name}</span>
                        <span className={`chat-role-tag role-${p.role || "citizen"}`}>
                          {peerRole(p, locale)}
                        </span>
                      </strong>
                      <em>
                        {groupOpen
                          ? selected
                            ? t(locale, "selectedForGroup")
                            : placeLine(p) || t(locale, "tapToAdd")
                          : [placeLine(p), hasChat ? t(locale, "openChat") : t(locale, "sendRequest")]
                              .filter(Boolean)
                              .join(" · ")}
                      </em>
                    </span>
                    {groupOpen ? (
                      <span className="chat-pick">{selected ? "✓" : "+"}</span>
                    ) : null}
                  </button>
                );
              })
            )
          ) : filteredChats.length === 0 ? (
            <div className="chat-side-empty">
              <p>{t(locale, "noChatsYet")}</p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => onSwitchSideTab("people")}
              >
                {t(locale, "findPeople")}
              </Button>
            </div>
          ) : (
            filteredChats.map((c) => {
              const peer = chatPeer(c, user?.id);
              const roleText = c.type === "group" ? t(locale, "group") : peerRole(peer, locale);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`chat-inbox-item ${c.id === activeId ? "is-active" : ""}`}
                  onClick={() => onSelectConversation(c.id)}
                >
                  <span className="chat-avatar" aria-hidden>
                    {c.title.charAt(0).toUpperCase()}
                  </span>
                  <span className="chat-inbox-text">
                    <strong>
                      <span className="chat-name">{c.title}</span>
                      <span
                        className={`chat-role-tag ${
                          c.type === "group" ? "role-group" : `role-${peer?.role || "citizen"}`
                        }`}
                      >
                        {roleText}
                      </span>
                    </strong>
                    <em>{c.lastMessage?.body || t(locale, "noMessagesYet")}</em>
                  </span>
                  {c.unreadCount > 0 && <span className="chat-unread">{c.unreadCount}</span>}
                </button>
              );
            })
          )}
          {(groupOpen || sideTab === "people") && filteredPeople.length > 0 ? (
            <LoadMoreBar
              hasMore={hasMorePeople}
              loading={loadingMorePeople}
              onLoadMore={onLoadMorePeople}
              locale={locale}
            />
          ) : null}
          {sideTab === "chats" && !groupOpen && filteredChats.length > 0 ? (
            <LoadMoreBar
              hasMore={hasMoreInbox}
              loading={loadingMoreInbox}
              onLoadMore={onLoadMoreInbox}
              locale={locale}
            />
          ) : null}
        </div>
      </div>
    </aside>
  );
}