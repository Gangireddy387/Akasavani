import { FormEvent, TouchEvent, type Dispatch, type SetStateAction } from "react";
import type {
  ChatConversation,
  ChatPerson,
  ChatRequest,
} from "@/shared/services/api-client";
import { Button, Spinner, TextField } from "@/shared/components/ui";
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
  incomingRequests: ChatRequest[];
  activeId: string | null;
  openingId: string | null;
  requestBusyId: string | null;
  directPeerIds: Set<string>;
  user: { id: string; chatPeopleScope?: string } | null | undefined;
  onSwitchSideTab: (next: SideTab) => void;
  onLoadPeople: (q: string) => void;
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
  incomingRequests,
  activeId,
  openingId,
  requestBusyId,
  directPeerIds,
  user,
  onSwitchSideTab,
  onLoadPeople,
  onInboxTouchStart,
  onInboxTouchEnd,
  onCreateGroup,
  onOpenDirect,
  onAcceptRequest,
  onRejectRequest,
  onSelectConversation,
}: Props) {
  return (
    <aside className="chat-inbox" aria-label="Contacts and chats">
      <div className="chat-inbox-head">
        <div className="chat-inbox-title-row">
          <h1>Messages</h1>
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
            {groupOpen ? "Cancel" : "New group"}
          </Button>
        </div>
        <label className="chat-search">
          <span className="chat-visually-hidden">Search</span>
          <input
            value={peopleQ}
            onChange={(e) => {
              const v = e.target.value;
              setPeopleQ(v);
              if (sideTab === "people" || groupOpen) onLoadPeople(v);
            }}
            placeholder="Search name or chat"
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
              People
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={sideTab === "requests"}
              className={sideTab === "requests" ? "is-active" : ""}
              onClick={() => onSwitchSideTab("requests")}
            >
              Requests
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
              Chats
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
            label="Group name"
            value={groupTitle}
            onChange={(e) => setGroupTitle(e.target.value)}
            placeholder="Family, Market friends…"
            maxLength={60}
          />
          <p className="chat-side-hint">Tap people below to add them, then create.</p>
          <Button
            type="submit"
            size="sm"
            variant="primary"
            disabled={picked.length < 1 || !groupTitle.trim()}
          >
            Create group ({picked.length})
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
              <Spinner label="Loading chats" />
            </div>
          ) : sideTab === "requests" && !groupOpen ? (
            incomingRequests.length === 0 ? (
              <p className="chat-side-empty">
                No chat requests. When someone wants to message you, Accept or Reject here.
              </p>
            ) : (
              incomingRequests.map((req) => {
                const from = req.fromUser;
                const name = from?.name || "Someone";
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
                            {peerRole(from)}
                          </span>
                        )}
                      </strong>
                      <em>
                        {req.note?.trim() ||
                          (from ? placeLine(from) : null) ||
                          "Wants to chat with you"}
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
                        Accept
                      </Button>
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={requestBusyId === req.id}
                        onClick={() => void onRejectRequest(req.id)}
                      >
                        Reject
                      </Button>
                    </div>
                  </div>
                );
              })
            )
          ) : groupOpen || sideTab === "people" ? (
            busyPeople && !people.length ? (
              <div className="chat-loading">
                <Spinner label="Loading people" />
              </div>
            ) : filteredPeople.length === 0 ? (
              <p className="chat-side-empty">
                No people in your{" "}
                {user?.chatPeopleScope === "district"
                  ? "district"
                  : user?.chatPeopleScope === "mandal"
                    ? "mandal"
                    : "village"}
                . Change area under My profile → Chat privacy.
              </p>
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
                          {peerRole(p)}
                        </span>
                      </strong>
                      <em>
                        {groupOpen
                          ? selected
                            ? "Selected for group"
                            : placeLine(p) || "Tap to add"
                          : [placeLine(p), hasChat ? "Open chat" : "Send request"]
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
              <p>No chats yet.</p>
              <Button
                type="button"
                size="sm"
                variant="primary"
                onClick={() => onSwitchSideTab("people")}
              >
                Find people
              </Button>
            </div>
          ) : (
            filteredChats.map((c) => {
              const peer = chatPeer(c, user?.id);
              const roleText = c.type === "group" ? "Group" : peerRole(peer);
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
                    <em>{c.lastMessage?.body || "No messages yet"}</em>
                  </span>
                  {c.unreadCount > 0 && <span className="chat-unread">{c.unreadCount}</span>}
                </button>
              );
            })
          )}
        </div>
      </div>
    </aside>
  );
}