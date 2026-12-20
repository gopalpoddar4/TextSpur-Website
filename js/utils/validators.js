/**
 * TextSpur – Form & Field Validators (Phase 2)
 *
 * Pure validation helpers reusable across Login, Signup, and Profile Recovery.
 */

import { normalizeUsername } from "./formatters.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const USERNAME_PATTERN = /^[a-z0-9_]{3,24}$/;
const MIN_PASSWORD_LENGTH = 6;

/**
 * Validates a user's full display name.
 */
export function validateFullName(name = "") {
    const trimmed = String(name).trim().replace(/\s+/g, " ");
    if (!trimmed) {
        return { valid: false, value: trimmed, error: "Please enter your full name." };
    }
    if (trimmed.length < 2) {
        return { valid: false, value: trimmed, error: "Full name must be at least 2 characters." };
    }
    if (trimmed.length > 60) {
        return { valid: false, value: trimmed, error: "Full name must be 60 characters or fewer." };
    }
    return { valid: true, value: trimmed, error: "" };
}

/**
 * Validates and normalizes a TextSpur username.
 * Rules: lowercase, no spaces, letters/numbers/underscores only, 3–24 chars.
 */
export function validateUsername(rawUsername = "") {
    const raw = String(rawUsername).trim();
    if (!raw) {
        return { valid: false, value: "", error: "Please choose a username." };
    }

    const withoutAt = raw.replace(/^@+/, "");
    if (/\s/.test(withoutAt)) {
        return { valid: false, value: withoutAt.toLowerCase(), error: "Username cannot contain spaces." };
    }

    const normalized = normalizeUsername(raw);
    if (normalized.length < 3) {
        return { valid: false, value: normalized, error: "Username must be at least 3 characters." };
    }
    if (normalized.length > 24) {
        return { valid: false, value: normalized, error: "Username must be 24 characters or fewer." };
    }
    if (!USERNAME_PATTERN.test(normalized)) {
        return {
            valid: false,
            value: normalized,
            error: "Username can only contain letters, numbers, and underscores."
        };
    }

    return { valid: true, value: normalized, error: "" };
}

/**
 * Validates an email address.
 */
export function validateEmail(rawEmail = "") {
    const value = String(rawEmail).trim().toLowerCase();
    if (!value) {
        return { valid: false, value, error: "Please enter your email address." };
    }
    if (!EMAIL_PATTERN.test(value)) {
        return { valid: false, value, error: "Please enter a valid email address." };
    }
    return { valid: true, value, error: "" };
}

/**
 * Validates a password against Firebase Email/Password minimum length rules.
 */
export function validatePassword(password = "", { isSignup = false } = {}) {
    const value = String(password);
    if (!value) {
        return { valid: false, value, error: "Please enter your password." };
    }
    if (isSignup && value.length < MIN_PASSWORD_LENGTH) {
        return {
            valid: false,
            value,
            error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.`
        };
    }
    return { valid: true, value, error: "" };
}

/**
 * Validates confirm password matches password.
 */
export function validateConfirmPassword(password = "", confirmPassword = "") {
    if (!confirmPassword) {
        return { valid: false, error: "Please confirm your password." };
    }
    if (password !== confirmPassword) {
        return { valid: false, error: "Passwords do not match." };
    }
    return { valid: true, error: "" };
}

/**
 * Validates the complete signup form payload.
 */
export function validateSignupForm({ name, username, email, password, confirmPassword }) {
    const nameResult = validateFullName(name);
    const usernameResult = validateUsername(username);
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password, { isSignup: true });
    const confirmResult = validateConfirmPassword(password, confirmPassword);

    const errors = {};
    if (!nameResult.valid) errors.name = nameResult.error;
    if (!usernameResult.valid) errors.username = usernameResult.error;
    if (!emailResult.valid) errors.email = emailResult.error;
    if (!passwordResult.valid) errors.password = passwordResult.error;
    if (!confirmResult.valid) errors.confirmPassword = confirmResult.error;

    return {
        valid: Object.keys(errors).length === 0,
        errors,
        sanitized: {
            name: nameResult.value,
            username: usernameResult.value,
            email: emailResult.value,
            password: passwordResult.value
        }
    };
}

/**
 * Validates the login form payload.
 */
export function validateLoginForm({ email, password }) {
    const emailResult = validateEmail(email);
    const passwordResult = validatePassword(password, { isSignup: false });

    const errors = {};
    if (!emailResult.valid) errors.email = emailResult.error;
    if (!passwordResult.valid) errors.password = passwordResult.error;

    return {
        valid: Object.keys(errors).length === 0,
        errors,
        sanitized: {
            email: emailResult.value,
            password: passwordResult.value
        }
    };
}

/**
 * Validates profile-completion fields when recovering a missing `users/{uid}` record.
 */
export function validateProfileCompletionForm({ name, username }) {
    const nameResult = validateFullName(name);
    const usernameResult = validateUsername(username);

    const errors = {};
    if (!nameResult.valid) errors.name = nameResult.error;
    if (!usernameResult.valid) errors.username = usernameResult.error;

    return {
        valid: Object.keys(errors).length === 0,
        errors,
        sanitized: {
            name: nameResult.value,
            username: usernameResult.value
        }
    };
}
