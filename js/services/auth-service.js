/**
 * TextSpur – Authentication Service (Phase 2)
 *
 * Uses Firebase Email/Password Authentication through the centralized
 * `firebase-config.js` module. Firebase Auth is the single source of truth
 * for authentication state and session persistence.
 */

import {
    createUserWithEmailAndPassword,
    signInWithEmailAndPassword,
    signOut,
    onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";

import {
    ensureAuthPersistence,
    getFirebaseAuth,
    isFirebaseConfigured
} from "../firebase/firebase-config.js";

const NOT_CONFIGURED_RESULT = Object.freeze({
    ok: false,
    code: "firebase/not-configured",
    message: "Firebase Web App credentials are not configured yet. Update js/firebase/firebase-config.js with your project's Web config."
});

/**
 * Translates Firebase Auth error codes into safe, user-friendly messages.
 */
export function mapAuthError(error) {
    const code = error?.code || "unknown";

    switch (code) {
        case "auth/email-already-in-use":
            return "An account with this email address already exists. Try logging in instead.";
        case "auth/invalid-email":
            return "Please enter a valid email address.";
        case "auth/invalid-credential":
        case "auth/wrong-password":
        case "auth/user-not-found":
            return "Incorrect email address or password. Please check your details and try again.";
        case "auth/weak-password":
            return "Your password is too weak. Please choose a stronger password (at least 6 characters).";
        case "auth/user-disabled":
            return "This account has been disabled. Please contact support.";
        case "auth/too-many-requests":
            return "Too many attempts. Please wait a moment before trying again.";
        case "auth/network-request-failed":
            return "Network unavailable. Please check your internet connection and try again.";
        case "auth/user-token-expired":
        case "auth/requires-recent-login":
            return "Your session has expired. Please log in again.";
        case "auth/operation-not-allowed":
            return "Email/Password sign-in is not enabled in Firebase Authentication settings.";
        default:
            return "Authentication failed. Please try again.";
    }
}

/**
 * Returns whether Firebase Auth is configured and initialized.
 */
export function isAuthReady() {
    return isFirebaseConfigured() && getFirebaseAuth() !== null;
}

/**
 * Returns the currently signed-in Firebase User, or null.
 */
export function getCurrentUser() {
    const auth = getFirebaseAuth();
    return auth ? auth.currentUser : null;
}

/**
 * Signs in an existing user using Firebase Email/Password Authentication.
 */
export async function loginWithEmail(email, password) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
        return NOT_CONFIGURED_RESULT;
    }

    try {
        await ensureAuthPersistence();
        const credential = await signInWithEmailAndPassword(auth, email, password);
        return {
            ok: true,
            user: credential.user
        };
    } catch (error) {
        console.error("[TextSpur Auth] Login error:", error?.code || "unknown");
        return {
            ok: false,
            code: error?.code || "auth/unknown",
            message: mapAuthError(error)
        };
    }
}

/**
 * Creates a new Firebase Email/Password Authentication account.
 * Profile creation in Realtime Database is handled separately in user-service.js
 * so partial failures can be handled and retried safely without creating duplicates.
 */
export async function createAuthAccount(email, password) {
    if (!isFirebaseConfigured()) {
        return NOT_CONFIGURED_RESULT;
    }

    const auth = getFirebaseAuth();
    if (!auth) {
        return NOT_CONFIGURED_RESULT;
    }

    try {
        await ensureAuthPersistence();
        const credential = await createUserWithEmailAndPassword(auth, email, password);
        return {
            ok: true,
            user: credential.user
        };
    } catch (error) {
        console.error("[TextSpur Auth] Signup error:", error?.code || "unknown");
        return {
            ok: false,
            code: error?.code || "auth/unknown",
            message: mapAuthError(error)
        };
    }
}

/**
 * Signs out the currently authenticated user and clears the Firebase Auth session.
 */
export async function logout() {
    const auth = getFirebaseAuth();
    if (!auth) {
        return { ok: true };
    }

    try {
        await signOut(auth);
        return { ok: true };
    } catch (error) {
        console.error("[TextSpur Auth] Logout error:", error?.code || "unknown");
        return {
            ok: false,
            code: error?.code || "auth/logout-failed",
            message: "Could not log out right now. Please try again."
        };
    }
}

/**
 * Subscribes to Firebase Authentication state changes.
 * Returns an unsubscribe function.
 */
export function onAuthChanged(callback) {
    if (!isFirebaseConfigured()) {
        callback(null);
        return () => {};
    }

    const auth = getFirebaseAuth();
    if (!auth) {
        callback(null);
        return () => {};
    }

    return onAuthStateChanged(auth, callback);
}

/**
 * Resolves once Firebase Auth has finished restoring any persisted session.
 * Prevents redirect flicker when refreshing protected pages.
 */
export function waitForAuthReady() {
    if (!isFirebaseConfigured()) {
        return Promise.resolve(null);
    }

    const auth = getFirebaseAuth();
    if (!auth) {
        return Promise.resolve(null);
    }

    return new Promise((resolve) => {
        const unsubscribe = onAuthStateChanged(auth, (user) => {
            unsubscribe();
            resolve(user);
        });
    });
}
