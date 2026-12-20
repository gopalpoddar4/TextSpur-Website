/**
 * TextSpur – Message Bubble Component (Phase 4)
 *
 * Builds safe DOM elements for individual chat messages and day dividers.
 * Uses `textContent` so user-supplied text and URLs are never interpreted as HTML.
 * Does NOT display or mutate read receipts in Phase 4 (`read` stays as stored).
 */

import { formatMessageTime, formatDateDivider, getDayKey } from "../utils/date-utils.js";

/**
 * Creates a date divider DOM element ("Today", "Yesterday", or full date).
 */
export function createDateDividerElement(timestampMs) {
    const divider = document.createElement("div");
    divider.className = "date-divider";
    divider.dataset.dayKey = getDayKey(timestampMs);
    divider.textContent = formatDateDivider(timestampMs);
    return divider;
}

/**
 * Creates a message row DOM element positioned on the right for sent messages
 * and on the left for received messages.
 */
export function createMessageBubbleElement(message, currentUid) {
    const isSent = Boolean(currentUid) && message.senderId === String(currentUid);

    const row = document.createElement("div");
    row.className = `message-row ${isSent ? "message-row--out" : "message-row--in"}`;
    row.dataset.messageId = message.id;
    row.dataset.timestamp = String(message.timestamp || 0);
    row.dataset.dayKey = getDayKey(message.timestamp);

    const bubble = document.createElement("article");
    bubble.className = `message-bubble ${isSent ? "message-bubble--out" : "message-bubble--in"}`;

    const textEl = document.createElement("p");
    textEl.className = "message-bubble__text";
    textEl.textContent = message.message || "";
    bubble.appendChild(textEl);

    const formattedTime = formatMessageTime(message.timestamp);
    if (formattedTime) {
        const meta = document.createElement("div");
        meta.className = "message-bubble__meta";

        const timeEl = document.createElement("time");
        timeEl.textContent = formattedTime;
        timeEl.dateTime = new Date(message.timestamp).toISOString();
        meta.appendChild(timeEl);

        bubble.appendChild(meta);
    }

    row.appendChild(bubble);
    return row;
}

/**
 * Updates an existing message bubble DOM element in place when `onChildChanged` fires.
 */
export function updateMessageBubbleElement(rowEl, message) {
    if (!rowEl || !message) return;

    const textEl = rowEl.querySelector(".message-bubble__text");
    if (textEl) {
        textEl.textContent = message.message || "";
    }

    rowEl.dataset.timestamp = String(message.timestamp || 0);
    const formattedTime = formatMessageTime(message.timestamp);
    const timeEl = rowEl.querySelector("time");
    if (timeEl && formattedTime) {
        timeEl.textContent = formattedTime;
        timeEl.dateTime = new Date(message.timestamp).toISOString();
    }
}
