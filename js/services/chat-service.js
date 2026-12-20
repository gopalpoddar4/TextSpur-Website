/**
 * TextSpur – Chat Service (Phase 3)
 *
 * Matches the existing Android Realtime Database schema at:
 *   chats/{chatId}/
 *     - participants/{uid}/unreadCount: number
 *     - lastMessage: string
 *     - lastMessageTime: number (epoch ms)
 *     - messages/{messageId}/   (Phase 4 — NOT read or written in Phase 3)
 *
 * COMPATIBILITY & PERFORMANCE NOTES:
 * - Chat IDs MUST use `[uid1, uid2].sort().join('_')` (no localeCompare).
 * - Because the existing schema has no `/userChats/{uid}` index, chat list
 *   retrieval uses a targeted query on `participants/{uid}/unreadCount >= 0`.
 *   Note that Firebase RTDB still transmits subtrees of matched chat nodes
 *   over the wire, so Phase 3 ignores `messages` in JS and never attaches
 *   listeners to `messages/`.
 * - Never writes to `isOnline`, `activeChatId`, or `fcmToken`.
 */

import {
    ref,
    get,
    push,
    update,
    increment,
    query,
    orderByChild,
    startAt,
    onValue,
    onChildAdded,
    onChildChanged,
    runTransaction
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

import {
    DB_PATHS,
    getFirebaseDb,
    isFirebaseConfigured
} from "../firebase/firebase-config.js";
import { subscribeToUserProfile } from "./user-service.js";
import { normalizeMessageRecord } from "../utils/chat-utils.js";

const READ_RECEIPT_STUB = Object.freeze({
    ok: false,
    code: "phase-5-stub",
    message: "Read receipts are not implemented in Phase 4."
});

const NOT_CONFIGURED_RESULT = Object.freeze({
    ok: false,
    code: "firebase/not-configured",
    message: "Firebase Web App credentials are not configured yet."
});

/**
 * Translates Firebase Realtime Database chat errors into user-friendly messages.
 */
function mapChatDatabaseError(error, context = "chats") {
    const raw = String(error?.code || error?.message || "").toLowerCase();

    if (raw.includes("permission_denied") || raw.includes("permission-denied")) {
        if (context === "create") {
            return "Database permission denied while starting this chat. Please review Firebase Realtime Database rules for /chats/{chatId}.";
        }
        if (context === "messages") {
            return "Database permission denied while loading messages. Please review Firebase Realtime Database rules for /chats/{chatId}/messages.";
        }
        if (context === "send") {
            return "Database permission denied while sending your message. Please review Firebase Realtime Database rules for /chats/{chatId}.";
        }
        return "Database permission denied while loading your conversations. Please review Firebase Realtime Database rules for /chats.";
    }

    if (raw.includes("network") || raw.includes("disconnected")) {
        return "Network unavailable. Please check your internet connection and try again.";
    }

    if (context === "create") {
        return "Could not start this chat right now. Please try again.";
    }
    if (context === "messages") {
        return "Could not load messages for this conversation. Please try again.";
    }
    if (context === "send") {
        return "Message could not be sent. Your text is saved — please try again.";
    }

    return "Could not load your conversations right now. Please try again.";
}

/**
 * Generates the exact same deterministic 1-to-1 chat ID as the Android app:
 *   [uid1, uid2].sort().join('_')
 */
export function generateChatId(uid1, uid2) {
    if (!uid1 || !uid2) {
        throw new Error("Both uid1 and uid2 are required to generate a chatId.");
    }
    return [uid1, uid2].sort().join("_");
}

/**
 * Returns the canonical database path for a chat room.
 */
export function getChatPath(chatId) {
    return DB_PATHS.chat(chatId);
}

/**
 * Returns whether Firebase Realtime Database is configured.
 */
export function isChatServiceReady() {
    return isFirebaseConfigured() && getFirebaseDb() !== null;
}

/**
 * Extracts the other participant UID from a chat's `participants` object.
 */
function getOtherParticipantUid(participants, currentUid) {
    if (!participants || typeof participants !== "object") return null;
    const keys = Object.keys(participants);
    return keys.find((uid) => uid !== currentUid) || null;
}

/**
 * Normalizes a raw chat record into metadata needed for Phase 3 chat list display.
 * Intentionally ignores `raw.messages`.
 */
function normalizeChatMetadata(chatId, raw, currentUid) {
    const participants = raw && typeof raw.participants === "object" ? raw.participants : {};
    const otherUid = getOtherParticipantUid(participants, currentUid);
    const currentParticipant = participants[currentUid];
    const unreadRaw = Number(currentParticipant?.unreadCount);
    const timeRaw = Number(raw?.lastMessageTime);

    return {
        chatId,
        otherUid,
        lastMessage: typeof raw?.lastMessage === "string" ? raw.lastMessage : "",
        lastMessageTime: Number.isFinite(timeRaw) && timeRaw > 0 ? timeRaw : 0,
        unreadCount: Number.isFinite(unreadRaw) && unreadRaw > 0 ? Math.floor(unreadRaw) : 0
    };
}

/**
 * Retrieves an existing chat at `/chats/{chatId}` or creates it atomically
 * using `runTransaction` so concurrent creation never overwrites existing
 * chats, deletes messages, or resets unread counts.
 */
export async function getOrCreateChat(currentUid, otherUid) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const db = getFirebaseDb();
    if (!db) {
        return NOT_CONFIGURED_RESULT;
    }

    if (!currentUid || !otherUid) {
        return {
            ok: false,
            code: "validation/missing-uid",
            message: "Unable to start chat: missing user information."
        };
    }

    if (String(currentUid) === String(otherUid)) {
        return {
            ok: false,
            code: "validation/self-chat",
            message: "You cannot start a chat with yourself."
        };
    }

    const chatId = generateChatId(String(currentUid), String(otherUid));
    const chatRef = ref(db, DB_PATHS.chat(chatId));

    try {
        const txResult = await runTransaction(
            chatRef,
            (currentData) => {
                if (currentData !== null) {
                    // Abort transaction: chat already exists; never overwrite it.
                    return undefined;
                }

                return {
                    participants: {
                        [currentUid]: { unreadCount: 0 },
                        [otherUid]: { unreadCount: 0 }
                    },
                    lastMessage: "",
                    lastMessageTime: 0
                };
            },
            { applyLocally: false }
        );

        let rawData = txResult.snapshot?.val() || null;

        // If aborted because the chat already existed, ensure we have metadata
        if (!rawData) {
            const existingSnap = await get(chatRef);
            rawData = existingSnap.exists() ? existingSnap.val() : null;
        }

        const chat = normalizeChatMetadata(
            chatId,
            rawData || {
                participants: {
                    [currentUid]: { unreadCount: 0 },
                    [otherUid]: { unreadCount: 0 }
                },
                lastMessage: "",
                lastMessageTime: 0
            },
            String(currentUid)
        );

        return {
            ok: true,
            chatId,
            created: Boolean(txResult.committed),
            chat
        };
    } catch (error) {
        console.error("[TextSpur DB] getOrCreateChat error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            code: error?.code || "database/chat-create-failed",
            message: mapChatDatabaseError(error, "create")
        };
    }
}

/**
 * Subscribes to the authenticated user's conversations using the smallest
 * practical RTDB query against the existing `/chats` schema:
 *   query(ref(db, 'chats'), orderByChild(`participants/${uid}/unreadCount`), startAt(0))
 *
 * Also manages deduplicated read-only `users/{otherUid}` listeners so participant
 * name, username, verified badge, and online status update in real time.
 *
 * Calling the returned unsubscribe function detaches ALL listeners cleanly.
 */
export function subscribeToUserChats(currentUid, { onChats, onError } = {}) {
    if (!currentUid || !isFirebaseConfigured()) {
        return () => {};
    }

    const db = getFirebaseDb();
    if (!db) {
        return () => {};
    }

    const uidStr = String(currentUid);
    const chatsMap = new Map();        // chatId -> normalized metadata
    const profilesMap = new Map();     // otherUid -> profile | null
    const profileUnsubs = new Map();   // otherUid -> unsubscribe function
    let isDisposed = false;

    const emitSortedChats = () => {
        if (isDisposed || typeof onChats !== "function") return;

        const list = Array.from(chatsMap.values()).map((chat) => ({
            ...chat,
            participant: chat.otherUid ? (profilesMap.get(chat.otherUid) || null) : null
        }));

        list.sort((a, b) => {
            if (b.lastMessageTime !== a.lastMessageTime) {
                return b.lastMessageTime - a.lastMessageTime;
            }
            const nameA = (a.participant?.name || "").toLowerCase();
            const nameB = (b.participant?.name || "").toLowerCase();
            return nameA.localeCompare(nameB);
        });

        onChats(list);
    };

    const syncParticipantListeners = (neededUids) => {
        // Detach listeners for participants no longer present in any active chat
        for (const [uid, unsub] of profileUnsubs.entries()) {
            if (!neededUids.has(uid)) {
                unsub();
                profileUnsubs.delete(uid);
                profilesMap.delete(uid);
            }
        }

        // Attach at most one listener per unique participant
        neededUids.forEach((otherUid) => {
            if (profileUnsubs.has(otherUid)) return;
            const unsub = subscribeToUserProfile(
                otherUid,
                (profile) => {
                    if (isDisposed) return;
                    profilesMap.set(otherUid, profile);
                    emitSortedChats();
                },
                () => {
                    if (isDisposed) return;
                    profilesMap.set(otherUid, null);
                    emitSortedChats();
                }
            );
            profileUnsubs.set(otherUid, unsub);
        });
    };

    const chatsQuery = query(
        ref(db, DB_PATHS.CHATS),
        orderByChild(`participants/${uidStr}/unreadCount`),
        startAt(0)
    );

    const unsubscribeChats = onValue(
        chatsQuery,
        (snapshot) => {
            if (isDisposed) return;

            chatsMap.clear();
            const neededUids = new Set();

            if (snapshot.exists()) {
                snapshot.forEach((child) => {
                    const chatId = child.key;
                    const raw = child.val();
                    if (!raw || typeof raw !== "object") return;

                    const normalized = normalizeChatMetadata(chatId, raw, uidStr);
                    if (!normalized.otherUid) return;

                    chatsMap.set(chatId, normalized);
                    neededUids.add(normalized.otherUid);
                });
            }

            syncParticipantListeners(neededUids);
            emitSortedChats();
        },
        (error) => {
            if (isDisposed) return;
            console.error("[TextSpur DB] Chat list listener error:", error?.code || error?.message || "unknown");
            if (typeof onError === "function") {
                onError(mapChatDatabaseError(error, "list"), error);
            }
        }
    );

    return () => {
        isDisposed = true;
        unsubscribeChats();
        for (const unsub of profileUnsubs.values()) {
            unsub();
        }
        profileUnsubs.clear();
        profilesMap.clear();
        chatsMap.clear();
    };
}

/**
 * Subscribes strictly to `/chats/{chatId}/messages` ordered by `timestamp`.
 *
 * Uses `onChildAdded` + `onChildChanged` for incremental updates (no full
 * conversation reloads) plus a single `onValue(..., { onlyOnce: true })`
 * barrier on the exact same query to signal when initial history loading finishes.
 *
 * Guarantees no duplicate emissions via `seenIds`, ignores stale events after
 * disposal, and detaches every listener cleanly when `unsubscribe()` is called.
 */
export function subscribeToMessages(
    chatId,
    { onInitialLoad, onMessageAdded, onMessageChanged, onError } = {}
) {
    if (!chatId || !isFirebaseConfigured()) {
        return () => {};
    }

    const db = getFirebaseDb();
    if (!db) {
        return () => {};
    }

    const messagesQuery = query(
        ref(db, DB_PATHS.messages(chatId)),
        orderByChild("timestamp")
    );

    const initialBuffer = [];
    const seenIds = new Set();
    let initialLoaded = false;
    let isDisposed = false;
    let errorReported = false;

    const handleError = (error) => {
        if (isDisposed || errorReported) return;
        errorReported = true;
        console.error("[TextSpur DB] Message listener error:", error?.code || error?.message || "unknown");
        if (typeof onError === "function") {
            onError(mapChatDatabaseError(error, "messages"), error);
        }
    };

    const unsubChildAdded = onChildAdded(
        messagesQuery,
        (snapshot) => {
            if (isDisposed) return;
            const messageId = snapshot.key;
            if (!messageId || seenIds.has(messageId)) return;

            const normalized = normalizeMessageRecord(messageId, snapshot.val());
            if (!normalized) return;

            seenIds.add(messageId);

            if (!initialLoaded) {
                initialBuffer.push(normalized);
                return;
            }

            if (typeof onMessageAdded === "function") {
                onMessageAdded(normalized);
            }
        },
        handleError
    );

    const unsubChildChanged = onChildChanged(
        messagesQuery,
        (snapshot) => {
            if (isDisposed || !initialLoaded) return;
            const messageId = snapshot.key;
            const normalized = normalizeMessageRecord(messageId, snapshot.val());
            if (!normalized) return;

            if (typeof onMessageChanged === "function") {
                onMessageChanged(normalized);
            }
        },
        handleError
    );

    const unsubInitial = onValue(
        messagesQuery,
        () => {
            if (isDisposed || initialLoaded) return;
            initialLoaded = true;

            initialBuffer.sort((a, b) => a.timestamp - b.timestamp);
            if (typeof onInitialLoad === "function") {
                onInitialLoad(initialBuffer.slice());
            }
            initialBuffer.length = 0;
        },
        handleError,
        { onlyOnce: true }
    );

    return () => {
        isDisposed = true;
        unsubChildAdded();
        unsubChildChanged();
        unsubInitial();
        initialBuffer.length = 0;
        seenIds.clear();
    };
}

/**
 * Sends a text message using a Firebase push key, exact Android-compatible
 * message schema (`read: false`, numeric Unix ms `timestamp`), and an atomic
 * multi-location `update()` scoped to `/chats/{chatId}` that:
 *   1. Writes `messages/{messageId}`
 *   2. Updates `lastMessage` & `lastMessageTime`
 *   3. Atomically increments `participants/{receiverId}/unreadCount` by 1
 *
 * Does NOT overwrite the full chat object, touch sender unreadCount, or
 * modify existing messages or participants.
 */
export async function sendMessage({ chatId, senderId, receiverId, text }) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const db = getFirebaseDb();
    if (!db) {
        return NOT_CONFIGURED_RESULT;
    }

    if (!chatId || !senderId || !receiverId) {
        return {
            ok: false,
            code: "validation/missing-participants",
            message: "Unable to send message: invalid conversation details."
        };
    }

    const trimmedText = typeof text === "string" ? text.trim() : "";
    if (!trimmedText) {
        return {
            ok: false,
            code: "validation/empty-message",
            message: "Cannot send an empty message."
        };
    }

    try {
        const messagesRef = ref(db, DB_PATHS.messages(chatId));
        const newMessageRef = push(messagesRef);
        const messageId = newMessageRef.key;

        if (!messageId) {
            return {
                ok: false,
                code: "database/push-key-failed",
                message: "Could not generate a message ID. Please try again."
            };
        }

        const timestamp = Date.now();
        const messagePayload = {
            id: messageId,
            message: trimmedText,
            read: false,
            receiverId: String(receiverId),
            senderId: String(senderId),
            timestamp
        };

        const chatUpdates = {
            [`messages/${messageId}`]: messagePayload,
            lastMessage: trimmedText,
            lastMessageTime: timestamp,
            [`participants/${receiverId}/unreadCount`]: increment(1)
        };

        await update(ref(db, DB_PATHS.chat(chatId)), chatUpdates);

        return {
            ok: true,
            message: messagePayload
        };
    } catch (error) {
        console.error("[TextSpur DB] sendMessage error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            code: error?.code || "database/send-failed",
            message: mapChatDatabaseError(error, "send")
        };
    }
}

/**
 * Resets unread count for a participant (NOT implemented in Phase 4).
 */
export async function markChatAsRead(_chatId, _uid) {
    return READ_RECEIPT_STUB;
}
