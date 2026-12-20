/**
 * TextSpur – User Profile Preview Component (Phase 3)
 *
 * Displays another user's profile preview (name, username, optional email,
 * read-only online status) and handles starting or opening a 1-to-1 chat
 * using `getOrCreateChat`.
 */

import { getInitials } from "../utils/formatters.js";
import {
    openModal,
    closeModal,
    setAlert,
    clearAlert,
    setButtonLoading
} from "./ui.js";

const MODAL_ID = "user-profile-modal";

const VERIFIED_BADGE_SVG = `
<svg class="verified-icon" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
    <path d="M12 2a2.5 2.5 0 0 1 2.02 1.04l.66.91 1.11.12a2.5 2.5 0 0 1 2.2 2.2l.12 1.11.91.66a2.5 2.5 0 0 1 0 4.04l-.91.66-.12 1.11a2.5 2.5 0 0 1-2.2 2.2l-1.11.12-.66.91a2.5 2.5 0 0 1-4.04 0l-.66-.91-1.11-.12a2.5 2.5 0 0 1-2.2-2.2l-.12-1.11-.91-.66a2.5 2.5 0 0 1 0-4.04l.91-.66.12-1.11a2.5 2.5 0 0 1 2.2-2.2l1.11-.12.66-.91A2.5 2.5 0 0 1 12 2Zm-1.15 12.65 5.2-5.2-1.4-1.4-3.8 3.79-1.7-1.7-1.4 1.41 3.1 3.1Z"/>
</svg>`;

/**
 * Creates a controller for opening and interacting with the User Profile Preview modal.
 */
export function initUserProfilePreview({ onStartChat }) {
    const modal = document.getElementById(MODAL_ID);
    const avatarEl = document.getElementById("preview-profile-avatar");
    const nameEl = document.getElementById("preview-profile-name");
    const verifiedEl = document.getElementById("preview-profile-verified");
    const usernameEl = document.getElementById("preview-profile-username");
    const emailRowEl = document.getElementById("preview-profile-email-row");
    const emailEl = document.getElementById("preview-profile-email");
    const statusBadgeEl = document.getElementById("preview-profile-status");
    const alertEl = document.getElementById("preview-profile-alert");
    const startChatBtn = document.getElementById("preview-start-chat-btn");

    let activeUser = null;
    let isStarting = false;

    if (startChatBtn && !startChatBtn.dataset.bound) {
        startChatBtn.dataset.bound = "true";
        startChatBtn.addEventListener("click", async () => {
            if (!activeUser || isStarting || typeof onStartChat !== "function") return;

            isStarting = true;
            clearAlert(alertEl);
            setButtonLoading(startChatBtn, true, "Opening chat...");

            const result = await onStartChat(activeUser);

            isStarting = false;
            setButtonLoading(startChatBtn, false);

            if (!result?.ok) {
                setAlert(alertEl, result?.message || "Could not start this chat right now.", "error");
                return;
            }

            closeModal(MODAL_ID);
        });
    }

    return {
        open(user) {
            if (!modal || !user) return;
            activeUser = user;
            isStarting = false;

            clearAlert(alertEl);
            setButtonLoading(startChatBtn, false);

            const displayName = user.name || "TextSpur User";
            const isOnline = Boolean(user.isOnline);

            if (avatarEl) {
                avatarEl.className = "avatar avatar--lg avatar--solid";
                avatarEl.textContent = getInitials(displayName);
                if (isOnline) {
                    const dot = document.createElement("span");
                    dot.className = "avatar__status";
                    dot.setAttribute("aria-hidden", "true");
                    avatarEl.appendChild(dot);
                }
            }

            if (nameEl) nameEl.textContent = displayName;
            if (verifiedEl) verifiedEl.innerHTML = user.verified ? VERIFIED_BADGE_SVG : "";
            if (usernameEl) usernameEl.textContent = user.username ? `@${user.username}` : "No username";

            if (emailRowEl && emailEl) {
                if (user.email) {
                    emailEl.textContent = user.email;
                    emailRowEl.classList.remove("hidden");
                } else {
                    emailRowEl.classList.add("hidden");
                }
            }

            if (statusBadgeEl) {
                statusBadgeEl.textContent = isOnline ? "Online" : "Offline";
                statusBadgeEl.className = `badge ${isOnline ? "badge--online" : "badge--neutral"}`;
            }

            openModal(MODAL_ID);
        },
        close() {
            closeModal(MODAL_ID);
            activeUser = null;
        }
    };
}
