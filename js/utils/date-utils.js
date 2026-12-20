/**
 * TextSpur – Date & Timestamp Utilities (Phase 4)
 *
 * Formats Unix millisecond timestamps for message bubbles and day dividers
 * using the user's local timezone. Handles invalid/missing values gracefully.
 */

/**
 * Safely parses a numeric Unix millisecond timestamp.
 * Returns null if invalid or non-positive.
 */
export function parseValidTimestamp(timestampMs) {
    const numeric = Number(timestampMs);
    if (!Number.isFinite(numeric) || numeric <= 0) {
        return null;
    }
    const date = new Date(numeric);
    return Number.isNaN(date.getTime()) ? null : date;
}

/**
 * Returns a local-timezone calendar day key ("YYYY-MM-DD") for grouping
 * messages under date dividers.
 */
export function getDayKey(timestampMs) {
    const date = parseValidTimestamp(timestampMs);
    if (!date) return "unknown";
    const year = date.getFullYear();
    const month = String(date.getMonth() + 1).padStart(2, "0");
    const day = String(date.getDate()).padStart(2, "0");
    return `${year}-${month}-${day}`;
}

/**
 * Formats a local clock time string for a message bubble (e.g. "10:21 AM").
 */
export function formatMessageTime(timestampMs) {
    const date = parseValidTimestamp(timestampMs);
    if (!date) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * Formats a human-friendly day divider label ("Today", "Yesterday", or full date).
 */
export function formatDateDivider(timestampMs) {
    const date = parseValidTimestamp(timestampMs);
    if (!date) return "Earlier";

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const messageDayStart = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();

    if (messageDayStart === startOfToday) {
        return "Today";
    }
    if (messageDayStart === startOfYesterday) {
        return "Yesterday";
    }
    if (date.getFullYear() === now.getFullYear()) {
        return date.toLocaleDateString([], { weekday: "short", month: "long", day: "numeric" });
    }
    return date.toLocaleDateString([], { year: "numeric", month: "long", day: "numeric" });
}
