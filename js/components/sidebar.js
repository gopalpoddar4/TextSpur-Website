/**
 * TextSpur – Sidebar Controller (Phase 3)
 *
 * Manages sidebar search filtering over loaded chats, filter chips
 * (All / Unread / Online), and authenticated user profile display.
 */

import { getInitials } from "../utils/formatters.js";

/**
 * Populates the authenticated user's profile info in the sidebar footer
 * and Profile & Settings modal.
 */
export function populateCurrentUserSidebar(user, profile) {
    const displayName = profile?.name || user?.email || "TextSpur User";
    const usernameText = profile?.username ? `@${profile.username}` : "No username";
    const emailText = profile?.email || user?.email || "";
    const initials = getInitials(displayName);

    const setText = (id, text) => {
        const el = document.getElementById(id);
        if (el) el.textContent = text;
    };

    setText("sidebar-user-avatar", initials);
    setText("sidebar-user-name", displayName);
    setText("sidebar-user-handle", usernameText);
    setText("modal-user-avatar", initials);
    setText("modal-user-name", displayName);
    setText("modal-user-handle", emailText ? `${usernameText} · ${emailText}` : usernameText);
    setText("modal-auth-status", `Signed in as ${emailText || user?.uid || ""}`);
}

/**
 * Wires sidebar chat-list search input and filter chips.
 */
export function initSidebarControls({ onFilterChange }) {
    const searchInput = document.getElementById("conversation-search");
    const chips = Array.from(document.querySelectorAll("[data-filter]"));

    let state = {
        filter: "all",
        searchQuery: ""
    };

    const emit = () => {
        if (typeof onFilterChange === "function") {
            onFilterChange({ ...state });
        }
    };

    const handleSearch = () => {
        state.searchQuery = searchInput?.value || "";
        emit();
    };

    const chipHandlers = [];
    chips.forEach((chip) => {
        const handler = () => {
            state.filter = chip.getAttribute("data-filter") || "all";
            chips.forEach((c) => c.classList.toggle("is-active", c === chip));
            emit();
        };
        chip.addEventListener("click", handler);
        chipHandlers.push([chip, handler]);
    });

    if (searchInput) {
        searchInput.addEventListener("input", handleSearch);
    }

    return {
        getState() {
            return { ...state };
        },
        reset() {
            state = { filter: "all", searchQuery: "" };
            if (searchInput) searchInput.value = "";
            chips.forEach((c) => {
                c.classList.toggle("is-active", c.getAttribute("data-filter") === "all");
            });
            emit();
        },
        destroy() {
            if (searchInput) {
                searchInput.removeEventListener("input", handleSearch);
            }
            chipHandlers.forEach(([chip, handler]) => {
                chip.removeEventListener("click", handler);
            });
        }
    };
}
