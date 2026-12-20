/**
 * TextSpur – User Service (Phase 2)
 *
 * Matches the existing Android Realtime Database schema at:
 *   users/{uid}/
 *     - uid: string
 *     - name: string
 *     - email: string
 *     - username: string
 *     - isOnline: boolean
 *     - verified: boolean
 *     - fcmToken: string        (Android only — NEVER add fake or overwrite!)
 *     - activeChatId: string
 *
 * COMPATIBILITY & SECURITY NOTES:
 * - Never stores passwords in Realtime Database.
 * - Never overwrites existing profiles or Android's `fcmToken`.
 * - Client-side username availability checks are NOT atomic when two users
 *   register simultaneously (race condition limitation without server enforcement).
 * - User search (Phase 3) and online presence management (Phase 5) are NOT implemented here.
 */

import {
    ref,
    get,
    set,
    query,
    orderByChild,
    equalTo,
    startAt,
    endAt,
    onValue
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

import {
    DB_PATHS,
    getFirebaseDb,
    isFirebaseConfigured
} from "../firebase/firebase-config.js";
import { normalizeUsername } from "../utils/formatters.js";

const PENDING_PROFILE_STORAGE_KEY = "textspur-pending-profile";

const NOT_CONFIGURED_RESULT = Object.freeze({
    ok: false,
    code: "firebase/not-configured",
    message: "Firebase Web App credentials are not configured yet. Update js/firebase/firebase-config.js with your project's Web config."
});

/**
 * Translates Firebase Realtime Database error codes into user-friendly messages.
 */
export function mapDatabaseError(error, context = "database") {
    const rawCode = String(error?.code || error?.message || "").toLowerCase();

    if (rawCode.includes("permission_denied") || rawCode.includes("permission-denied")) {
        if (context === "username-check") {
            return "Unable to verify username availability due to database permission rules. Please review Firebase Realtime Database rules before creating new accounts.";
        }
        if (context === "user-search") {
            return "Unable to search users due to database permission rules. Please review Firebase Realtime Database rules for /users.";
        }
        if (context === "profile-create") {
            return "Database permission denied while saving your profile. Please review Firebase Realtime Database security rules for users/{uid}.";
        }
        return "Database permission denied while loading your profile. Please review Firebase Realtime Database security rules.";
    }

    if (rawCode.includes("network") || rawCode.includes("disconnected")) {
        return "Network unavailable. Please check your internet connection and try again.";
    }

    if (rawCode.includes("index") && rawCode.includes("username")) {
        return "Username lookup requires an index on users/username in Firebase Realtime Database rules.";
    }

    if (context === "profile-create") {
        return "Could not save your profile right now. Please try again.";
    }

    return "Could not load your profile right now. Please try again.";
}

/**
 * Returns the canonical database path for a user profile.
 */
export function getUserPath(uid) {
    return DB_PATHS.user(uid);
}

/**
 * Returns whether Firebase Realtime Database is configured.
 */
export function isUserServiceReady() {
    return isFirebaseConfigured() && getFirebaseDb() !== null;
}

/**
 * Saves non-sensitive pending profile data in sessionStorage when Auth account
 * creation succeeds but Realtime Database profile creation fails.
 * Passwords are NEVER stored.
 */
export function savePendingProfile({ uid, name, username, email }) {
    if (!uid) return;
    try {
        sessionStorage.setItem(
            PENDING_PROFILE_STORAGE_KEY,
            JSON.stringify({
                uid: String(uid),
                name: String(name || "").trim(),
                username: normalizeUsername(username),
                email: String(email || "").trim().toLowerCase()
            })
        );
    } catch {
        // Ignore storage errors
    }
}

/**
 * Retrieves pending profile recovery data for a specific UID, if present.
 */
export function getPendingProfile(uid) {
    try {
        const raw = sessionStorage.getItem(PENDING_PROFILE_STORAGE_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw);
        if (!parsed || (uid && parsed.uid !== String(uid))) {
            return null;
        }
        return parsed;
    } catch {
        return null;
    }
}

/**
 * Clears pending profile recovery data once profile setup completes or user logs out.
 */
export function clearPendingProfile() {
    try {
        sessionStorage.removeItem(PENDING_PROFILE_STORAGE_KEY);
    } catch {
        // Ignore storage errors
    }
}

/**
 * Checks whether a username is already registered in `users/{uid}/username`.
 *
 * IMPORTANT LIMITATION:
 * This client-side query cannot guarantee atomic uniqueness under concurrent
 * signups. True atomicity requires database-level uniqueness enforcement or
 * a server-side check (not introduced here due to zero-backend/free constraints).
 */
export async function isUsernameAvailable(rawUsername, { excludeUid = null } = {}) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const db = getFirebaseDb();
    if (!db) {
        return NOT_CONFIGURED_RESULT;
    }

    const username = normalizeUsername(rawUsername);
    if (!username) {
        return {
            ok: false,
            available: false,
            code: "validation/empty-username",
            message: "Please choose a username."
        };
    }

    try {
        const usersQuery = query(
            ref(db, DB_PATHS.USERS),
            orderByChild("username"),
            equalTo(username)
        );
        const snapshot = await get(usersQuery);

        if (!snapshot.exists()) {
            return { ok: true, available: true };
        }

        const matches = snapshot.val() || {};
        const matchUids = Object.keys(matches);
        const takenByOther = matchUids.some((uid) => !excludeUid || uid !== String(excludeUid));

        return {
            ok: true,
            available: !takenByOther
        };
    } catch (error) {
        console.error("[TextSpur DB] Username availability error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            available: false,
            code: error?.code || "database/username-check-failed",
            message: mapDatabaseError(error, "username-check")
        };
    }
}

/**
 * Fetches an existing user profile from `users/{uid}`.
 * Does not crash or create fake data if the profile is missing.
 */
export async function getUserProfile(uid) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const db = getFirebaseDb();
    if (!db) {
        return NOT_CONFIGURED_RESULT;
    }

    if (!uid) {
        return {
            ok: false,
            exists: false,
            profile: null,
            code: "validation/missing-uid",
            message: "Missing user ID."
        };
    }

    try {
        const snapshot = await get(ref(db, DB_PATHS.user(uid)));
        if (!snapshot.exists()) {
            return {
                ok: true,
                exists: false,
                profile: null
            };
        }

        const profile = snapshot.val();
        return {
            ok: true,
            exists: true,
            profile: {
                uid: profile.uid || String(uid),
                name: profile.name || "",
                email: profile.email || "",
                username: profile.username || "",
                isOnline: Boolean(profile.isOnline),
                verified: Boolean(profile.verified),
                activeChatId: typeof profile.activeChatId === "string" ? profile.activeChatId : "",
                hasFcmToken: Boolean(profile.fcmToken)
            }
        };
    } catch (error) {
        console.error("[TextSpur DB] Profile fetch error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            exists: false,
            profile: null,
            code: error?.code || "database/profile-fetch-failed",
            message: mapDatabaseError(error, "profile-fetch")
        };
    }
}

/**
 * Creates a user profile at `users/{uid}` matching the exact Android schema.
 *
 * SAFETY GUARANTEES:
 * - Checks if `users/{uid}` already exists first; NEVER overwrites an existing
 *   profile or Android fields (including `fcmToken`, `verified`, `activeChatId`).
 * - Omits `fcmToken` when creating a new web profile (no fake token).
 * - Never writes passwords.
 */
export async function createUserProfile({ uid, name, email, username }) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const db = getFirebaseDb();
    if (!db) {
        return NOT_CONFIGURED_RESULT;
    }

    if (!uid) {
        return {
            ok: false,
            code: "validation/missing-uid",
            message: "Missing user ID for profile creation."
        };
    }

    const profileRef = ref(db, DB_PATHS.user(uid));

    try {
        const existingSnapshot = await get(profileRef);
        if (existingSnapshot.exists()) {
            return {
                ok: true,
                alreadyExisted: true,
                profile: existingSnapshot.val()
            };
        }

        const profilePayload = {
            uid: String(uid),
            name: String(name || "").trim(),
            email: String(email || "").trim().toLowerCase(),
            username: normalizeUsername(username),
            isOnline: false,
            verified: false,
            activeChatId: ""
        };

        await set(profileRef, profilePayload);

        return {
            ok: true,
            alreadyExisted: false,
            profile: profilePayload
        };
    } catch (error) {
        console.error("[TextSpur DB] Profile creation error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            code: error?.code || "database/profile-create-failed",
            message: mapDatabaseError(error, "profile-create")
        };
    }
}

/**
 * Searches users by username prefix (case-insensitive) using the exact
 * indexed RTDB prefix query:
 *   query(ref(db, 'users'), orderByChild('username'), startAt(term), endAt(term + '\uf8ff'))
 *
 * Does NOT download the entire /users node and excludes `currentUid`.
 * NOTE: Searches ONLY by `username`, not by display `name`.
 */
export async function searchUsersByUsername(rawQuery, currentUid = null) {
    if (!isFirebaseConfigured()) {
        return { ...NOT_CONFIGURED_RESULT, users: [] };
    }

    const db = getFirebaseDb();
    if (!db) {
        return { ...NOT_CONFIGURED_RESULT, users: [] };
    }

    const searchTerm = normalizeUsername(rawQuery);
    if (!searchTerm) {
        return { ok: true, users: [] };
    }

    try {
        const usersQuery = query(
            ref(db, DB_PATHS.USERS),
            orderByChild("username"),
            startAt(searchTerm),
            endAt(`${searchTerm}\uf8ff`)
        );

        const snapshot = await get(usersQuery);
        if (!snapshot.exists()) {
            return { ok: true, users: [] };
        }

        const results = [];
        snapshot.forEach((child) => {
            const uid = child.key;
            if (currentUid && uid === String(currentUid)) {
                return;
            }

            const data = child.val() || {};
            const username = typeof data.username === "string" ? data.username : "";
            results.push({
                uid: data.uid || uid,
                name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : (username || "TextSpur User"),
                username,
                email: typeof data.email === "string" ? data.email : "",
                isOnline: Boolean(data.isOnline),
                verified: Boolean(data.verified)
            });
        });

        results.sort((a, b) => a.username.localeCompare(b.username));
        return { ok: true, users: results };
    } catch (error) {
        console.error("[TextSpur DB] User search error:", error?.code || error?.message || "unknown");
        return {
            ok: false,
            users: [],
            code: error?.code || "database/user-search-failed",
            message: mapDatabaseError(error, "user-search")
        };
    }
}

/**
 * Subscribes read-only to a single user's profile at `users/{uid}` (e.g., to keep
 * chat-list participant name/username/isOnline updated in real time).
 * NEVER writes to `isOnline`, `activeChatId`, or `fcmToken`.
 * Returns an unsubscribe function.
 */
export function subscribeToUserProfile(uid, onUpdate, onError = null) {
    if (!uid || !isFirebaseConfigured()) {
        return () => {};
    }

    const db = getFirebaseDb();
    if (!db) {
        return () => {};
    }

    const userRef = ref(db, DB_PATHS.user(uid));
    return onValue(
        userRef,
        (snapshot) => {
            if (!snapshot.exists()) {
                onUpdate(null);
                return;
            }
            const data = snapshot.val() || {};
            onUpdate({
                uid: data.uid || String(uid),
                name: typeof data.name === "string" && data.name.trim() ? data.name.trim() : (data.username || "TextSpur User"),
                username: typeof data.username === "string" ? data.username : "",
                email: typeof data.email === "string" ? data.email : "",
                isOnline: Boolean(data.isOnline),
                verified: Boolean(data.verified)
            });
        },
        (error) => {
            console.error("[TextSpur DB] User profile listener error:", error?.code || error?.message || "unknown");
            if (typeof onError === "function") {
                onError(mapDatabaseError(error, "profile-fetch"), error);
            }
        }
    );
}
