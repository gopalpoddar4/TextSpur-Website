/**
 * TextSpur – Shared Application Bootstrapper (Phase 3)
 *
 * Manages theme, modals, password toggles, Phase 2 Firebase Authentication
 * (Login, Signup, Session Gate, Missing-Profile Recovery, Logout), and
 * Phase 3 Home Screen (Sidebar, Real-Time Chat List, Username Search,
 * User Profile Preview, and Atomic New Chat Creation).
 *
 * Messaging (bubbles, composer, sending, read receipts) belongs to Phase 4.
 * Presence management (`isOnline`, `activeChatId`) belongs to Phase 5.
 */

import { initTheme } from "./theme.js";
import { navigateTo } from "./router.js";
import { isFirebaseConfigured } from "../firebase/firebase-config.js";
import {
    loginWithEmail,
    createAuthAccount,
    logout,
    onAuthChanged,
    waitForAuthReady,
    getCurrentUser
} from "../services/auth-service.js";
import {
    isUsernameAvailable,
    getUserProfile,
    createUserProfile,
    savePendingProfile,
    getPendingProfile,
    clearPendingProfile
} from "../services/user-service.js";
import {
    getOrCreateChat,
    subscribeToUserChats
} from "../services/chat-service.js";
import {
    validateLoginForm,
    validateSignupForm,
    validateProfileCompletionForm
} from "../utils/validators.js";
import { getInitials } from "../utils/formatters.js";
import {
    initModals,
    openModal,
    closeModal,
    setAlert,
    clearAlert,
    setButtonLoading,
    showToast
} from "../components/ui.js";
import {
    populateCurrentUserSidebar,
    initSidebarControls
} from "../components/sidebar.js";
import {
    renderChatListLoading,
    renderChatListError,
    renderChatList
} from "../components/chat-list.js";
import { initUserSearch } from "../components/user-search.js";
import { initUserProfilePreview } from "../components/user-profile.js";

const VERIFIED_BADGE_SVG = `
<svg class="verified-icon" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
    <path d="M12 2a2.5 2.5 0 0 1 2.02 1.04l.66.91 1.11.12a2.5 2.5 0 0 1 2.2 2.2l.12 1.11.91.66a2.5 2.5 0 0 1 0 4.04l-.91.66-.12 1.11a2.5 2.5 0 0 1-2.2 2.2l-1.11.12-.66.91a2.5 2.5 0 0 1-4.04 0l-.66-.91-1.11-.12a2.5 2.5 0 0 1-2.2-2.2l-.12-1.11-.91-.66a2.5 2.5 0 0 1 0-4.04l.91-.66.12-1.11a2.5 2.5 0 0 1 2.2-2.2l1.11-.12.66-.91A2.5 2.5 0 0 1 12 2Zm-1.15 12.65 5.2-5.2-1.4-1.4-3.8 3.79-1.7-1.7-1.4 1.41 3.1 3.1Z"/>
</svg>`;

const CONFIG_WARNING_MSG =
    "Firebase Web App credentials are still placeholders. Update js/firebase/firebase-config.js with your project's Web config to enable live authentication.";

let activeWorkspaceCleanup = null;

/**
 * Helper to show or clear a field-level validation error.
 */
function setFieldError(inputId, errorId, message = "") {
    const input = document.getElementById(inputId);
    const errorEl = document.getElementById(errorId);
    const hasError = Boolean(message);

    if (input) {
        input.classList.toggle("is-invalid", hasError);
        input.setAttribute("aria-invalid", String(hasError));
    }

    if (errorEl) {
        errorEl.textContent = message;
        errorEl.classList.toggle("hidden", !hasError);
    }
}

/**
 * Clears all field errors for a given mapping of `{ fieldKey: [inputId, errorId] }`.
 */
function clearFieldErrors(fieldMap) {
    Object.values(fieldMap).forEach(([inputId, errorId]) => {
        setFieldError(inputId, errorId, "");
    });
}

/**
 * Wires password visibility toggle buttons inside input wrappers.
 */
function initPasswordToggles() {
    document.querySelectorAll("[data-password-toggle]").forEach((button) => {
        const targetId = button.getAttribute("data-password-toggle");
        const input = document.getElementById(targetId);
        if (!input) return;

        button.addEventListener("click", () => {
            const isHidden = input.type === "password";
            input.type = isHidden ? "text" : "password";
            button.setAttribute("aria-label", isHidden ? "Hide password" : "Show password");
            button.setAttribute("aria-pressed", String(isHidden));

            const eyeOpen = button.querySelector("[data-eye-open]");
            const eyeClosed = button.querySelector("[data-eye-closed]");
            if (eyeOpen && eyeClosed) {
                eyeOpen.classList.toggle("hidden", isHidden);
                eyeClosed.classList.toggle("hidden", !isHidden);
            }
        });
    });
}

/**
 * Detaches all active Phase 3 Firebase listeners and UI handlers.
 */
function teardownWorkspace() {
    if (typeof activeWorkspaceCleanup === "function") {
        activeWorkspaceCleanup();
        activeWorkspaceCleanup = null;
    }
}

/**
 * Wires global logout buttons across app, signup recovery, and auth gate screens.
 */
function initLogoutButtons() {
    document.querySelectorAll("[data-logout-btn]").forEach((button) => {
        button.addEventListener("click", async () => {
            setButtonLoading(button, true, "Logging out...");
            teardownWorkspace();
            const result = await logout();
            if (!result.ok) {
                setButtonLoading(button, false);
                showToast(result.message);
                return;
            }
            clearPendingProfile();
            navigateTo("LOGIN");
        });
    });
}

/**
 * Attempts to recover a missing profile automatically if pending non-sensitive
 * metadata exists for the exact signed-in UID (e.g., after partial signup failure).
 */
async function attemptPendingProfileRecovery(user) {
    const pending = getPendingProfile(user?.uid);
    if (!pending || !pending.name || !pending.username) {
        return { recovered: false, attempted: false };
    }

    const availability = await isUsernameAvailable(pending.username, { excludeUid: user.uid });
    if (!availability.ok) {
        return { recovered: false, attempted: true, message: availability.message };
    }
    if (!availability.available) {
        return {
            recovered: false,
            attempted: true,
            message: `The username @${pending.username} is no longer available. Please choose another username.`
        };
    }

    const created = await createUserProfile({
        uid: user.uid,
        name: pending.name,
        email: user.email || pending.email,
        username: pending.username
    });

    if (!created.ok) {
        return { recovered: false, attempted: true, message: created.message };
    }

    clearPendingProfile();
    return { recovered: true, attempted: true, profile: created.profile };
}

/**
 * Initializes the Login page (`pages/login.html`).
 */
function initLoginPage() {
    const form = document.getElementById("login-form");
    if (!form) return;

    const alertBox = document.getElementById("login-alert");
    const submitBtn = document.getElementById("login-submit-btn");
    const fieldMap = {
        email: ["login-email", "login-email-error"],
        password: ["login-password", "login-password-error"]
    };

    if (!isFirebaseConfigured()) {
        setAlert(alertBox, CONFIG_WARNING_MSG, "info");
    }

    let isSubmitting = false;

    if (isFirebaseConfigured()) {
        waitForAuthReady().then((user) => {
            if (user && !isSubmitting) {
                navigateTo("APP");
            }
        });
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isSubmitting) return;

        clearFieldErrors(fieldMap);
        clearAlert(alertBox);

        const validation = validateLoginForm({
            email: document.getElementById("login-email")?.value || "",
            password: document.getElementById("login-password")?.value || ""
        });

        if (!validation.valid) {
            Object.entries(validation.errors).forEach(([key, msg]) => {
                const [inputId, errorId] = fieldMap[key];
                setFieldError(inputId, errorId, msg);
            });
            return;
        }

        if (!isFirebaseConfigured()) {
            setAlert(alertBox, CONFIG_WARNING_MSG, "info");
            return;
        }

        isSubmitting = true;
        setButtonLoading(submitBtn, true, "Logging in...");

        const authResult = await loginWithEmail(validation.sanitized.email, validation.sanitized.password);
        if (!authResult.ok) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setAlert(alertBox, authResult.message, "error");
            return;
        }

        const profileResult = await getUserProfile(authResult.user.uid);
        if (profileResult.ok && !profileResult.exists) {
            await attemptPendingProfileRecovery(authResult.user);
        }

        setAlert(alertBox, "Login successful! Redirecting to TextSpur...", "success");
        navigateTo("APP");
    });
}

/**
 * Displays the partial-signup recovery panel inside `pages/signup.html`.
 */
function showSignupRecoveryPanel({ user, pending, message }) {
    const form = document.getElementById("signup-form");
    const panel = document.getElementById("signup-recovery-panel");
    const alertBox = document.getElementById("signup-recovery-alert");
    const nameEl = document.getElementById("signup-recovery-name");
    const usernameEl = document.getElementById("signup-recovery-username");
    const emailEl = document.getElementById("signup-recovery-email");
    const retryBtn = document.getElementById("signup-retry-profile-btn");

    if (form) form.classList.add("hidden");
    if (panel) panel.classList.remove("hidden");

    if (nameEl) nameEl.textContent = pending.name || "-";
    if (usernameEl) usernameEl.textContent = pending.username ? `@${pending.username}` : "-";
    if (emailEl) emailEl.textContent = user.email || pending.email || "-";

    setAlert(
        alertBox,
        message || "Your account was created, but profile setup could not be completed. Click retry to finish without creating a new account.",
        "error"
    );

    if (retryBtn && !retryBtn.dataset.bound) {
        retryBtn.dataset.bound = "true";
        let isRetrying = false;

        retryBtn.addEventListener("click", async () => {
            if (isRetrying) return;
            isRetrying = true;
            setButtonLoading(retryBtn, true, "Retrying...");

            const activeUser = getCurrentUser() || user;
            const currentPending = getPendingProfile(activeUser.uid) || pending;

            const existing = await getUserProfile(activeUser.uid);
            if (existing.ok && existing.exists) {
                clearPendingProfile();
                setAlert(alertBox, "Profile found! Redirecting to TextSpur...", "success");
                navigateTo("APP");
                return;
            }

            const availability = await isUsernameAvailable(currentPending.username, { excludeUid: activeUser.uid });
            if (!availability.ok) {
                isRetrying = false;
                setButtonLoading(retryBtn, false);
                setAlert(alertBox, availability.message, "error");
                return;
            }
            if (!availability.available) {
                isRetrying = false;
                setButtonLoading(retryBtn, false);
                setAlert(
                    alertBox,
                    `The username @${currentPending.username} is already taken. Log in or continue to choose a different username.`,
                    "error"
                );
                return;
            }

            const createResult = await createUserProfile({
                uid: activeUser.uid,
                name: currentPending.name,
                email: activeUser.email || currentPending.email,
                username: currentPending.username
            });

            if (!createResult.ok) {
                isRetrying = false;
                setButtonLoading(retryBtn, false);
                setAlert(alertBox, createResult.message, "error");
                return;
            }

            clearPendingProfile();
            setAlert(alertBox, "Profile setup complete! Redirecting...", "success");
            navigateTo("APP");
        });
    }
}

/**
 * Initializes the Signup page (`pages/signup.html`).
 */
function initSignupPage() {
    const form = document.getElementById("signup-form");
    if (!form) return;

    const alertBox = document.getElementById("signup-alert");
    const submitBtn = document.getElementById("signup-submit-btn");
    const fieldMap = {
        name: ["signup-name", "signup-name-error"],
        username: ["signup-username", "signup-username-error"],
        email: ["signup-email", "signup-email-error"],
        password: ["signup-password", "signup-password-error"],
        confirmPassword: ["signup-confirm-password", "signup-confirm-password-error"]
    };

    if (!isFirebaseConfigured()) {
        setAlert(alertBox, CONFIG_WARNING_MSG, "info");
    }

    let isSubmitting = false;
    let inRecoveryMode = false;

    if (isFirebaseConfigured()) {
        waitForAuthReady().then((user) => {
            if (!user || isSubmitting || inRecoveryMode) return;
            const pending = getPendingProfile(user.uid);
            if (pending) {
                inRecoveryMode = true;
                showSignupRecoveryPanel({
                    user,
                    pending,
                    message: "Your previous signup created an account, but profile setup did not finish. Please retry below."
                });
            } else {
                navigateTo("APP");
            }
        });
    }

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isSubmitting) return;

        clearFieldErrors(fieldMap);
        clearAlert(alertBox);

        const validation = validateSignupForm({
            name: document.getElementById("signup-name")?.value || "",
            username: document.getElementById("signup-username")?.value || "",
            email: document.getElementById("signup-email")?.value || "",
            password: document.getElementById("signup-password")?.value || "",
            confirmPassword: document.getElementById("signup-confirm-password")?.value || ""
        });

        if (!validation.valid) {
            Object.entries(validation.errors).forEach(([key, msg]) => {
                const [inputId, errorId] = fieldMap[key];
                setFieldError(inputId, errorId, msg);
            });
            return;
        }

        if (!isFirebaseConfigured()) {
            setAlert(alertBox, CONFIG_WARNING_MSG, "info");
            return;
        }

        const { name, username, email, password } = validation.sanitized;

        isSubmitting = true;
        setButtonLoading(submitBtn, true, "Checking username...");

        const availability = await isUsernameAvailable(username);
        if (!availability.ok) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setAlert(alertBox, availability.message, "error");
            return;
        }

        if (!availability.available) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setFieldError("signup-username", "signup-username-error", "This username is already taken. Please choose another.");
            return;
        }

        setButtonLoading(submitBtn, true, "Creating account...");
        const authResult = await createAuthAccount(email, password);
        if (!authResult.ok) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setAlert(alertBox, authResult.message, "error");
            return;
        }

        const newUser = authResult.user;

        setButtonLoading(submitBtn, true, "Setting up profile...");
        const profileResult = await createUserProfile({
            uid: newUser.uid,
            name,
            email: newUser.email || email,
            username
        });

        if (!profileResult.ok) {
            const pending = { uid: newUser.uid, name, username, email: newUser.email || email };
            savePendingProfile(pending);
            inRecoveryMode = true;
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            showSignupRecoveryPanel({
                user: newUser,
                pending,
                message: `Your account was created, but saving your profile failed: ${profileResult.message}`
            });
            return;
        }

        clearPendingProfile();
        setAlert(alertBox, "Account created successfully! Redirecting to TextSpur...", "success");
        navigateTo("APP");
    });
}

/**
 * Switches which view is visible inside `#auth-gate` on `pages/app.html`.
 */
function showGateView(activeViewId) {
    const gate = document.getElementById("auth-gate");
    const shell = document.getElementById("chat-shell");
    if (!gate || !shell) return;

    shell.classList.add("hidden");
    gate.classList.remove("hidden");

    ["auth-gate-loading", "auth-gate-config", "auth-gate-error", "profile-recovery-panel"].forEach((id) => {
        const el = document.getElementById(id);
        if (el) el.classList.toggle("hidden", id !== activeViewId);
    });
}

/**
 * Initializes the Phase 3 Home Screen workspace after authentication and
 * profile verification succeed. Returns a cleanup function that detaches
 * all real-time listeners and DOM event handlers.
 */
function initHomeWorkspace(user) {
    teardownWorkspace();

    const shell = document.getElementById("chat-shell");
    const chatListContainer = document.getElementById("conversation-list");
    const chatRoomEl = document.getElementById("chat-room");
    const emptyStateEl = document.getElementById("chat-empty-state");
    const backBtn = document.getElementById("chat-back-btn");
    const closeChatBtn = document.getElementById("close-chat-btn");
    const headerProfileBtn = document.getElementById("active-chat-profile-btn");
    const cardProfileBtn = document.getElementById("active-chat-card-profile-btn");
    const userSearchInput = document.getElementById("user-search-input");
    const userSearchResults = document.getElementById("user-search-results");

    let chats = [];
    let activeChatId = null;
    let activeParticipant = null;
    let unsubscribeChats = null;

    const renderActiveChatPanel = (chatId, participant) => {
        if (!chatRoomEl || !emptyStateEl) return;

        if (!chatId) {
            chatRoomEl.classList.add("hidden");
            emptyStateEl.classList.remove("hidden");
            return;
        }

        const displayName = participant?.name || "TextSpur User";
        const usernameText = participant?.username ? `@${participant.username}` : "No username";
        const isOnline = Boolean(participant?.isOnline);
        const isVerified = Boolean(participant?.verified);
        const initials = getInitials(displayName);

        const updateAvatar = (el, classes) => {
            if (!el) return;
            el.className = classes;
            el.textContent = initials;
            if (isOnline) {
                const dot = document.createElement("span");
                dot.className = "avatar__status";
                dot.setAttribute("aria-hidden", "true");
                el.appendChild(dot);
            }
        };

        updateAvatar(document.getElementById("active-chat-avatar"), "avatar");
        updateAvatar(document.getElementById("active-chat-card-avatar"), "avatar avatar--lg avatar--solid");

        const nameEl = document.getElementById("active-chat-name");
        const verifiedEl = document.getElementById("active-chat-verified");
        const statusEl = document.getElementById("active-chat-status");
        const cardNameEl = document.getElementById("active-chat-card-name");
        const cardHandleEl = document.getElementById("active-chat-card-handle");
        const cardStatusEl = document.getElementById("active-chat-card-status");
        const chatIdCodeEl = document.getElementById("active-chat-id-code");

        if (nameEl) nameEl.textContent = displayName;
        if (verifiedEl) verifiedEl.innerHTML = isVerified ? VERIFIED_BADGE_SVG : "";
        if (statusEl) {
            statusEl.textContent = `${isOnline ? "Online" : "Offline"} · ${usernameText}`;
            statusEl.classList.toggle("chat-header__status--online", isOnline);
        }
        if (cardNameEl) cardNameEl.textContent = displayName;
        if (cardHandleEl) cardHandleEl.textContent = usernameText;
        if (cardStatusEl) {
            cardStatusEl.textContent = isOnline ? "Online" : "Offline";
            cardStatusEl.className = `badge ${isOnline ? "badge--online" : "badge--neutral"}`;
        }
        if (chatIdCodeEl) chatIdCodeEl.textContent = chatId;

        emptyStateEl.classList.add("hidden");
        chatRoomEl.classList.remove("hidden");
    };

    const openNewChatModal = () => {
        openModal("new-chat-modal");
    };

    const refreshList = () => {
        const filterState = sidebarController.getState();
        renderChatList(chatListContainer, {
            chats,
            activeChatId,
            filter: filterState.filter,
            searchQuery: filterState.searchQuery,
            onSelectChat: (chat) => {
                activeChatId = chat.chatId;
                activeParticipant = chat.participant;
                renderActiveChatPanel(activeChatId, activeParticipant);
                refreshList();
                if (shell) shell.setAttribute("data-mobile-view", "chat");
            },
            onStartNewChat: openNewChatModal
        });
    };

    const sidebarController = initSidebarControls({
        onFilterChange: () => {
            refreshList();
        }
    });

    const profilePreview = initUserProfilePreview({
        onStartChat: async (selectedUser) => {
            const result = await getOrCreateChat(user.uid, selectedUser.uid);
            if (!result.ok) {
                return result;
            }

            activeChatId = result.chatId;
            activeParticipant = selectedUser;
            userSearchController.reset();
            renderActiveChatPanel(activeChatId, activeParticipant);
            refreshList();
            if (shell) shell.setAttribute("data-mobile-view", "chat");

            showToast(result.created ? "New chat created." : "Opened existing conversation.");
            return { ok: true };
        }
    });

    const userSearchController = initUserSearch({
        inputEl: userSearchInput,
        resultsEl: userSearchResults,
        getCurrentUid: () => user.uid,
        onSelectUser: (selectedUser) => {
            closeModal("new-chat-modal");
            profilePreview.open(selectedUser);
        }
    });

    const handleBack = () => {
        if (shell) shell.setAttribute("data-mobile-view", "list");
    };

    const handleCloseChat = () => {
        activeChatId = null;
        activeParticipant = null;
        renderActiveChatPanel(null, null);
        refreshList();
        if (shell) shell.setAttribute("data-mobile-view", "list");
    };

    const handleOpenActiveProfile = () => {
        if (!activeParticipant) {
            showToast("Participant profile is unavailable right now.");
            return;
        }
        profilePreview.open(activeParticipant);
    };

    if (backBtn) backBtn.addEventListener("click", handleBack);
    if (closeChatBtn) closeChatBtn.addEventListener("click", handleCloseChat);
    if (headerProfileBtn) headerProfileBtn.addEventListener("click", handleOpenActiveProfile);
    if (cardProfileBtn) cardProfileBtn.addEventListener("click", handleOpenActiveProfile);

    const startChatSubscription = () => {
        if (typeof unsubscribeChats === "function") {
            unsubscribeChats();
            unsubscribeChats = null;
        }

        renderChatListLoading(chatListContainer);

        unsubscribeChats = subscribeToUserChats(user.uid, {
            onChats: (updatedChats) => {
                chats = updatedChats;

                // Keep active chat participant metadata live (name, username, isOnline)
                if (activeChatId) {
                    const liveMatch = chats.find((c) => c.chatId === activeChatId);
                    if (liveMatch && liveMatch.participant) {
                        activeParticipant = liveMatch.participant;
                        renderActiveChatPanel(activeChatId, activeParticipant);
                    }
                }

                refreshList();
            },
            onError: (message) => {
                renderChatListError(chatListContainer, message, startChatSubscription);
            }
        });
    };

    // Start in clean Welcome / List state
    renderActiveChatPanel(null, null);
    if (shell) shell.setAttribute("data-mobile-view", "list");
    startChatSubscription();

    activeWorkspaceCleanup = () => {
        if (typeof unsubscribeChats === "function") {
            unsubscribeChats();
            unsubscribeChats = null;
        }
        sidebarController.destroy();
        userSearchController.destroy();
        if (backBtn) backBtn.removeEventListener("click", handleBack);
        if (closeChatBtn) closeChatBtn.removeEventListener("click", handleCloseChat);
        if (headerProfileBtn) headerProfileBtn.removeEventListener("click", handleOpenActiveProfile);
        if (cardProfileBtn) cardProfileBtn.removeEventListener("click", handleOpenActiveProfile);
    };
}

/**
 * Reveals the authenticated workspace shell and launches Phase 3 listeners.
 */
function showAuthenticatedApp(user, profile) {
    const gate = document.getElementById("auth-gate");
    const shell = document.getElementById("chat-shell");

    populateCurrentUserSidebar(user, profile);

    if (gate) gate.classList.add("hidden");
    if (shell) shell.classList.remove("hidden");

    initHomeWorkspace(user);
}

/**
 * Binds the missing-profile recovery form inside `pages/app.html`.
 */
function initProfileRecoveryForm(user, prefillMessage = "") {
    const form = document.getElementById("profile-recovery-form");
    const alertBox = document.getElementById("recovery-alert");
    const emailEl = document.getElementById("recovery-email");
    const nameInput = document.getElementById("recovery-name");
    const usernameInput = document.getElementById("recovery-username");
    const submitBtn = document.getElementById("recovery-submit-btn");

    const pending = getPendingProfile(user.uid);
    if (emailEl) emailEl.textContent = user.email || "-";
    if (nameInput && pending?.name && !nameInput.value) nameInput.value = pending.name;
    if (usernameInput && pending?.username && !usernameInput.value) usernameInput.value = pending.username;

    if (prefillMessage) {
        setAlert(alertBox, prefillMessage, "error");
    } else {
        clearAlert(alertBox);
    }

    showGateView("profile-recovery-panel");

    if (!form || form.dataset.bound) return;
    form.dataset.bound = "true";

    const fieldMap = {
        name: ["recovery-name", "recovery-name-error"],
        username: ["recovery-username", "recovery-username-error"]
    };

    let isSubmitting = false;

    form.addEventListener("submit", async (event) => {
        event.preventDefault();
        if (isSubmitting) return;

        clearFieldErrors(fieldMap);
        clearAlert(alertBox);

        const validation = validateProfileCompletionForm({
            name: nameInput?.value || "",
            username: usernameInput?.value || ""
        });

        if (!validation.valid) {
            Object.entries(validation.errors).forEach(([key, msg]) => {
                const [inputId, errorId] = fieldMap[key];
                setFieldError(inputId, errorId, msg);
            });
            return;
        }

        const activeUser = getCurrentUser() || user;
        const { name, username } = validation.sanitized;

        isSubmitting = true;
        setButtonLoading(submitBtn, true, "Saving profile...");

        const availability = await isUsernameAvailable(username, { excludeUid: activeUser.uid });
        if (!availability.ok) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setAlert(alertBox, availability.message, "error");
            return;
        }

        if (!availability.available) {
            isSubmitting = false;
            setButtonLoading(submitBtn, false);
            setFieldError("recovery-username", "recovery-username-error", "This username is already taken.");
            return;
        }

        const created = await createUserProfile({
            uid: activeUser.uid,
            name,
            email: activeUser.email || "",
            username
        });

        isSubmitting = false;
        setButtonLoading(submitBtn, false);

        if (!created.ok) {
            savePendingProfile({ uid: activeUser.uid, name, username, email: activeUser.email || "" });
            setAlert(alertBox, created.message, "error");
            return;
        }

        clearPendingProfile();
        showToast("Profile saved!");
        showAuthenticatedApp(activeUser, created.profile);
    });
}

/**
 * Loads and verifies `users/{uid}` for the authenticated user on `pages/app.html`.
 */
async function loadAuthenticatedSession(user) {
    showGateView("auth-gate-loading");

    const profileResult = await getUserProfile(user.uid);
    if (!profileResult.ok) {
        const errorAlert = document.getElementById("gate-error-alert");
        setAlert(errorAlert, profileResult.message, "error");
        showGateView("auth-gate-error");
        return;
    }

    if (profileResult.exists) {
        clearPendingProfile();
        showAuthenticatedApp(user, profileResult.profile);
        return;
    }

    const recovery = await attemptPendingProfileRecovery(user);
    if (recovery.recovered) {
        showToast("Profile setup completed!");
        showAuthenticatedApp(user, recovery.profile);
        return;
    }

    initProfileRecoveryForm(user, recovery.attempted ? recovery.message : "");
}

/**
 * Protects `pages/app.html` using Firebase Auth state as the source of truth.
 */
function initProtectedAppGate() {
    const gate = document.getElementById("auth-gate");
    if (!gate) return;

    if (!isFirebaseConfigured()) {
        showGateView("auth-gate-config");
        return;
    }

    const retryLoadBtn = document.getElementById("gate-retry-load-btn");
    if (retryLoadBtn) {
        retryLoadBtn.addEventListener("click", () => {
            const activeUser = getCurrentUser();
            if (activeUser) {
                loadAuthenticatedSession(activeUser);
            } else {
                navigateTo("LOGIN");
            }
        });
    }

    let activeUid = null;

    onAuthChanged((user) => {
        if (!user) {
            activeUid = null;
            teardownWorkspace();
            navigateTo("LOGIN");
            return;
        }

        if (activeUid === user.uid) return;
        activeUid = user.uid;
        loadAuthenticatedSession(user);
    });

    window.addEventListener("beforeunload", teardownWorkspace);
}

/**
 * On `index.html`, restores authenticated users directly into the app workspace.
 */
function initLandingRedirect() {
    const isLanding = Boolean(document.querySelector(".hero"));
    if (!isLanding || !isFirebaseConfigured()) return;

    waitForAuthReady().then((user) => {
        if (user) {
            navigateTo("APP");
        }
    });
}

/**
 * Bootstraps shared UI, Phase 2 auth, and Phase 3 home workspace behavior.
 */
function bootstrap() {
    initTheme();
    initModals();
    initPasswordToggles();
    initLogoutButtons();
    initLandingRedirect();
    initLoginPage();
    initSignupPage();
    initProtectedAppGate();

    document.querySelectorAll("[data-preview-toast]").forEach((el) => {
        el.addEventListener("click", (event) => {
            event.preventDefault();
            const msg = el.getAttribute("data-preview-toast") || "Coming in an upcoming phase.";
            showToast(msg);
        });
    });
}

if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bootstrap);
} else {
    bootstrap();
}
