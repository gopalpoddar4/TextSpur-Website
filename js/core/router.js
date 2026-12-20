/**
 * TextSpur – Lightweight Navigation Helper
 * Uses relative paths so the static site works both locally and on GitHub Pages subpaths.
 */

export const ROUTES = Object.freeze({
    HOME: "index.html",
    LOGIN: "pages/login.html",
    SIGNUP: "pages/signup.html",
    APP: "pages/app.html"
});

/**
 * Returns true if the current page resides inside the /pages/ subdirectory.
 */
export function isInPagesDir() {
    return window.location.pathname.includes("/pages/");
}

/**
 * Resolves a route relative to the current document location.
 */
export function resolveRoute(routeKey) {
    const target = ROUTES[routeKey];
    if (!target) {
        return isInPagesDir() ? "../index.html" : "./index.html";
    }
    const prefix = isInPagesDir() ? "../" : "./";
    return `${prefix}${target}`;
}

/**
 * Navigates to a named route.
 */
export function navigateTo(routeKey) {
    window.location.href = resolveRoute(routeKey);
}
