const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
const AVATAR = new URL("kirinuki/images/assistant.jpg", import.meta.url).href;
const CHECKING = "ボットでないことを確認しています。済んだら、そのまま送ります。";
const CHECK_WAIT_MS = 30000;

let turnstileLoading = null;

function loadTurnstile() {
    turnstileLoading ??= new Promise((resolve, reject) => {
        const script = document.createElement("script");
        script.src = TURNSTILE_SRC;
        script.async = true;
        script.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"))));
        script.addEventListener("error", reject);
        document.head.append(script);
    });
    turnstileLoading.catch(() => { turnstileLoading = null; });
    return turnstileLoading;
}

export function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

export function button(className, text, onClick) {
    const b = el("button", className, text);
    b.type = "button";
    b.addEventListener("click", onClick);
    return b;
}

function userBubble(text) {
    return el("p", "chat-user", text);
}

export function assistantRow(...says) {
    const icon = el("img", "chat-avatar");
    icon.src = AVATAR;
    icon.alt = "";
    icon.width = 36;
    icon.height = 36;
    const col = el("div", "chat-col");
    col.append(...says.map((say) => (typeof say === "string" ? el("p", "chat-assistant", say) : say)));
    const row = el("div", "chat-row");
    row.append(icon, col);
    return row;
}

function pendingRow(text) {
    const bubble = el("p", "chat-assistant chat-pending");
    bubble.setAttribute("role", "status");
    const dots = el("span", "chat-dots");
    dots.setAttribute("aria-hidden", "true");
    dots.append(el("span"), el("span"), el("span"));
    bubble.append(dots, text);
    return assistantRow(bubble);
}

function sendIcon() {
    const ns = "http://www.w3.org/2000/svg";
    const svg = document.createElementNS(ns, "svg");
    svg.setAttribute("viewBox", "0 0 24 24");
    svg.setAttribute("aria-hidden", "true");
    const path = document.createElementNS(ns, "path");
    path.setAttribute("d", "M3 20.5 21.5 12 3 3.5v6.6L15 12 3 13.9z");
    svg.append(path);
    return svg;
}

export function startChat({ url, sitekey, errors, questionMax, turnsMax, greeting, waiting, pack, accept, answerRows, render }) {
    let messages = [];
    let pending = null;
    let draft = "";
    let status = "";
    let shown = null;

    const drawLog = () => {
        const log = el("div", "chat");
        log.append(assistantRow(greeting));
        for (const m of messages) log.append(...(m.role === "user" ? [userBubble(m.text)] : answerRows(m, messages)));
        if (pending !== null) log.append(userBubble(pending), pendingRow(waiting));
        return log;
    };

    const ask = async (question, turnstileToken) => {
        const past = messages.map((m) => (m.role === "user" ? m : { role: m.role, ...pack(m) }));
        const res = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ messages: [...past, question], turnstileToken }),
        });
        const data = await res.json().catch(() => ({}));
        if (!res.ok || typeof data.reply !== "string") return { error: errors[data.error] };
        return { answer: await accept(data) };
    };

    const form = ({ label, sendLabel, placeholder = "" }) => {
        const box = el("textarea", "chat-input");
        box.maxLength = questionMax;
        box.rows = 3;
        box.required = true;
        box.setAttribute("aria-label", label);
        box.placeholder = placeholder;
        box.value = draft;
        const check = el("div", "chat-check");
        const submit = el("button", "chat-send");
        submit.type = "submit";
        submit.setAttribute("aria-label", sendLabel);
        submit.append(sendIcon());
        const row = el("div", "chat-send-row");
        row.append(box, submit);
        const note = el("p", "chat-note", status);
        note.setAttribute("aria-live", "polite");
        const node = el("form", "chat-form");
        node.append(row, check, note);

        let blocked = false;
        let held = false;
        const sync = () => { submit.disabled = blocked || held || !box.value.trim(); };
        box.addEventListener("input", sync);
        sync();

        let giveUp = null;
        const hold = (on, text) => {
            clearTimeout(giveUp);
            if (on) giveUp = setTimeout(() => hold(false, errors.turnstile), CHECK_WAIT_MS);
            held = on;
            box.readOnly = on;
            note.textContent = text;
            sync();
        };
        const block = () => {
            blocked = true;
            hold(false, errors.unavailable);
        };

        let widget = null;
        loadTurnstile().then((turnstile) => {
            if (!check.isConnected) return;
            widget = turnstile.render(check, {
                sitekey,
                language: "ja",
                appearance: "interaction-only",
                callback: (token) => { if (held) send(box.value, token); },
                "error-callback": () => { if (held) hold(false, errors.turnstile); },
                "unsupported-callback": block,
            });
        }).catch(block);

        const issued = () => (widget === null ? "" : window.turnstile.getResponse(widget));
        const send = async (said, turnstileToken = issued()) => {
            const text = said.trim();
            if (!text || blocked || !check.isConnected) return;
            if (!turnstileToken) {
                box.value = text;
                hold(true, CHECKING);
                return;
            }
            const question = { role: "user", text };
            pending = text;
            status = "";
            draw();
            const { answer, error } = await ask(question, turnstileToken).catch(() => ({}));
            window.turnstile.remove(widget);
            if (answer) messages = [...messages, question, { role: "assistant", ...answer }];
            else status = error ?? errors.unavailable;
            draft = answer ? "" : text;
            pending = null;
            if (shown.isConnected) draw();
        };
        node.addEventListener("submit", (event) => {
            event.preventDefault();
            send(box.value);
        });
        return { node, send };
    };

    const draw = () => {
        shown = drawLog();
        const asked = messages.length / 2;
        render({ log: shown, form: pending === null && asked < turnsMax ? form : null, busy: pending !== null, last: messages.at(-1) });
    };
    return draw;
}
