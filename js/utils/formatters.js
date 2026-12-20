/**
 * TextSpur – Formatting & Display Utilities
 * Pure helpers reusable across all phases.
 */

/**
 * Extracts up to 2 uppercase initials from a display name.
 */
export function getInitials(name = "") {
    const parts = String(name)
        .trim()
        .split(/\s+/)
        .filter(Boolean);

    if (parts.length === 0) return "?";
    if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
    return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}

/**
 * Normalizes a username input (strips leading @, trims, lowercases).
 */
export function normalizeUsername(username = "") {
    return String(username).trim().replace(/^@+/, "").toLowerCase();
}

/**
 * Formats a Unix epoch timestamp (ms) into a concise clock time string.
 */
export function formatTime(timestampMs) {
    const date = new Date(Number(timestampMs));
    if (Number.isNaN(date.getTime())) return "";
    return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

/**
 * Formats a chat list timestamp (epoch ms) concisely:
 * - Today: "10:21 AM"
 * - Yesterday: "Yesterday"
 * - Same year: "Dec 18"
 * - Older: "18/12/25"
 * - Missing / 0: ""
 */
export function formatChatTimestamp(timestampMs) {
    const numeric = Number(timestampMs);
    if (!Number.isFinite(numeric) || numeric <= 0) return "";

    const date = new Date(numeric);
    if (Number.isNaN(date.getTime())) return "";

    const now = new Date();
    const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
    const startOfYesterday = startOfToday - 86400000;
    const timestamp = date.getTime();

    if (timestamp >= startOfToday) {
        return date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
    }
    if (timestamp >= startOfYesterday) {
        return "Yesterday";
    }
    if (date.getFullYear() === now.getFullYear()) {
        return date.toLocaleDateString([], { month: "short", day: "numeric" });
    }
    return date.toLocaleDateString([], { day: "2-digit", month: "2-digit", year: "2-digit" });
}
