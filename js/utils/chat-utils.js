/**
 * TextSpur – Chat Helper Utilities (Phase 4)
 *
 * Pure helpers shared across conversation rendering and chat services.
 */

/**
 * Returns true if the given scrollable container is near the bottom.
 */
export function isNearBottom(element, thresholdPx = 120) {
    if (!element) return true;
    const distanceFromBottom = element.scrollHeight - element.scrollTop - element.clientHeight;
    return distanceFromBottom <= thresholdPx;
}

/**
 * Safely scrolls a container to its latest (bottom) position.
 */
export function scrollToBottom(element) {
    if (!element) return;
    element.scrollTop = element.scrollHeight;
}

/**
 * Normalizes a raw message record from Realtime Database while preserving
 * missing/incomplete fields gracefully.
 */
export function normalizeMessageRecord(messageId, raw) {
    if (!raw || typeof raw !== "object") {
        return null;
    }

    const numericTime = Number(raw.timestamp);
    return {
        id: typeof raw.id === "string" && raw.id ? raw.id : String(messageId || ""),
        message: typeof raw.message === "string" ? raw.message : "",
        read: Boolean(raw.read),
        receiverId: typeof raw.receiverId === "string" ? raw.receiverId : "",
        senderId: typeof raw.senderId === "string" ? raw.senderId : "",
        timestamp: Number.isFinite(numericTime) && numericTime > 0 ? numericTime : 0
    };
}
