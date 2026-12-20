/**
 * TextSpur – Conversation Controller Component (Phase 4)
 *
 * Manages the active conversation screen:
 * - Header metadata (name, @username, verified badge, read-only online status)
 * - Initial message history loading & empty state
 * - Incremental chronological real-time rendering (no full-list re-renders)
 * - Smart auto-scroll (only interrupts when user is near bottom or sends)
 * - Strict listener teardown when switching conversations or logging out
 */

import { subscribeToMessages, sendMessage } from "../services/chat-service.js";
import { getInitials } from "../utils/formatters.js";
import { getDayKey } from "../utils/date-utils.js";
import { isNearBottom, scrollToBottom } from "../utils/chat-utils.js";
import { setAlert, clearAlert } from "./ui.js";
import {
    createDateDividerElement,
    createMessageBubbleElement,
    updateMessageBubbleElement
} from "./message-bubble.js";
import { initMessageInput } from "./message-input.js";

const VERIFIED_BADGE_SVG = `
<svg class="verified-icon" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
    <path d="M12 2a2.5 2.5 0 0 1 2.02 1.04l.66.91 1.11.12a2.5 2.5 0 0 1 2.2 2.2l.12 1.11.91.66a2.5 2.5 0 0 1 0 4.04l-.91.66-.12 1.11a2.5 2.5 0 0 1-2.2 2.2l-1.11.12-.66.91a2.5 2.5 0 0 1-4.04 0l-.66-.91-1.11-.12a2.5 2.5 0 0 1-2.2-2.2l-.12-1.11-.91-.66a2.5 2.5 0 0 1 0-4.04l.91-.66.12-1.11a2.5 2.5 0 0 1 2.2-2.2l1.11-.12.66-.91A2.5 2.5 0 0 1 12 2Zm-1.15 12.65 5.2-5.2-1.4-1.4-3.8 3.79-1.7-1.7-1.4 1.41 3.1 3.1Z"/>
</svg>`;

/**
 * Initializes the Phase 4 conversation screen controller.
 */
export function initConversationController({ getCurrentUid, onClose, onViewProfile, onBack }) {
    const roomEl = document.getElementById("chat-room");
    const emptyStateEl = document.getElementById("chat-empty-state");
    const scrollEl = document.getElementById("chat-messages-scroll");
    const messagesInnerEl = document.getElementById("chat-messages-inner");
    const loadingEl = document.getElementById("chat-loading-state");
    const noMessagesEl = document.getElementById("chat-no-messages-state");
    const errorEl = document.getElementById("chat-error-state");
    const errorAlertEl = document.getElementById("chat-error-alert");
    const retryBtn = document.getElementById("chat-error-retry-btn");
    const sendErrorEl = document.getElementById("chat-send-error");
    const backBtn = document.getElementById("chat-back-btn");
    const closeBtn = document.getElementById("close-chat-btn");
    const headerProfileBtn = document.getElementById("active-chat-profile-btn");

    let activeChatId = null;
    let activeParticipant = null;
    let unsubscribeMessages = null;
    let renderedIds = new Set();

    const messageInput = initMessageInput({
        formEl: document.getElementById("message-input-form"),
        inputEl: document.getElementById("message-input"),
        sendBtnEl: document.getElementById("message-send-btn"),
        onSend: async (text) => {
            clearAlert(sendErrorEl);
            const currentUid = getCurrentUid();
            const receiverUid = activeParticipant?.uid;

            if (!currentUid || !activeChatId || !receiverUid) {
                setAlert(sendErrorEl, "Unable to send message: missing chat or participant information.", "error");
                return { ok: false };
            }

            const result = await sendMessage({
                chatId: activeChatId,
                senderId: currentUid,
                receiverId: receiverUid,
                text
            });

            if (!result.ok) {
                setAlert(sendErrorEl, result.message, "error");
                return { ok: false };
            }

            return { ok: true };
        }
    });

    const detachMessageListener = () => {
        if (typeof unsubscribeMessages === "function") {
            unsubscribeMessages();
            unsubscribeMessages = null;
        }
    };

    const setBodyView = (mode) => {
        if (loadingEl) loadingEl.classList.toggle("hidden", mode !== "loading");
        if (noMessagesEl) noMessagesEl.classList.toggle("hidden", mode !== "empty");
        if (errorEl) errorEl.classList.toggle("hidden", mode !== "error");
        if (messagesInnerEl) messagesInnerEl.classList.toggle("hidden", mode !== "messages");
    };

    const updateHeader = (participant) => {
        const displayName = participant?.name || "TextSpur User";
        const usernameText = participant?.username ? `@${participant.username}` : "No username";
        const isOnline = Boolean(participant?.isOnline);
        const isVerified = Boolean(participant?.verified);

        const avatarEl = document.getElementById("active-chat-avatar");
        const nameEl = document.getElementById("active-chat-name");
        const verifiedEl = document.getElementById("active-chat-verified");
        const statusEl = document.getElementById("active-chat-status");

        if (avatarEl) {
            avatarEl.className = "avatar";
            avatarEl.textContent = getInitials(displayName);
            if (isOnline) {
                const dot = document.createElement("span");
                dot.className = "avatar__status";
                dot.setAttribute("aria-hidden", "true");
                avatarEl.appendChild(dot);
            }
        }

        if (nameEl) nameEl.textContent = displayName;
        if (verifiedEl) verifiedEl.innerHTML = isVerified ? VERIFIED_BADGE_SVG : "";
        if (statusEl) {
            statusEl.textContent = `${isOnline ? "Online" : "Offline"} · ${usernameText}`;
            statusEl.classList.toggle("chat-header__status--online", isOnline);
        }
    };

    const insertMessageNodeChronologically = (msg) => {
        if (!messagesInnerEl || renderedIds.has(msg.id)) {
            return;
        }

        const currentUid = getCurrentUid();
        const bubbleEl = createMessageBubbleElement(msg, currentUid);
        const msgTime = Number(msg.timestamp) || 0;
        const msgDayKey = getDayKey(msgTime);

        const existingRows = Array.from(messagesInnerEl.querySelectorAll(".message-row"));

        // Fast path: empty thread or newer than/equal to the last message
        if (existingRows.length === 0) {
            messagesInnerEl.appendChild(createDateDividerElement(msgTime));
            messagesInnerEl.appendChild(bubbleEl);
            renderedIds.add(msg.id);
            return;
        }

        const lastRow = existingRows[existingRows.length - 1];
        const lastTime = Number(lastRow.dataset.timestamp) || 0;

        if (msgTime >= lastTime) {
            if (lastRow.dataset.dayKey !== msgDayKey) {
                messagesInnerEl.appendChild(createDateDividerElement(msgTime));
            }
            messagesInnerEl.appendChild(bubbleEl);
            renderedIds.add(msg.id);
            return;
        }

        // Out-of-order insertion (rare): place before the first row with a greater timestamp
        const insertBeforeRow = existingRows.find((row) => (Number(row.dataset.timestamp) || 0) > msgTime);
        if (!insertBeforeRow) {
            messagesInnerEl.appendChild(bubbleEl);
        } else {
            const prev = insertBeforeRow.previousElementSibling;
            const needsDividerBefore =
                !prev || (prev.classList.contains("message-row") && prev.dataset.dayKey !== msgDayKey);
            if (prev && prev.classList.contains("date-divider") && prev.dataset.dayKey === msgDayKey) {
                messagesInnerEl.insertBefore(bubbleEl, insertBeforeRow);
            } else {
                if (needsDividerBefore) {
                    messagesInnerEl.insertBefore(createDateDividerElement(msgTime), insertBeforeRow);
                }
                messagesInnerEl.insertBefore(bubbleEl, insertBeforeRow);
            }
        }
        renderedIds.add(msg.id);
    };

    const startSubscription = (chatId) => {
        detachMessageListener();
        renderedIds.clear();
        clearAlert(sendErrorEl);
        if (messagesInnerEl) messagesInnerEl.innerHTML = "";

        setBodyView("loading");
        messageInput.setDisabled(!activeParticipant?.uid);

        const targetChatId = chatId;

        unsubscribeMessages = subscribeToMessages(chatId, {
            onInitialLoad: (messages) => {
                if (activeChatId !== targetChatId) return;

                if (!messages.length) {
                    setBodyView("empty");
                    return;
                }

                const fragment = document.createDocumentFragment();
                let previousDayKey = null;
                const currentUid = getCurrentUid();

                messages.forEach((msg) => {
                    if (renderedIds.has(msg.id)) return;
                    const dayKey = getDayKey(msg.timestamp);
                    if (dayKey !== previousDayKey) {
                        fragment.appendChild(createDateDividerElement(msg.timestamp));
                        previousDayKey = dayKey;
                    }
                    fragment.appendChild(createMessageBubbleElement(msg, currentUid));
                    renderedIds.add(msg.id);
                });

                if (messagesInnerEl) {
                    messagesInnerEl.innerHTML = "";
                    messagesInnerEl.appendChild(fragment);
                }
                setBodyView("messages");
                scrollToBottom(scrollEl);
            },
            onMessageAdded: (msg) => {
                if (activeChatId !== targetChatId) return;
                if (renderedIds.has(msg.id)) return;

                const shouldStickToBottom =
                    isNearBottom(scrollEl) || msg.senderId === String(getCurrentUid());

                setBodyView("messages");
                insertMessageNodeChronologically(msg);

                if (shouldStickToBottom) {
                    scrollToBottom(scrollEl);
                }
            },
            onMessageChanged: (msg) => {
                if (activeChatId !== targetChatId || !messagesInnerEl) return;
                const existing = messagesInnerEl.querySelector(`[data-message-id="${CSS.escape(msg.id)}"]`);
                if (existing) {
                    updateMessageBubbleElement(existing, msg);
                }
            },
            onError: (message) => {
                if (activeChatId !== targetChatId) return;
                setAlert(errorAlertEl, message, "error");
                setBodyView("error");
            }
        });
    };

    const handleBack = () => {
        if (typeof onBack === "function") onBack();
    };

    const handleClose = () => {
        close();
        if (typeof onClose === "function") onClose();
    };

    const handleProfile = () => {
        if (typeof onViewProfile === "function") onViewProfile(activeParticipant);
    };

    const handleRetry = () => {
        if (activeChatId) {
            startSubscription(activeChatId);
        }
    };

    if (backBtn) backBtn.addEventListener("click", handleBack);
    if (closeBtn) closeBtn.addEventListener("click", handleClose);
    if (headerProfileBtn) headerProfileBtn.addEventListener("click", handleProfile);
    if (retryBtn) retryBtn.addEventListener("click", handleRetry);

    function open(chatId, participant, { otherUid = null } = {}) {
        if (!chatId) return;

        const normalizedParticipant = participant || (otherUid ? { uid: otherUid, name: "TextSpur User", username: "", isOnline: false, verified: false } : null);
        const switchingChats = activeChatId !== chatId;

        activeChatId = chatId;
        activeParticipant = normalizedParticipant;

        if (emptyStateEl) emptyStateEl.classList.add("hidden");
        if (roomEl) roomEl.classList.remove("hidden");

        updateHeader(activeParticipant);

        if (switchingChats) {
            messageInput.reset();
            startSubscription(chatId);
            messageInput.focus();
        } else {
            messageInput.setDisabled(!activeParticipant?.uid);
        }
    }

    function updateParticipant(participant) {
        if (!activeChatId || !participant) return;
        activeParticipant = participant;
        updateHeader(activeParticipant);
        messageInput.setDisabled(!activeParticipant?.uid);
    }

    function close() {
        detachMessageListener();
        activeChatId = null;
        activeParticipant = null;
        renderedIds.clear();
        clearAlert(sendErrorEl);
        messageInput.reset();
        if (messagesInnerEl) messagesInnerEl.innerHTML = "";
        if (roomEl) roomEl.classList.add("hidden");
        if (emptyStateEl) emptyStateEl.classList.remove("hidden");
    }

    function destroy() {
        detachMessageListener();
        messageInput.destroy();
        if (backBtn) backBtn.removeEventListener("click", handleBack);
        if (closeBtn) closeBtn.removeEventListener("click", handleClose);
        if (headerProfileBtn) headerProfileBtn.removeEventListener("click", handleProfile);
        if (retryBtn) retryBtn.removeEventListener("click", handleRetry);
    }

    return {
        open,
        updateParticipant,
        getActiveChatId: () => activeChatId,
        getActiveParticipant: () => activeParticipant,
        close,
        destroy
    };
}
