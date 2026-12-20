/**
 * TextSpur – Chat List Component (Phase 3)
 *
 * Renders the authenticated user's conversations sorted by latest activity,
 * plus loading, error, and empty states. Pure UI rendering; Firebase listeners
 * live in `js/services/chat-service.js`.
 */

import { escapeHtml } from "./ui.js";
import { getInitials, formatChatTimestamp } from "../utils/formatters.js";

const VERIFIED_BADGE_SVG = `
<svg class="verified-icon" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
    <path d="M12 2a2.5 2.5 0 0 1 2.02 1.04l.66.91 1.11.12a2.5 2.5 0 0 1 2.2 2.2l.12 1.11.91.66a2.5 2.5 0 0 1 0 4.04l-.91.66-.12 1.11a2.5 2.5 0 0 1-2.2 2.2l-1.11.12-.66.91a2.5 2.5 0 0 1-4.04 0l-.66-.91-1.11-.12a2.5 2.5 0 0 1-2.2-2.2l-.12-1.11-.91-.66a2.5 2.5 0 0 1 0-4.04l.91-.66.12-1.11a2.5 2.5 0 0 1 2.2-2.2l1.11-.12.66-.91A2.5 2.5 0 0 1 12 2Zm-1.15 12.65 5.2-5.2-1.4-1.4-3.8 3.79-1.7-1.7-1.4 1.41 3.1 3.1Z"/>
</svg>`;

const AVATAR_VARIANTS = ["", "avatar--secondary", "avatar--solid"];

function getAvatarVariant(seed = "") {
    let hash = 0;
    for (let i = 0; i < seed.length; i += 1) {
        hash = (hash + seed.charCodeAt(i)) % AVATAR_VARIANTS.length;
    }
    return AVATAR_VARIANTS[hash];
}

/**
 * Renders the loading indicator inside the conversation list container.
 */
export function renderChatListLoading(container) {
    if (!container) return;
    container.innerHTML = `
        <div class="loading-state" role="status" aria-live="polite">
            <span class="spinner" aria-hidden="true"></span>
            <span>Loading conversations...</span>
        </div>
    `;
}

/**
 * Renders an error state inside the conversation list container with retry support.
 */
export function renderChatListError(container, message, onRetry = null) {
    if (!container) return;
    container.innerHTML = `
        <div class="sidebar-state" role="alert">
            <div class="alert alert--error">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"></circle>
                    <path d="M12 8v4"></path>
                    <path d="M12 16h.01"></path>
                </svg>
                <span>${escapeHtml(message)}</span>
            </div>
            ${typeof onRetry === "function" ? '<button class="btn btn--secondary btn--sm" type="button" data-chat-list-retry>Retry</button>' : ""}
        </div>
    `;

    if (typeof onRetry === "function") {
        const retryBtn = container.querySelector("[data-chat-list-retry]");
        if (retryBtn) {
            retryBtn.addEventListener("click", onRetry);
        }
    }
}

/**
 * Renders the conversation list according to current chats, selection, filter,
 * and local search text.
 */
export function renderChatList(
    container,
    {
        chats = [],
        activeChatId = null,
        filter = "all",
        searchQuery = "",
        onSelectChat = null,
        onStartNewChat = null
    } = {}
) {
    if (!container) return;

    if (chats.length === 0) {
        container.innerHTML = `
            <div class="sidebar-state sidebar-state--empty">
                <div class="sidebar-state__icon" aria-hidden="true">
                    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">
                        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"></path>
                    </svg>
                </div>
                <p class="sidebar-state__title">No conversations yet.</p>
                <p class="sidebar-state__desc">Start a new chat by searching for a friend's username.</p>
                <button class="btn btn--primary btn--sm" type="button" data-empty-new-chat>Start a new chat</button>
            </div>
        `;

        const newChatBtn = container.querySelector("[data-empty-new-chat]");
        if (newChatBtn && typeof onStartNewChat === "function") {
            newChatBtn.addEventListener("click", () => onStartNewChat(""));
        }
        return;
    }

    const normalizedQuery = String(searchQuery || "").trim().replace(/^@+/, "").toLowerCase();

    const filtered = chats.filter((chat) => {
        const participant = chat.participant;
        const name = (participant?.name || "").toLowerCase();
        const username = (participant?.username || "").toLowerCase();
        const preview = (chat.lastMessage || "").toLowerCase();
        const isOnline = Boolean(participant?.isOnline);
        const hasUnread = chat.unreadCount > 0;

        const matchesFilter =
            filter === "all" ||
            (filter === "unread" && hasUnread) ||
            (filter === "online" && isOnline);

        const matchesQuery =
            !normalizedQuery ||
            name.includes(normalizedQuery) ||
            username.includes(normalizedQuery) ||
            preview.includes(normalizedQuery);

        return matchesFilter && matchesQuery;
    });

    if (filtered.length === 0) {
        container.innerHTML = `
            <div class="loading-state">
                <span>No conversations match your current filter.</span>
                <button class="btn btn--secondary btn--sm" type="button" data-empty-new-chat>Search users by @username</button>
            </div>
        `;
        const searchUsersBtn = container.querySelector("[data-empty-new-chat]");
        if (searchUsersBtn && typeof onStartNewChat === "function") {
            searchUsersBtn.addEventListener("click", () => onStartNewChat(normalizedQuery));
        }
        return;
    }

    container.innerHTML = filtered.map((chat) => {
        const participant = chat.participant;
        const displayName = participant?.name || "TextSpur User";
        const username = participant?.username ? `@${participant.username}` : "";
        const initials = getInitials(displayName);
        const avatarClass = getAvatarVariant(chat.otherUid || chat.chatId);
        const isOnline = Boolean(participant?.isOnline);
        const isVerified = Boolean(participant?.verified);
        const isActive = chat.chatId === activeChatId;
        const hasUnread = chat.unreadCount > 0;
        const timeText = formatChatTimestamp(chat.lastMessageTime);
        const previewText = chat.lastMessage ? chat.lastMessage : (username ? `${username} · No messages yet` : "No messages yet");
        const unreadBadge = hasUnread
            ? `<span class="unread-badge" aria-label="${chat.unreadCount} unread messages">${chat.unreadCount > 99 ? "99+" : chat.unreadCount}</span>`
            : "";

        return `
            <button
                class="conversation-item${isActive ? " is-active" : ""}${hasUnread ? " has-unread" : ""}"
                type="button"
                data-chat-item="${escapeHtml(chat.chatId)}"
                aria-current="${isActive ? "true" : "false"}"
            >
                <div class="avatar ${avatarClass}">
                    ${escapeHtml(initials)}
                    ${isOnline ? '<span class="avatar__status" aria-hidden="true" title="Online"></span>' : ""}
                </div>
                <div class="conversation-item__body">
                    <div class="conversation-item__top">
                        <span class="conversation-item__name-wrap">
                            <span class="conversation-item__name">${escapeHtml(displayName)}</span>
                            ${isVerified ? VERIFIED_BADGE_SVG : ""}
                        </span>
                        <span class="conversation-item__time">${escapeHtml(timeText)}</span>
                    </div>
                    <div class="conversation-item__bottom">
                        <span class="conversation-item__preview">${escapeHtml(previewText)}</span>
                        ${unreadBadge}
                    </div>
                </div>
            </button>
        `;
    }).join("");

    if (typeof onSelectChat === "function") {
        container.querySelectorAll("[data-chat-item]").forEach((button) => {
            button.addEventListener("click", () => {
                const selectedId = button.getAttribute("data-chat-item");
                const match = chats.find((c) => c.chatId === selectedId);
                if (match) {
                    onSelectChat(match);
                }
            });
        });
    }
}
