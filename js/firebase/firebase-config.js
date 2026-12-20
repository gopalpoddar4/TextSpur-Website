/**
 * TextSpur – Centralized Firebase Configuration (Phase 2)
 *
 * Uses the official Firebase Web SDK via CDN ES modules (no build tools, no npm).
 * Replace the placeholder values below with your actual Firebase Web App config
 * from Firebase Console -> Project Settings -> Your apps -> Web app.
 *
 * SECURITY NOTES:
 * - Never copy or expose service-account.json or Admin SDK private keys here.
 * - Client-side Firebase Web config identifies the project; actual data protection
 *   must be enforced by verified Firebase Realtime Database Security Rules.
 */

import { initializeApp, getApps, getApp } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-app.js";
import { getAuth, setPersistence, browserLocalPersistence } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-auth.js";
import { getDatabase } from "https://www.gstatic.com/firebasejs/11.1.0/firebase-database.js";

/**
 * Placeholder configuration for the existing Firebase project `textspur`.
 * Do NOT commit invented credentials.
 */
export const firebaseConfig = Object.freeze({
    apiKey: "AIzaSyBnR2jsKMRX7yCOgZfuCdZigYxe45K1RMU",
    authDomain: "textspur.firebaseapp.com",
    databaseURL: "https://textspur-default-rtdb.asia-southeast1.firebasedatabase.app",
    projectId: "textspur",
    storageBucket: "textspur.firebasestorage.app",
    messagingSenderId: "698665746773",
    appId: "1:698665746773:web:0622cf241d3e3a1cd7afdc",
    measurementId: "G-2NYM3KM1GQ"
});

/**
 * Canonical Realtime Database paths shared with the Android application.
 * Do NOT alter or introduce alternative paths.
 */
export const DB_PATHS = Object.freeze({
    USERS: "users",
    CHATS: "chats",
    user: (uid) => `users/${uid}`,
    chat: (chatId) => `chats/${chatId}`,
    participants: (chatId) => `chats/${chatId}/participants`,
    unreadCount: (chatId, uid) => `chats/${chatId}/participants/${uid}/unreadCount`,
    messages: (chatId) => `chats/${chatId}/messages`,
    message: (chatId, messageId) => `chats/${chatId}/messages/${messageId}`
});

let cachedApp = null;
let cachedAuth = null;
let cachedDb = null;
let persistencePromise = null;

/**
 * Returns true only when placeholder values have been replaced with real credentials.
 * Prevents runtime initialization errors while placeholders remain unconfigured.
 */
export function isFirebaseConfigured() {
    const requiredKeys = ["apiKey", "authDomain", "databaseURL", "projectId", "appId"];
    return requiredKeys.every((key) => {
        const value = firebaseConfig[key];
        return typeof value === "string" && value.trim().length > 0 && !value.includes("YOUR_");
    });
}

/**
 * Ensures Firebase Authentication persists sessions locally across refreshes
 * and browser restarts (Firebase Auth remains the source of truth).
 */
export function ensureAuthPersistence() {
    const auth = getFirebaseAuth();
    if (!auth) {
        return Promise.resolve(false);
    }

    if (!persistencePromise) {
        persistencePromise = setPersistence(auth, browserLocalPersistence)
            .then(() => true)
            .catch((error) => {
                console.warn("[TextSpur Auth] Could not set local persistence:", error?.code || "unknown");
                return false;
            });
    }

    return persistencePromise;
}

/**
 * Initializes Firebase exactly once when real Web App credentials are present.
 * Returns null safely while placeholder values remain set.
 */
export function initFirebase() {
    if (!isFirebaseConfigured()) {
        return null;
    }

    if (!cachedApp) {
        cachedApp = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
        cachedAuth = getAuth(cachedApp);
        cachedDb = getDatabase(cachedApp);
        persistencePromise = setPersistence(cachedAuth, browserLocalPersistence)
            .then(() => true)
            .catch((error) => {
                console.warn("[TextSpur Auth] Could not set local persistence:", error?.code || "unknown");
                return false;
            });
    }

    return { app: cachedApp, auth: cachedAuth, db: cachedDb };
}

/**
 * Returns the shared Firebase Auth instance, or null if not configured yet.
 */
export function getFirebaseAuth() {
    if (!cachedAuth) {
        initFirebase();
    }
    return cachedAuth;
}

/**
 * Returns the shared Firebase Realtime Database instance, or null if not configured yet.
 */
export function getFirebaseDb() {
    if (!cachedDb) {
        initFirebase();
    }
    return cachedDb;
}
