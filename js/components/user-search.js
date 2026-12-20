/**
 * TextSpur – User Search Component (Phase 3)
 *
 * Debounced case-insensitive username prefix search inside the New Chat modal.
 * Queries `/users` via `searchUsersByUsername` (never downloads all users),
 * ignores stale responses, excludes the current user, and opens the profile
 * preview when a result is selected.
 */

import { searchUsersByUsername } from "../services/user-service.js";
import { getInitials, normalizeUsername } from "../utils/formatters.js";
import { escapeHtml } from "./ui.js";

const SEARCH_DEBOUNCE_MS = 300;

const VERIFIED_BADGE_SVG = `
<svg class="verified-icon" viewBox="0 0 24 24" fill="currentColor" aria-label="Verified">
    <path d="M12 2a2.5 2.5 0 0 1 2.02 1.04l.66.91 1.11.12a2.5 2.5 0 0 1 2.2 2.2l.12 1.11.91.66a2.5 2.5 0 0 1 0 4.04l-.91.66-.12 1.11a2.5 2.5 0 0 1-2.2 2.2l-1.11.12-.66.91a2.5 2.5 0 0 1-4.04 0l-.66-.91-1.11-.12a2.5 2.5 0 0 1-2.2-2.2l-.12-1.11-.91-.66a2.5 2.5 0 0 1 0-4.04l.91-.66.12-1.11a2.5 2.5 0 0 1 2.2-2.2l1.11-.12.66-.91A2.5 2.5 0 0 1 12 2Zm-1.15 12.65 5.2-5.2-1.4-1.4-3.8 3.79-1.7-1.7-1.4 1.41 3.1 3.1Z"/>
</svg>`;

/**
 * Wires the New Chat username search input and results list.
 * Returns a controller with `reset()` and `destroy()` methods.
 */
export function initUserSearch({ inputEl, resultsEl, getCurrentUid, onSelectUser }) {
    if (!inputEl || !resultsEl) {
        return { reset: () => {}, destroy: () => {} };
    }

    let debounceTimer = null;
    let requestSeq = 0;

    const renderHint = (message = "Type a username to find people on TextSpur.") => {
        resultsEl.innerHTML = `<div class="search-state">${escapeHtml(message)}</div>`;
    };

    const renderLoading = () => {
        resultsEl.innerHTML = `
            <div class="search-state" role="status" aria-live="polite">
                <span class="spinner" aria-hidden="true"></span>
                <span>Searching usernames...</span>
            </div>
        `;
    };

    const renderError = (message) => {
        resultsEl.innerHTML = `
            <div class="alert alert--error" role="alert">
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                    <circle cx="12" cy="12" r="10"></circle>
                    <path d="M12 8v4"></path>
                    <path d="M12 16h.01"></path>
                </svg>
                <span>${escapeHtml(message)}</span>
            </div>
        `;
    };

    const renderResults = (users) => {
        if (!users.length) {
            renderHint("No users found.");
            return;
        }

        resultsEl.innerHTML = users.map((user) => `
            <button
                class="search-result-item"
                type="button"
                data-search-uid="${escapeHtml(user.uid)}"
            >
                <div class="avatar avatar--sm">
                    ${escapeHtml(getInitials(user.name))}
                    ${user.isOnline ? '<span class="avatar__status" aria-hidden="true" title="Online"></span>' : ""}
                </div>
                <div class="search-result-item__body">
                    <div class="conversation-item__name-wrap">
                        <span class="conversation-item__name">${escapeHtml(user.name)}</span>
                        ${user.verified ? VERIFIED_BADGE_SVG : ""}
                    </div>
                    <span class="search-result-item__meta">
                        @${escapeHtml(user.username)} · ${user.isOnline ? "Online" : "Offline"}
                    </span>
                </div>
                <span class="search-result-item__action">View</span>
            </button>
        `).join("");

        resultsEl.querySelectorAll("[data-search-uid]").forEach((button) => {
            button.addEventListener("click", () => {
                const uid = button.getAttribute("data-search-uid");
                const selected = users.find((u) => u.uid === uid);
                if (selected && typeof onSelectUser === "function") {
                    onSelectUser(selected);
                }
            });
        });
    };

    const runSearch = async (rawValue) => {
        const term = normalizeUsername(rawValue);
        const currentSeq = ++requestSeq;

        if (!term) {
            renderHint();
            return;
        }

        renderLoading();

        const currentUid = typeof getCurrentUid === "function" ? getCurrentUid() : null;
        const result = await searchUsersByUsername(term, currentUid);

        // Ignore stale response if the query has changed since this request fired
        if (currentSeq !== requestSeq) {
            return;
        }

        if (!result.ok) {
            renderError(result.message);
            return;
        }

        renderResults(result.users);
    };

    const handleInput = () => {
        window.clearTimeout(debounceTimer);
        resultsEl.innerHTML = "";

        const term = normalizeUsername(inputEl.value);
        if (!term) {
            requestSeq += 1;
            renderHint();
            return;
        }

        renderLoading();
        debounceTimer = window.setTimeout(() => {
            runSearch(inputEl.value);
        }, SEARCH_DEBOUNCE_MS);
    };

    inputEl.addEventListener("input", handleInput);
    renderHint();

    return {
        search(value = "") {
            window.clearTimeout(debounceTimer);
            inputEl.value = value;
            runSearch(value);
        },
        reset() {
            window.clearTimeout(debounceTimer);
            requestSeq += 1;
            inputEl.value = "";
            renderHint();
        },
        destroy() {
            window.clearTimeout(debounceTimer);
            requestSeq += 1;
            inputEl.removeEventListener("input", handleInput);
        }
    };
}
