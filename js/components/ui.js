/**
 * TextSpur – Reusable UI Helper Utilities
 * Handles escaping, alerts, toasts, loading states, and accessible modal toggles.
 */

let toastTimer = null;

/**
 * Safely escapes text before inserting into HTML contexts.
 */
export function escapeHtml(value = "") {
    const map = {
        "&": "&amp;",
        "<": "&lt;",
        ">": "&gt;",
        '"': "&quot;",
        "'": "&#39;"
    };
    return String(value).replace(/[&<>"']/g, (char) => map[char]);
}

/**
 * Displays a brief floating toast message at the bottom of the screen.
 */
export function showToast(message, durationMs = 2600) {
    let container = document.getElementById("toast-container");
    if (!container) {
        container = document.createElement("div");
        container.id = "toast-container";
        container.className = "toast-container";
        container.setAttribute("aria-live", "polite");
        container.setAttribute("role", "status");
        document.body.appendChild(container);
    }

    container.innerHTML = "";
    const toast = document.createElement("div");
    toast.className = "toast";
    toast.textContent = message;
    container.appendChild(toast);

    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => {
        toast.remove();
    }, durationMs);
}

/**
 * Updates an alert box element with message text and variant ("info", "error", "success").
 */
export function setAlert(element, message, variant = "info") {
    if (!element) return;
    element.classList.remove("hidden", "alert--info", "alert--error", "alert--success");
    element.classList.add(`alert--${variant}`);

    const textNode = element.querySelector("[data-alert-text]");
    if (textNode) {
        textNode.textContent = message;
    } else {
        element.textContent = message;
    }
}

/**
 * Hides an alert box element.
 */
export function clearAlert(element) {
    if (!element) return;
    element.classList.add("hidden");
}

/**
 * Toggles a button between normal and loading spinner state.
 */
export function setButtonLoading(button, isLoading, loadingLabel = "Loading...") {
    if (!button) return;

    if (isLoading) {
        if (!button.dataset.originalHtml) {
            button.dataset.originalHtml = button.innerHTML;
        }
        button.disabled = true;
        button.classList.add("btn--loading");
        button.innerHTML = `<span class="spinner" aria-hidden="true"></span><span>${escapeHtml(loadingLabel)}</span>`;
    } else {
        button.disabled = false;
        button.classList.remove("btn--loading");
        if (button.dataset.originalHtml) {
            button.innerHTML = button.dataset.originalHtml;
            delete button.dataset.originalHtml;
        }
    }
}

/**
 * Opens a modal backdrop by ID.
 */
export function openModal(modalId) {
    const backdrop = document.getElementById(modalId);
    if (!backdrop) return;
    backdrop.classList.add("is-open");
    backdrop.setAttribute("aria-hidden", "false");

    const focusTarget = backdrop.querySelector("button, input, [tabindex]:not([tabindex='-1'])");
    if (focusTarget) {
        window.setTimeout(() => focusTarget.focus(), 50);
    }
}

/**
 * Closes a modal backdrop element or ID.
 */
export function closeModal(target) {
    const backdrop = typeof target === "string" ? document.getElementById(target) : target;
    if (!backdrop) return;
    backdrop.classList.remove("is-open");
    backdrop.setAttribute("aria-hidden", "true");
}

/**
 * Wires declarative modal triggers (`data-modal-open`, `data-modal-close`, backdrop click, Escape).
 */
export function initModals() {
    document.querySelectorAll("[data-modal-open]").forEach((trigger) => {
        trigger.addEventListener("click", () => {
            openModal(trigger.getAttribute("data-modal-open"));
        });
    });

    document.querySelectorAll("[data-modal-close]").forEach((trigger) => {
        trigger.addEventListener("click", () => {
            const modal = trigger.closest(".modal-backdrop");
            closeModal(modal);
        });
    });

    document.querySelectorAll(".modal-backdrop").forEach((backdrop) => {
        backdrop.addEventListener("click", (event) => {
            if (event.target === backdrop) {
                closeModal(backdrop);
            }
        });
    });

    document.addEventListener("keydown", (event) => {
        if (event.key === "Escape") {
            document.querySelectorAll(".modal-backdrop.is-open").forEach((backdrop) => {
                closeModal(backdrop);
            });
        }
    });
}
