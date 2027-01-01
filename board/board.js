(() => {
    "use strict";

    const root = document.getElementById("board");
    if (!root) return;

    const REPO = root.dataset.boardRepo;
    const LABEL = root.dataset.boardLabel;
    const BOARD_URL = root.dataset.boardUrl;
    const READ_BASE = root.dataset.boardRead;
    const SHARE_BASE = root.dataset.boardShare;
    const API = `https://api.github.com/repos/${REPO}`;
    const HTML_JSON = "application/vnd.github.html+json";
    const NEW_ON_GITHUB = `https://github.com/${REPO}/issues/new?template=board.yml`;
    const SIGN_UP_GUIDE = "https://docs.github.com/ja/get-started/start-your-journey/creating-an-account-on-github";
    const SOLVED_HASH = "#solved";
    const LIST_ON_GITHUB = `https://github.com/${REPO}/issues?q=${encodeURIComponent(`is:issue is:open label:${LABEL}`)}`;
    const FORM_HEADING = "本文";
    const PER_PAGE = 100;
    const DESCRIPTION_MAX = 120;

    const POST_BASE = root.dataset.boardPost;
    const SITEKEY = root.dataset.boardSitekey;
    const TITLE_MAX = 100;
    const BODY_MAX = 4000;
    const NOTE = "ハンドボール掲示板のフォームから、名前を出さずに届いた投稿です。";
    const TURNSTILE_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
    const BODY_PLACEHOLDER = "何に困っているか、何を聞きたいか、どうなったら良いか。思いついたままで大丈夫です。";

    function el(tag, attrs = {}, ...children) {
        const node = document.createElement(tag);
        for (const [key, value] of Object.entries(attrs)) {
            if (key === "class") node.className = value;
            else node.setAttribute(key, value);
        }
        node.append(...children);
        return node;
    }

    function formatDate(iso) {
        const date = new Date(iso);
        const sameYear = date.getFullYear() === new Date().getFullYear();
        return date.toLocaleDateString("ja-JP", sameYear
            ? { month: "long", day: "numeric" }
            : { year: "numeric", month: "long", day: "numeric" });
    }

    const NOT_FOUND = new Set([404, 410]);

    class ApiError extends Error {
        constructor(status) {
            super(`GitHub API ${status}`);
            this.status = status;
        }
    }

    async function get(path) {
        if (READ_BASE) {
            try {
                const res = await fetch(READ_BASE + path);
                if (res.ok) return await res.json();
            } catch {
            }
        }
        const res = await fetch(API + path, { headers: { Accept: HTML_JSON } });
        if (!res.ok) throw new ApiError(res.status);
        return res.json();
    }

    function setCanonical(number) {
        let link = document.head.querySelector('link[rel="canonical"]');
        if (!link) {
            link = el("link", { rel: "canonical" });
            document.head.append(link);
        }
        link.setAttribute("href", number ? `${BOARD_URL}?n=${number}` : BOARD_URL);
    }

    function setMeta(name, content) {
        let meta = document.head.querySelector(`meta[name="${name}"]`);
        if (!meta) {
            meta = el("meta", { name });
            document.head.append(meta);
        }
        meta.setAttribute("content", content);
    }

    function describe(text) {
        const flat = text.replace(/\s+/g, " ").trim();
        if (!flat) return;
        const chars = [...flat];
        setMeta("description", chars.length > DESCRIPTION_MAX ? `${chars.slice(0, DESCRIPTION_MAX).join("")}…` : flat);
    }

    function isSolved(issue) {
        return issue.state === "closed" && issue.state_reason === "completed";
    }

    function isBoardIssue(issue) {
        return !issue.pull_request && (issue.state === "open" || isSolved(issue)) && issue.labels.some((l) => l.name === LABEL);
    }

    function showFailure() {
        root.replaceChildren(el("p", { class: "board-status" },
            "いまは議題を読み込めませんでした。少し時間をおいて開き直すか、",
            el("a", { href: LIST_ON_GITHUB }, "GitHub で見てください"),
            "。"));
    }

    const KEEP = new Set([
        "P", "BR", "HR", "A", "STRONG", "B", "EM", "I", "DEL", "S", "CODE", "PRE", "BLOCKQUOTE",
        "UL", "OL", "LI", "H1", "H2", "H3", "H4", "H5", "H6", "TABLE", "THEAD", "TBODY", "TR", "TH", "TD",
        "DETAILS", "SUMMARY", "SPAN", "DIV", "G-EMOJI",
    ]);
    const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "TEXTAREA",
        "SELECT", "LINK", "META", "SVG", "MATH", "VIDEO", "AUDIO", "SOURCE", "TEMPLATE"]);
    const TOPIC_LINK = new RegExp(`^https://github\\.com/${REPO.replaceAll(".", "\\.")}/issues/(\\d+)$`);
    const OWNER_IMAGE = "https://private-user-images.githubusercontent.com/";
    const IMAGE_ATTRS = new Set(["src", "alt", "width", "height"]);
    const IMAGE_NOTE = "［画像は GitHub で見られます］";

    function cleanBody(html, linkToGitHub, showImages) {
        const doc = new DOMParser().parseFromString(html || "", "text/html");
        const body = doc.body;
        const first = body.firstElementChild;
        if (first && /^H[1-6]$/.test(first.tagName) && first.textContent.trim() === FORM_HEADING) first.remove();
        const last = body.lastElementChild;
        if (last && last.tagName === "P" && last.textContent.trim() === NOTE && last.previousElementSibling?.tagName === "HR") {
            last.previousElementSibling.remove();
            last.remove();
        }

        for (const node of [...body.querySelectorAll("*")]) {
            if (!node.isConnected) continue;
            const tag = node.tagName.toUpperCase();
            if (DROP.has(tag)) {
                node.remove();
            } else if (tag === "IMG") {
                if (showImages && node.getAttribute("src")?.startsWith(OWNER_IMAGE)) {
                    for (const attr of [...node.attributes]) {
                        if (!IMAGE_ATTRS.has(attr.name)) node.removeAttribute(attr.name);
                    }
                } else {
                    node.replaceWith(el("a", { href: linkToGitHub }, IMAGE_NOTE));
                }
            } else if (!KEEP.has(tag)) {
                node.replaceWith(...node.childNodes);
            } else {
                const href = tag === "A" ? node.getAttribute("href") : null;
                for (const attr of [...node.attributes]) node.removeAttribute(attr.name);
                if (tag === "A") {
                    const topic = href?.match(TOPIC_LINK);
                    if (topic) {
                        node.setAttribute("href", `?n=${topic[1]}`);
                    } else if (href && /^https?:\/\//.test(href)) {
                        node.setAttribute("href", href);
                        node.setAttribute("rel", "nofollow noopener noreferrer");
                    }
                }
            }
        }
        const out = el("div", { class: "board-body" });
        out.append(...[...body.childNodes].map((n) => document.importNode(n, true)));
        return out;
    }

    const CHECKING = "ボットでないことを確認しています。済んだら、そのまま送ります。";
    const CHECK_WAIT_MS = 30000;
    const UNAVAILABLE = "いまは送れませんでした。時間をおいて、もう一度送ってください（書いた文は消えていません）。";
    const ERRORS = {
        invalid: `タイトルと本文を書いてください（タイトルは ${TITLE_MAX} 文字、本文は ${BODY_MAX} 文字まで）。`,
        too_large: `タイトルと本文を書いてください（タイトルは ${TITLE_MAX} 文字、本文は ${BODY_MAX} 文字まで）。`,
        turnstile: "確認が済んでいませんでした。少し待ってから、もう一度送ってください。",
        busy: "いま投稿が多く、受け付けを止めています。時間をおいて送ってください。",
        not_found: "この議題には返信できません。閉じられたか、消された議題です。",
    };

    function anonEnabled() {
        return Boolean(POST_BASE && SITEKEY);
    }

    let turnstileLoading = null;

    function loadTurnstile() {
        turnstileLoading ??= new Promise((resolve, reject) => {
            const script = el("script", { src: TURNSTILE_SRC });
            script.async = true;
            script.addEventListener("load", () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile"))));
            script.addEventListener("error", reject);
            document.head.append(script);
        });
        turnstileLoading.catch(() => { turnstileLoading = null; });
        return turnstileLoading;
    }

    function resultMessage(kind, data) {
        if (data.result === "published") {
            return ["載りました。", el("a", { href: data.url }, kind === "topic" ? "議題を開く" : "開き直して見る")];
        }
        if (data.result === "held") return ["受け取りました。内容を確かめてから載せます。少し時間がかかることがあります。"];
        if (data.result === "rejected") return ["この内容は、掲示板には載せられませんでした。"];
        return [UNAVAILABLE];
    }

    function publishedItem(data) {
        const item = data.item;
        if (data.result !== "published" || !item || typeof item !== "object") return null;
        return typeof item.body_html === "string" && typeof item.html_url === "string" ? item : null;
    }

    function anonForm(kind, options) {
        const fields = [];
        let title = null;
        if (kind === "topic") {
            title = el("input", { type: "text", name: "title", maxlength: String(TITLE_MAX), required: "" });
            fields.push(el("label", { class: "board-field" }, el("span", {}, "タイトル"), title));
        }
        const room = BODY_MAX - (options.prefix ? [...options.prefix].length + 2 : 0);
        const body = el("textarea", { name: "body", rows: "6", maxlength: String(room), required: "",
            placeholder: options.placeholder ?? BODY_PLACEHOLDER });
        fields.push(el("label", { class: "board-field" }, el("span", {}, "本文"), body));
        const check = el("div");
        const button = el("button", { type: "submit", class: "board-button" }, kind === "topic" ? "投稿する" : "返信する");
        const status = el("p", { class: "board-status", "aria-live": "polite" });
        const form = el("form", { class: "board-form" }, ...fields, check, status, el("p", { class: "board-submit" }, button));

        function showProgress(text) {
            status.replaceChildren(el("span", { class: "board-spinner", "aria-hidden": "true" }), text);
        }

        let held = false;
        let asking = false;
        let giveUp = null;
        function limitWait() {
            clearTimeout(giveUp);
            if (held && !asking) giveUp = setTimeout(() => release(ERRORS.turnstile), CHECK_WAIT_MS);
        }
        function setAsking(on) {
            asking = on;
            limitWait();
        }
        function setHeld(on) {
            held = on;
            limitWait();
            button.disabled = on;
            body.readOnly = on;
            if (title) title.readOnly = on;
        }
        function hold() {
            setHeld(true);
            showProgress(CHECKING);
        }
        function release(message) {
            if (!held) return;
            setHeld(false);
            status.textContent = message;
            options.onAnswer();
        }
        function cancel() {
            if (!held) return;
            setHeld(false);
            status.replaceChildren();
        }

        let widget = null;
        let prepared = false;
        function prepare() {
            if (!button.disabled) status.replaceChildren();
            if (prepared) return;
            prepared = true;
            loadTurnstile().then((turnstile) => {
                widget = turnstile.render(check, {
                    sitekey: SITEKEY,
                    language: "ja",
                    appearance: "interaction-only",
                    callback: (token) => { if (held) send(token); },
                    "before-interactive-callback": () => setAsking(true),
                    "after-interactive-callback": () => setAsking(false),
                    "error-callback": () => {
                        setAsking(false);
                        release(ERRORS.turnstile);
                    },
                    "unsupported-callback": () => {
                        release(UNAVAILABLE);
                        status.textContent = UNAVAILABLE;
                        button.disabled = true;
                    },
                });
            }).catch(() => {
                prepared = false;
                if (held) release(UNAVAILABLE);
                else status.textContent = UNAVAILABLE;
            });
        }

        form.addEventListener("submit", (event) => {
            event.preventDefault();
            if (button.disabled) return;
            prepare();
            const token = widget === null ? "" : window.turnstile.getResponse(widget);
            if (token) send(token);
            else hold();
        });

        async function send(token) {
            setHeld(false);
            button.disabled = true;
            showProgress(kind === "topic" ? "投稿しています…" : "返信しています…");
            const text = options.prefix ? `${options.prefix}\n\n${body.value}` : body.value;
            const payload = kind === "topic"
                ? { title: title.value, body: text, turnstileToken: token }
                : { issue: options.issueNumber, body: body.value, turnstileToken: token };
            let item = null;
            try {
                const res = await fetch(`${POST_BASE}/${kind === "topic" ? "topics" : "replies"}`, {
                    method: "POST",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify(payload),
                });
                const data = await res.json().catch(() => ({}));
                if (res.ok) {
                    if (data.result === "published" || data.result === "held") form.reset();
                    item = options.onPublished ? publishedItem(data) : null;
                    status.replaceChildren(...(item ? [] : resultMessage(kind, data)));
                } else {
                    status.textContent = ERRORS[data.error] ?? UNAVAILABLE;
                }
            } catch {
                status.textContent = UNAVAILABLE;
            }
            button.disabled = false;
            window.turnstile.reset(widget);
            if (item) options.onPublished(item);
            else options.onAnswer();
        }
        return { form, prepare, cancel };
    }

    function writePanel(kind, options) {
        const id = options.prefix ? "board-panel-continue" : `board-panel-${kind}`;
        const heading = el("h2", { id, tabindex: "-1" }, options.heading);
        const closeButton = el("button", { type: "button", class: "board-panel-close", "aria-label": "閉じる" }, icon(CLOSE_ICON));
        const content = el("div", { class: "board-panel-content" }, el("div", { class: "board-panel-head" }, heading, closeButton));
        const dialog = el("dialog", { class: "board-panel", "aria-labelledby": id }, content);
        const show = () => {
            if (!dialog.open) dialog.showModal();
        };
        const close = () => dialog.close();

        let anon = null;
        if (anonEnabled()) {
            anon = anonForm(kind, {
                ...options,
                onAnswer: show,
                onPublished: options.onPublished && ((item) => {
                    close();
                    options.onPublished(item);
                }),
            });
            content.append(...(options.lead ? [options.lead] : []), anon.form);
        }
        content.append(...options.notes);

        closeButton.addEventListener("click", close);
        dialog.addEventListener("close", () => anon?.cancel());
        let pressedOutside = false;
        dialog.addEventListener("pointerdown", (event) => {
            pressedOutside = event.target === dialog;
        });
        dialog.addEventListener("click", (event) => {
            if (pressedOutside && event.target === dialog) close();
        });

        function open() {
            anon?.prepare();
            show();
            const field = matchMedia("(pointer: fine)").matches ? anon?.form.querySelector("input, textarea") : null;
            (field ?? heading).focus();
        }
        return { dialog, open };
    }

    function anonNote(...github) {
        return el("p", { class: "board-note" }, ...(anonEnabled() ? ["匿名で載ります。"] : []), ...github);
    }

    function githubLink(href, text) {
        return el("a", { class: "board-link", href }, text, el("span", { "aria-hidden": "true" }, "↗"));
    }

    function topicPanel() {
        return writePanel("topic", {
            heading: "困りごとを書く",
            onPublished: openTopic,
            notes: [
                anonNote("ニックネーム付きなら ", githubLink(NEW_ON_GITHUB, "GitHub にログインして投稿 ")),
                el("p", { class: "board-note" }, "GitHub のアカウント名で載り、返信が付くと通知が届きます。アカウントは ",
                    el("a", { href: SIGN_UP_GUIDE }, "GitHub の案内（日本語）"), "から作れます。"),
            ],
        });
    }

    const writer = el("div");
    root.after(writer);

    function writeButton(label, panel) {
        const button = el("button", { type: "button", class: "board-fab", "aria-haspopup": "dialog" }, icon(PENCIL_ICON), label);
        button.addEventListener("click", panel.open);
        return button;
    }

    function openByHash(hash, panel) {
        if (location.hash !== hash) return;
        history.replaceState(null, "", location.pathname + location.search);
        panel.open();
    }

    function excerpt(issue) {
        return cleanBody(issue.body_html, issue.html_url, false).textContent.replaceAll(IMAGE_NOTE, "").replace(/\s+/g, " ").trim();
    }

    function topicItem(issue) {
        const href = `?n=${issue.number}`;
        const replies = issue.comments > 0
            ? el("p", { class: "board-meta" }, el("b", {}, `返信 ${issue.comments} 件`), `・最後の返信 ${formatDate(issue.updated_at)}`)
            : el("p", { class: "board-meta" }, "まだ返信がありません。",
                el("a", { class: "board-first-reply", href: `${href}#reply` }, "最初の返信を書く ", el("span", { "aria-hidden": "true" }, "→")));
        return el("li", {}, el("h2", {}, el("a", { href }, issue.title)), el("p", { class: "board-excerpt" }, excerpt(issue)), replies);
    }

    function topicTabs(groups) {
        const views = groups.map(({ issues, empty }) => (issues.length > 0
            ? el("ul", { class: "board-topics" }, ...issues.map(topicItem))
            : el("p", { class: "board-status" }, empty)));
        const buttons = groups.map(({ label, issues }) => el("button", { type: "button" }, label, el("span", {}, String(issues.length))));
        function select(chosen) {
            groups.forEach((group, i) => {
                views[i].hidden = i !== chosen;
                if (i === chosen) buttons[i].setAttribute("aria-current", "true");
                else buttons[i].removeAttribute("aria-current");
            });
        }
        buttons.forEach((button, i) => button.addEventListener("click", () => {
            select(i);
            history.replaceState(null, "", location.pathname + groups[i].hash);
        }));
        select(Math.max(0, groups.findIndex(({ hash }) => hash && hash === location.hash)));
        return [el("div", { class: "board-tabs", role: "group", "aria-label": "議題の絞り込み" }, ...buttons), ...views];
    }

    async function showList() {
        const panel = topicPanel();
        writer.replaceChildren(writeButton("困りごとを書く", panel), panel.dialog);
        openByHash("#post", panel);
        root.replaceChildren(el("p", { class: "board-status" }, "読み込み中…"));
        const fetched = await get(`/issues?state=all&labels=${encodeURIComponent(LABEL)}&sort=updated&per_page=${PER_PAGE}`);
        const shown = fetched.filter(isBoardIssue);
        root.replaceChildren(...topicTabs([
            { label: "答えを募集中", hash: "", issues: shown.filter((issue) => issue.state === "open"), empty: "いまは、答えを募集中の議題はありません。" },
            { label: "解決済み", hash: SOLVED_HASH, issues: shown.filter(isSolved), empty: "解決済みの議題はまだありません。" },
        ]));
        if (fetched.length === PER_PAGE) {
            root.append(el("p", { class: "board-status" }, "続きは ", el("a", { href: LIST_ON_GITHUB }, "GitHub"), " で読めます。"));
        }
    }

    function author(item) {
        if (item.user.type === "Bot") return "匿名";
        if (item.author_association === "OWNER") return "運営";
        return item.user.login;
    }

    function post(item, title) {
        const name = author(item);
        const meta = el("p", { class: "board-meta" },
            name === "運営" ? el("span", { class: "board-owner" }, name) : name, `・${formatDate(item.created_at)}`);
        if (title && isSolved(item)) meta.append(" ", el("span", { class: "board-solved-mark" }, "解決済み"));
        return el("article", title ? { class: "board-topic" } : {}, ...(title ? [el("h1", {}, title)] : []), meta,
            cleanBody(item.body_html, item.html_url, name === "運営"));
    }

    const SVG_NS = "http://www.w3.org/2000/svg";
    const SHARE_ICON = ["M12 3v12", "M7.5 7.5 12 3l4.5 4.5",
        "M8.5 10H6.5a1.5 1.5 0 0 0-1.5 1.5v8A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-8a1.5 1.5 0 0 0-1.5-1.5h-2"];
    const COPIED_ICON = ["M5 12.5 10 17.5 19 7"];
    const PENCIL_ICON = ["M12 20h9", "M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"];
    const CLOSE_ICON = ["M6 6l12 12", "M18 6 6 18"];

    function icon(paths) {
        const svg = document.createElementNS(SVG_NS, "svg");
        svg.setAttribute("viewBox", "0 0 24 24");
        svg.setAttribute("aria-hidden", "true");
        for (const d of paths) {
            const path = document.createElementNS(SVG_NS, "path");
            path.setAttribute("d", d);
            svg.append(path);
        }
        return svg;
    }

    function shareLink(issue) {
        const url = `${SHARE_BASE}${issue.number}`;
        const label = el("span", { "aria-live": "polite" }, "共有");
        const button = el("button", { type: "button", class: "board-share-button", title: "この議題を共有" }, icon(SHARE_ICON), label);
        const fallback = el("p", { class: "board-share-fallback", hidden: "" });
        let timer;
        button.addEventListener("click", async () => {
            if (navigator.share && matchMedia("(pointer: coarse)").matches) {
                try {
                    await navigator.share({ title: issue.title, url });
                    return;
                } catch (e) {
                    if (e.name === "AbortError") return;
                }
            }
            try {
                await navigator.clipboard.writeText(url);
                button.firstChild.replaceWith(icon(COPIED_ICON));
                label.textContent = "コピーしました";
                clearTimeout(timer);
                timer = setTimeout(() => {
                    button.firstChild.replaceWith(icon(SHARE_ICON));
                    label.textContent = "共有";
                }, 2000);
            } catch {
                fallback.textContent = url;
                fallback.hidden = false;
            }
        });
        return { button, fallback };
    }

    function backLink(solved = false) {
        return el("p", { class: "board-back" }, el("a", { href: solved ? `./${SOLVED_HASH}` : "./" }, "← 議題の一覧"));
    }

    const CONTINUE_PLACEHOLDER = "例: ○○は解決したけど、△△がまだ困っている。";

    function continuePanel(issue) {
        return writePanel("topic", {
            heading: "関係する困りごとを書く",
            lead: el("p", { class: "board-continue-of" }, `「${issue.title}」の続き`),
            prefix: `「${issue.title}」（${REPO}#${issue.number}）の続きです。`,
            placeholder: CONTINUE_PLACEHOLDER,
            onPublished: openTopic,
            notes: [anonNote()],
        });
    }

    function continueBox(panel) {
        const button = el("button", { type: "button", class: "button", "aria-haspopup": "dialog" }, "この議題に関係する困りごとを投稿する");
        button.addEventListener("click", panel.open);
        return el("div", { class: "board-continue" }, el("p", {}, button),
            el("p", {}, "この議題に関係ない ",
                el("a", { class: "board-link", href: "./#post" }, "困りごとを投稿する ", el("span", { "aria-hidden": "true" }, "→"))));
    }

    async function showIssue(number) {
        root.replaceChildren(backLink(), el("p", { class: "board-status" }, "読み込み中…"));

        const replies = get(`/issues/${number}/comments?per_page=${PER_PAGE}`);
        replies.catch(() => {});
        let issue = null;
        try {
            issue = await get(`/issues/${number}`);
        } catch (e) {
            if (!(e instanceof ApiError && NOT_FOUND.has(e.status))) throw e;
        }
        if (!issue || !isBoardIssue(issue)) {
            setMeta("robots", "noindex");
            root.replaceChildren(backLink(), el("p", { class: "board-status" }, "この議題は見つかりませんでした。"));
            return;
        }
        renderIssue(issue, issue.comments > 0 ? await replies : []);
    }

    function openTopic(issue) {
        history.pushState(null, "", `?n=${issue.number}`);
        intro.hidden = true;
        renderIssue(issue, [], "載りました。");
        window.scrollTo(0, 0);
    }

    function renderIssue(issue, comments, notice) {
        document.title = `${issue.title}｜ハンドボール掲示板`;
        setCanonical(issue.number);
        const solved = isSolved(issue);
        const topic = post(issue, issue.title);
        describe(topic.querySelector(".board-body").textContent);
        let count = issue.comments;
        const heading = el("h2", { class: "board-replies-heading" }, `返信 ${count} 件`);
        const replies = el("ol", { class: "board-replies" }, ...comments.map((c) => el("li", {}, post(c))));
        const added = el("p", { class: "board-status" });
        const parts = [];
        if (SHARE_BASE) {
            const share = shareLink(issue);
            parts.push(el("div", { class: "board-nav" }, backLink(solved), share.button), share.fallback);
        } else {
            parts.push(backLink(solved));
        }
        if (notice) parts.push(el("p", { class: "board-status" }, notice));
        parts.push(topic, heading, replies, added);
        const more = issue.comments > comments.length;
        if (more) {
            parts.push(el("p", { class: "board-status" }, "続きは ", el("a", { href: issue.html_url }, "GitHub"), " で読めます。"));
        }

        function addReply(item) {
            const li = el("li", {}, post(item));
            replies.append(li);
            count += 1;
            heading.textContent = `返信 ${count} 件`;
            added.textContent = "載りました。";
            li.scrollIntoView({ block: "center" });
        }

        const panel = writePanel("reply", {
            heading: "返信する",
            issueNumber: issue.number,
            onPublished: more ? null : addReply,
            notes: [anonNote("ニックネーム付きなら ", githubLink(issue.html_url, "GitHub にログインして返信 "))],
        });
        const writing = [writeButton("返信する", panel), panel.dialog];
        if (anonEnabled() && solved) {
            const next = continuePanel(issue);
            parts.push(continueBox(next));
            writing.push(next.dialog);
        }
        root.replaceChildren(...parts);
        writer.replaceChildren(...writing);
        openByHash("#reply", panel);
    }

    const intro = document.querySelector("[data-board-intro]");
    const number = Number(new URLSearchParams(location.search).get("n"));
    const viewingIssue = Number.isInteger(number) && number > 0;
    setCanonical(viewingIssue ? number : null);
    intro.hidden = viewingIssue;
    window.addEventListener("popstate", () => location.reload());
    const run = viewingIssue ? showIssue(number) : showList();
    run.catch(() => {
        if (viewingIssue) setMeta("robots", "noindex");
        showFailure();
    }).finally(() => root.removeAttribute("aria-busy"));
})();
