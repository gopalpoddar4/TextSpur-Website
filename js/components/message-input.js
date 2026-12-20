/**
 * TextSpur – Message Input Component (Phase 4)
 *
 * Multiline auto-growing textarea with Enter-to-send on desktop, Shift+Enter
 * for new lines, natural mobile keyboard behavior, disabled state when empty
 * or sending, duplicate-send prevention, and text preservation on failure.
 */

const MAX_TEXTAREA_HEIGHT_PX = 128;

/**
 * Returns true on coarse-pointer (touch/mobile) devices so Enter inserts a
 * newline naturally while users tap the Send button.
 */
function isTouchPrimaryDevice() {
    return Boolean(window.matchMedia && window.matchMedia("(pointer: coarse)").matches);
}

/**
 * Wires the conversation message composer.
 * Returns a controller with `reset()`, `focus()`, `setDisabled()`, and `destroy()`.
 */
export function initMessageInput({ formEl, inputEl, sendBtnEl, onSend }) {
    if (!formEl || !inputEl || !sendBtnEl) {
        return {
            reset: () => {},
            focus: () => {},
            setDisabled: () => {},
            destroy: () => {}
        };
    }

    let isSending = false;
    let externallyDisabled = false;

    const autoResize = () => {
        inputEl.style.height = "auto";
        const nextHeight = Math.min(inputEl.scrollHeight, MAX_TEXTAREA_HEIGHT_PX);
        inputEl.style.height = `${nextHeight}px`;
        inputEl.style.overflowY = inputEl.scrollHeight > MAX_TEXTAREA_HEIGHT_PX ? "auto" : "hidden";
    };

    const syncButtonState = () => {
        const hasText = inputEl.value.trim().length > 0;
        sendBtnEl.disabled = externallyDisabled || isSending || !hasText;
        inputEl.disabled = externallyDisabled;
    };

    const submitMessage = async () => {
        if (isSending || externallyDisabled) return;

        const rawText = inputEl.value;
        const trimmed = rawText.trim();
        if (!trimmed) {
            syncButtonState();
            return;
        }

        if (typeof onSend !== "function") return;

        isSending = true;
        sendBtnEl.classList.add("is-sending");
        syncButtonState();

        let result;
        try {
            result = await onSend(trimmed);
        } catch {
            result = { ok: false };
        }

        isSending = false;
        sendBtnEl.classList.remove("is-sending");

        if (result?.ok) {
            inputEl.value = "";
            autoResize();
        } else {
            // Preserve the user's unsent text for retry
            inputEl.value = rawText;
            autoResize();
        }

        syncButtonState();
        inputEl.focus();
    };

    const handleSubmit = (event) => {
        event.preventDefault();
        submitMessage();
    };

    const handleKeyDown = (event) => {
        if (event.key !== "Enter") return;

        // Shift+Enter or mobile touch keyboard always inserts a newline
        if (event.shiftKey || isTouchPrimaryDevice() || event.isComposing) {
            return;
        }

        event.preventDefault();
        submitMessage();
    };

    const handleInput = () => {
        autoResize();
        syncButtonState();
    };

    formEl.addEventListener("submit", handleSubmit);
    inputEl.addEventListener("keydown", handleKeyDown);
    inputEl.addEventListener("input", handleInput);

    autoResize();
    syncButtonState();

    return {
        reset() {
            isSending = false;
            inputEl.value = "";
            autoResize();
            syncButtonState();
        },
        focus() {
            if (!externallyDisabled && !isTouchPrimaryDevice()) {
                inputEl.focus();
            }
        },
        setDisabled(disabled) {
            externallyDisabled = Boolean(disabled);
            syncButtonState();
        },
        destroy() {
            formEl.removeEventListener("submit", handleSubmit);
            inputEl.removeEventListener("keydown", handleKeyDown);
            inputEl.removeEventListener("input", handleInput);
        }
    };
}
