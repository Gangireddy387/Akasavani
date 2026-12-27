import { FormEvent, TouchEvent, type Dispatch, type SetStateAction } from "react";
import type {
  ChatConversation,
  ChatPerson,
  ChatRequest,
} from "@/shared/services/api-client";
import { Button, LoadMoreBar, Spinner, TextField } from "@/shared/components/ui";
import { t } from "@/shared/i18n/translations";
import { useChatUnreadCount } from "@/shared/chat/chatUnread";
import type { Locale } from "@/shared/types/models";
import type { SideTab } from "../constants";
import { chatPeer, chatTitle, peerRole, placeLine } from "../utils/chatDisplay";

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
  outgoingRequests: ChatRequest[];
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

function requestPeerId(req: ChatRequest, outgoing: boolean) {
  return outgoing ? req.toUserId || req.toUser?.id || "" : req.fromUserId || req.fromUser?.id || "";
}

function ChatHow({ locale }: { locale: Locale }) {
  return (
    <div className="chat-how">
      <strong>{t(locale, "chatHowTitle")}</strong>
      <ol>
        <li>{t(locale, "chatHowStep1")}</li>
        <li>{t(locale, "chatHowStep2")}</li>
        <li>{t(locale, "chatHowStep3")}</li>
      </ol>
    </div>
  );
}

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
  outgoingRequests,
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
  const chatUnread = useChatUnreadCount();
  const incomingByPeer = new Map(
    incomingRequests.map((req) => [requestPeerId(req, false), req]),
  );
  const outgoingByPeer = new Map(
    outgoingRequests.map((req) => [requestPeerId(req, true), req]),
  );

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
              {chatUnread > 0 ? (
                <span className="chat-unread chat-tab-count">{chatUnread > 99 ? "99+" : chatUnread}</span>
              ) : conversations.some((c) => c.unreadCount > 0) ? (
                <span className="chat-tab-dot" aria-hidden />
              ) : null}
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
            <>
              <ChatHow locale={locale} />
              <p className="chat-side-hint chat-request-lead">{t(locale, "requestsLead")}</p>
              <h2 className="chat-request-section-title">
                {t(locale, "requestsIncomingTitle")}
              </h2>
              <p className="chat-request-section-hint">{t(locale, "requestsIncomingHint")}</p>
              {incomingRequests.length === 0 ? (
                <p className="chat-side-empty">{t(locale, "noIncomingRequests")}</p>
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
                        <em>{t(locale, "theyWantToMessage")}</em>
                        {(req.note?.trim() || (from ? placeLine(from) : "")) && (
                          <em>{req.note?.trim() || (from ? placeLine(from) : "")}</em>
                        )}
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
              )}
              <h2 className="chat-request-section-title">
                {t(locale, "requestsOutgoingTitle")}
              </h2>
              <p className="chat-request-section-hint">{t(locale, "requestsOutgoingHint")}</p>
              {outgoingRequests.length === 0 ? (
                <p className="chat-side-empty">{t(locale, "noOutgoingRequests")}</p>
              ) : (
                outgoingRequests.map((req) => {
                  const to = req.toUser;
                  const name = to?.name || t(locale, "someone");
                  return (
                    <div key={req.id} className="chat-request-item">
                      <span className="chat-avatar" aria-hidden>
                        {name.charAt(0).toUpperCase()}
                      </span>
                      <span className="chat-inbox-text">
                        <strong>
                          <span className="chat-name">{name}</span>
                          {to && (
                            <span className={`chat-role-tag role-${to.role || "citizen"}`}>
                              {peerRole(to, locale)}
                            </span>
                          )}
                        </strong>
                        <em>{t(locale, "waitingForAccept")}</em>
                      </span>
                      <span className="chat-wait-pill">{t(locale, "requestSentStatus")}</span>
                    </div>
                  );
                })
              )}
            </>
          ) : groupOpen || sideTab === "people" ? (
            <>
              {!groupOpen && (
                <>
                  <ChatHow locale={locale} />
                  <p className="chat-side-hint chat-request-lead">
                    {t(locale, "peopleRequestHint")}
                  </p>
                </>
              )}
              {busyPeople && !people.length ? (
                <div className="chat-loading">
                  <Spinner label={t(locale, "loadingPeople")} />
                </div>
              ) : filteredPeople.length === 0 ? (
                <p className="chat-side-empty">{t(locale, "noPeopleInArea")}</p>
              ) : (
                filteredPeople.map((p) => {
                  const selected = picked.includes(p.id);
                  const hasChat = directPeerIds.has(p.id);
                  const incoming = incomingByPeer.get(p.id);
                  const outgoing = outgoingByPeer.get(p.id);
                  const status = hasChat
                    ? t(locale, "openChat")
                    : incoming
                      ? t(locale, "theyWantToMessage")
                      : outgoing
                        ? t(locale, "waitingForAccept")
                        : t(locale, "sendRequest");
                  return (
                    <div
                      key={p.id}
                      className={`chat-inbox-item chat-person-row ${
                        groupOpen && selected ? "is-active" : ""
                      } ${openingId === p.id ? "is-opening" : ""}`}
                    >
                      <button
                        type="button"
                        className="chat-person-main"
                        disabled={!!openingId}
                        onClick={() => {
                          if (groupOpen) {
                            setPicked((prev) =>
                              selected
                                ? prev.filter((id) => id !== p.id)
                                : [...prev, p.id],
                            );
                            return;
                          }
                          if (incoming) {
                            onSwitchSideTab("requests");
                            return;
                          }
                          if (outgoing) {
                            onSwitchSideTab("requests");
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
                              : placeLine(p) || status}
                          </em>
                        </span>
                      </button>
                      {groupOpen ? (
                        <span className="chat-pick">{selected ? "✓" : "+"}</span>
                      ) : hasChat ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="tonal"
                          className="chat-person-action"
                          disabled={!!openingId}
                          onClick={() => void onOpenDirect(p.id)}
                        >
                          {t(locale, "openChat")}
                        </Button>
                      ) : incoming ? (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          className="chat-person-action"
                          disabled={requestBusyId === incoming.id}
                          onClick={() => void onAcceptRequest(incoming.id)}
                        >
                          {t(locale, "accept")}
                        </Button>
                      ) : outgoing ? (
                        <button
                          type="button"
                          className="chat-wait-pill"
                          onClick={() => onSwitchSideTab("requests")}
                        >
                          {t(locale, "waitingForAccept")}
                        </button>
                      ) : (
                        <Button
                          type="button"
                          size="sm"
                          variant="primary"
                          className="chat-person-action"
                          disabled={!!openingId}
                          onClick={() => void onOpenDirect(p.id)}
                        >
                          {openingId === p.id
                            ? t(locale, "sendingRequest")
                            : t(locale, "sendRequest")}
                        </Button>
                      )}
                    </div>
                  );
                })
              )}
            </>
          ) : filteredChats.length === 0 ? (
            <div className="chat-side-empty">
              <ChatHow locale={locale} />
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
              const title = chatTitle(c, user?.id);
              const roleText = c.type === "group" ? t(locale, "group") : peerRole(peer, locale);
              return (
                <button
                  key={c.id}
                  type="button"
                  className={`chat-inbox-item ${c.id === activeId ? "is-active" : ""}`}
                  onClick={() => onSelectConversation(c.id)}
                >
                  <span className="chat-avatar" aria-hidden>
                    {title.charAt(0).toUpperCase()}
                  </span>
                  <span className="chat-inbox-text">
                    <strong>
                      <span className="chat-name">{title}</span>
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
