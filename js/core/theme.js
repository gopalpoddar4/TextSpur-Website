/**
 * TextSpur – Theme Manager
 * Handles Light/Dark theme detection, persistence (localStorage),
 * system preference fallback, and toggle button binding.
 */

const THEME_STORAGE_KEY = "textspur-theme";
const VALID_THEMES = ["light", "dark"];

/**
 * Reads the saved user theme from localStorage if valid.
 */
export function getSavedTheme() {
    try {
        const saved = localStorage.getItem(THEME_STORAGE_KEY);
        return VALID_THEMES.includes(saved) ? saved : null;
    } catch {
        return null;
    }
}

/**
 * Detects the operating system / browser preferred color scheme.
 */
export function getSystemTheme() {
    if (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) {
        return "dark";
    }
    return "light";
}

/**
 * Returns the currently applied theme ("light" or "dark").
 */
export function getCurrentTheme() {
    const attr = document.documentElement.getAttribute("data-theme");
    return VALID_THEMES.includes(attr) ? attr : getSavedTheme() || getSystemTheme();
}

/**
 * Applies the specified theme to <html> and updates all toggle controls.
 */
export function applyTheme(theme, { persist = false } = {}) {
    const resolved = VALID_THEMES.includes(theme) ? theme : "light";
    document.documentElement.setAttribute("data-theme", resolved);

    if (persist) {
        try {
            localStorage.setItem(THEME_STORAGE_KEY, resolved);
        } catch {
            // Ignore storage errors (e.g., private browsing quota)
        }
    }

    syncThemeToggles(resolved);
    return resolved;
}

/**
 * Toggles between light and dark themes and saves the user's preference.
 */
export function toggleTheme() {
    const next = getCurrentTheme() === "dark" ? "light" : "dark";
    return applyTheme(next, { persist: true });
}

/**
 * Synchronizes accessibility state and optional labels on all theme toggle elements.
 */
function syncThemeToggles(activeTheme) {
    const nextLabel = activeTheme === "dark" ? "Switch to light theme" : "Switch to dark theme";
    const toggles = document.querySelectorAll("[data-theme-toggle]");

    toggles.forEach((button) => {
        button.setAttribute("aria-label", nextLabel);
        button.setAttribute("title", nextLabel);
        button.setAttribute("aria-pressed", String(activeTheme === "dark"));

        const textTarget = button.querySelector("[data-theme-label]");
        if (textTarget) {
            textTarget.textContent = activeTheme === "dark" ? "Dark" : "Light";
        }
    });
}

/**
 * Initializes theme on page load and attaches click & system-change listeners.
 */
export function initTheme() {
    const initialTheme = getSavedTheme() || getSystemTheme();
    applyTheme(initialTheme, { persist: false });

    document.querySelectorAll("[data-theme-toggle]").forEach((button) => {
        button.addEventListener("click", () => {
            toggleTheme();
        });
    });

    if (window.matchMedia) {
        const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
        const handleSystemChange = (event) => {
            if (!getSavedTheme()) {
                applyTheme(event.matches ? "dark" : "light", { persist: false });
            }
        };

        if (typeof mediaQuery.addEventListener === "function") {
            mediaQuery.addEventListener("change", handleSystemChange);
        }
    }
}
