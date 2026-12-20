# TextSpur Web (Phase 4 – Real-Time Messaging)

Web companion for the **TextSpur** Android messaging application (`in.gopalpoddar.textspur`), sharing the same Firebase project (`textspur`), Authentication accounts, and Realtime Database schema.

> **Current status:** Phase 4 complete (Conversation Screen, Real-Time Message History, Sending & Receiving, Numeric Unix ms Timestamps, Atomic Chat Metadata & Receiver Unread Count Updates, and Smart Scrolling). Read receipt updates and online presence management belong to Phase 5.

---

## Technology Stack

- **HTML5** (semantic markup, accessible controls)
- **CSS3** (custom properties, CSS Grid/Flexbox, responsive media queries)
- **Vanilla JavaScript** (native ES modules, zero build tools)
- **Firebase Web SDK v11 (CDN ES modules)** — prepared in `js/firebase/firebase-config.js`
- **Hosting target:** Static site (GitHub Pages compatible)

No frameworks, no TypeScript, no Tailwind/Bootstrap, no Node.js/npm packages, no Cloud Functions, and no paid backend services.

---

## Project Structure

```text
textspur/
├── index.html                  # Welcome / entry page with chat preview card
├── README.md                   # Project documentation
│
├── assets/
│   ├── icons/
│   │   └── favicon.svg         # Brand favicon
│   └── images/
│       └── logo-mark.svg       # TextSpur brand mark
│
├── css/
│   ├── theme.css               # Exact Light & Dark Material 3 CSS variables + tokens
│   ├── style.css               # Reset, base styles, landing, auth, and chat layouts
│   ├── components.css          # Buttons, inputs, alerts, avatars, chips, bubbles, modals, toasts
│   └── responsive.css          # Laptop, tablet, and mobile responsive rules
│
├── js/
│   ├── firebase/
│   │   └── firebase-config.js  # Single centralized Firebase CDN init (placeholders only)
│   ├── core/
│   │   ├── app.js              # Shared page bootstrapper & Phase 1 UI preview interactions
│   │   ├── router.js           # Relative-path route helper (GitHub Pages safe)
│   │   └── theme.js            # Theme persistence (localStorage) + system preference sync
│   ├── services/
│   │   ├── auth-service.js     # Phase 2 Firebase Auth (login, signup, logout, auth state)
│   │   ├── user-service.js     # Phase 2/3 `users/{uid}` profile, prefix search & live listener
│   │   └── chat-service.js     # Phase 3/4 chats, atomic creation, real-time messages & send
│   ├── components/
│   │   ├── chat-list.js        # Conversation list renderer (loading, empty, error, sorting)
│   │   ├── conversation.js     # Active conversation screen, history, smart scroll & lifecycle
│   │   ├── message-bubble.js   # Safe message bubble & day divider DOM builders
│   │   ├── message-input.js    # Auto-resizing multiline composer & retry preservation
│   │   ├── sidebar.js          # Current user sidebar display & local filter controls
│   │   ├── ui.js               # Escaping, alerts, toasts, loading button state, modals
│   │   ├── user-profile.js     # User profile preview modal & Start Chat trigger
│   │   └── user-search.js      # Debounced username prefix search modal component
│   └── utils/
│       ├── chat-utils.js       # Scroll helpers & message normalization
│       ├── date-utils.js       # Local clock times & day divider formatting
│       ├── formatters.js       # Initials, username normalization, clock & chat timestamps
│       └── validators.js       # Email, password, full name & username validators
│
└── pages/
    ├── login.html              # Login UI
    ├── signup.html             # Signup UI
    └── app.html                # Responsive two-panel messaging UI preview
```

---

## Design System (Matches Android Material 3 Theme)

### Light Theme (`:root`)
- `--primary`: `#7C3AED` / `--on-primary`: `#FFFFFF`
- `--secondary`: `#EC4899` / `--on-secondary`: `#FFFFFF`
- `--background`: `#FAF7FF` / `--on-background`: `#17131F`
- `--surface`: `#FFFFFF` / `--on-surface`: `#17131F`
- `--surface-variant`: `#F0EAF5` / `--on-surface-variant`: `#6B6472`

### Dark Theme (`[data-theme="dark"]`)
- `--primary`: `#A78BFA` / `--on-primary`: `#211436`
- `--secondary`: `#F472B6` / `--on-secondary`: `#3A1027`
- `--background`: `#100D14` / `--on-background`: `#F5EFFA`
- `--surface`: `#1B1721` / `--on-surface`: `#F5EFFA`
- `--surface-variant`: `#302A36` / `--on-surface-variant`: `#B8AFBF`

Theme behavior:
- Saved to `localStorage` under `textspur-theme`.
- Falls back to `prefers-color-scheme` when no saved choice exists.
- Applied before first paint using a tiny inline `<head>` script on every page to prevent flash of the wrong theme.

---

## Firebase Setup & Android Compatibility

All Firebase configuration lives in one file: `js/firebase/firebase-config.js`.

Before Phase 2, replace the `YOUR_*` placeholder values with the actual Web App config from **Firebase Console → Project Settings → Your apps → Web app** for project `textspur`.

### Required Database Schema (Unchanged from Android)

- `users/{uid}`: `uid`, `name`, `email`, `username`, `isOnline`, `verified`, `fcmToken`, `activeChatId`
- `chats/{chatId}`: `lastMessage`, `lastMessageTime`, `participants/{uid}/unreadCount`, `messages/{messageId}`
- `chats/{chatId}/messages/{messageId}`: `id` (push key), `message`, `read` (**never** `isRead`), `receiverId`, `senderId`, `timestamp`

### Compatibility Rules
1. Chat IDs **must** use `[uid1, uid2].sort().join('_')` (`generateChatId` in `js/services/chat-service.js`).
2. Message IDs **must** use Firebase Realtime Database push keys.
3. Never overwrite Android's `users/{uid}/fcmToken`.
4. Do not rename existing fields or alter the schema.

---

## Security Notes (Action Required Before Public Deployment)

- **Never** copy, expose, or reference Android's `service-account.json` private key in this website.
- Never use Firebase Admin SDK in browser JavaScript.
- Deployed **Firebase Realtime Database Security Rules** have **not yet been verified**. Specifically review:
  1. Username lookup (`users` ordered by `username`) before signup when `auth == null` — if rules require `auth != null`, pre-signup username checks return `PERMISSION_DENIED`.
  2. Adding `.indexOn: ["username"]` under `users` for indexed username queries.
  3. Allowing an authenticated user to read/create their own `users/{uid}` record without making the whole database publicly writable.
- **Username uniqueness limitation:** The client-side username check cannot guarantee atomic uniqueness if two users register the same username simultaneously. True atomicity requires server-side or database-rule enforcement.
- Never weaken database rules as a workaround for permission errors.

---

## Running Locally

ES modules (`<script type="module">`) require HTTP rather than `file://`. Use any static local server from the project root:

```bash
# Option 1: Python (built-in)
python -m http.server 8000
```

Then open `http://localhost:8000` in your browser (or use the VS Code **Live Server** extension on `index.html`).

---

## Roadmap

- **Phase 1 (Done):** Project foundation, theme system, responsive UI shell, Firebase config & service stubs
- **Phase 2 (Done):** Firebase Authentication (login, signup, profile creation, auth state, logout, missing-profile recovery)
- **Phase 3 (Done):** Home screen, real-time chat list, debounced username search, user profile preview, atomic chat creation, listener cleanup
- **Phase 4 (Done):** Conversation screen, real-time sending/receiving, push keys, `read: false`, atomic metadata & receiver unread count increment
- **Phase 5:** Online presence, active chat tracking, profile management, notifications
- **Phase 6:** Testing, optimization, security rules verification, GitHub Pages deployment
