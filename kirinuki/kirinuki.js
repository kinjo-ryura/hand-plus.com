import {
    COMPETITION_ID,
    CONSULT,
    EXCLUDED_VIDEOS,
    RULES,
    SCENE_NOTE,
    clockText,
    copyText,
    formatDuration,
    gameLabel,
    goalsByNumber,
    jumpUrl,
    mergeScorers,
    playerLabel,
    rangeText,
    scenesByNumber,
    scorersOf,
    scorersOfMatch,
    segments,
    startOf,
    sideOf,
    teamGroupsOf,
    totalSeconds,
    videoIdOf,
    watchUrl,
} from "./clips.js";
import { assistantRow, button, el, startChat } from "../chat.js";

const RAW_BASE = "https://raw.githubusercontent.com/kinjo-ryura/handball-match-data/main";

const root = document.getElementById("kirinuki");
const POST_BASE = root?.dataset.consultPost ?? "";
const SITEKEY = root?.dataset.consultSitekey ?? "";
const matches = new Map();
const sceneDocs = new Map();
const views = [];
let entries = null;
let entriesLoading = null;
let renderId = 0;

async function fetchJson(path) {
    const res = await fetch(`${RAW_BASE}/${path}`);
    if (!res.ok) throw new Error(`${res.status} ${path}`);
    return res.json();
}

const openGroups = new Map();

async function loadEntries() {
    const index = await fetchJson("competitions/index.json");
    const comp = (index.competitions ?? []).find((c) => c.id === COMPETITION_ID);
    const lists = await Promise.all((comp?.divisions ?? []).map(async (div) => {
        const list = await fetchJson(`competitions/${div.id}.json`);
        return (list.matches ?? [])
            .filter((m) => m.hasVideo)
            .map((m) => ({ ...m, label: gameLabel(m, div.title), stage: `${div.title ?? ""}${m.round ?? ""}` }));
    }));
    return lists.flat().sort((a, b) => a.date.localeCompare(b.date) || a.slug.localeCompare(b.slug));
}

function ensureEntries() {
    if (!entriesLoading) {
        entriesLoading = loadEntries().then((list) => { entries = list; });
        entriesLoading.catch(() => { entriesLoading = null; });
    }
    return entriesLoading;
}

function loadMatch(slug) {
    if (!matches.has(slug)) {
        const loading = fetchJson(`matches/${slug}.json`);
        loading.catch(() => matches.delete(slug));
        matches.set(slug, loading);
    }
    return matches.get(slug);
}

function loadScenes(slug) {
    if (!sceneDocs.has(slug)) {
        const loading = fetch(`${RAW_BASE}/scenes/${slug}.json`).then((res) => (res.ok ? res.json() : null));
        loading.catch(() => sceneDocs.delete(slug));
        sceneDocs.set(slug, loading);
    }
    return sceneDocs.get(slug);
}

async function loadGame(entry) {
    const match = await loadMatch(entry.slug);
    const videoId = videoIdOf(match);
    return { entry, match, videoId, usable: Boolean(videoId) && !EXCLUDED_VIDEOS.has(videoId) };
}

function heading(text) {
    const h = el("h2", null, text);
    h.tabIndex = -1;
    return h;
}

function begin() {
    const id = ++renderId;
    return () => id === renderId;
}

function show(...nodes) {
    root.replaceChildren(...nodes);
    root.querySelector("h2")?.focus();
}

function depth() {
    return typeof history.state?.kirinuki === "number" ? history.state.kirinuki : 0;
}

function go(render) {
    const next = views.length ? depth() + 1 : 0;
    views.length = next;
    views.push(render);
    if (next === 0) history.replaceState({ kirinuki: 0 }, "");
    else history.pushState({ kirinuki: next }, "");
    render();
}

window.addEventListener("popstate", (event) => {
    const i = event.state?.kirinuki;
    if (typeof i === "number" && views[i]) views[i]();
});

function linkButton(text, onClick) {
    return button("text-button", text, onClick);
}

function nav() {
    const box = el("div", "kirinuki-back");
    const d = depth();
    if (d >= 1) box.append(linkButton("← 戻る", () => history.back()));
    if (d >= 2) box.append(linkButton("最初から", () => history.go(-d)));
    return box;
}

function option(main, sub, onClick, className = "kirinuki-option") {
    const b = el("button", className);
    b.type = "button";
    b.append(el("span", "kirinuki-option-main", main));
    if (sub) b.append(el("span", "kirinuki-option-sub", sub));
    b.addEventListener("click", onClick);
    return b;
}

function copyBox(lines, text) {
    const label = "コピー";
    const b = el("button", "kirinuki-copybox-button", label);
    b.type = "button";
    b.addEventListener("click", async () => {
        try {
            await navigator.clipboard.writeText(text);
            b.textContent = "コピーしました";
        } catch {
            b.textContent = "コピーできませんでした";
        }
        setTimeout(() => { b.textContent = label; }, 2000);
    });
    const body = el("div", "kirinuki-copybox-lines");
    for (const line of lines) {
        const row = el("div");
        row.append(line);
        body.append(row);
    }
    const box = el("div", "kirinuki-copybox");
    box.append(body, b);
    return box;
}

function external(href, text) {
    const a = el("a", null, text);
    a.href = href;
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    return a;
}

function failed() {
    show(heading("読み込めませんでした"), nav(), el("p", null, "時間をおいて、ページを開き直してください。"));
}

function withEntries(title, render) {
    return async () => {
        if (!entries) {
            const live = begin();
            show(heading(title), nav(), el("p", "kirinuki-note", "読み込んでいます…"));
            try {
                await ensureEntries();
            } catch {
                if (live()) failed();
                return;
            }
            if (!live()) return;
        }
        render();
    };
}

function showStart() {
    begin();
    const list = el("div", "kirinuki-options");
    list.append(option("好きなチームから選ぶ", null, () => go(withEntries("チームを選ぶ", showTeams)), "kirinuki-choice"));
    list.append(option("試合から選ぶ", null, () => go(withEntries("試合を選ぶ", showMatches)), "kirinuki-choice"));
    if (POST_BASE && SITEKEY) {
        list.append(option("AI アシスタントに相談する", null, () => go(consultView()), "kirinuki-choice"));
    }
    show(heading("何から選びますか"), list);
}

function showTeams() {
    begin();
    const groups = teamGroupsOf(entries).map(({ title, teams }) => {
        const list = el("div", "kirinuki-options kirinuki-grid");
        for (const team of teams) list.append(option(team, null, () => go(() => showPlayers(team))));
        return { title, count: `${teams.length} チーム`, list };
    });
    show(heading("チームを選ぶ"), nav(), ...groupBlocks("teams", groups, []));
}

async function showPlayers(team) {
    const live = begin();
    show(heading(team), nav(), el("p", "kirinuki-note", "読み込んでいます…"));
    let games;
    try {
        const own = entries.filter((e) => e.homeTeamName === team || e.awayTeamName === team);
        games = (await Promise.all(own.map(loadGame)))
            .filter((g) => g.usable)
            .map((g) => ({ ...g, scorers: scorersOf(g.match, sideOf(g.match, team)) }));
    } catch {
        if (live()) failed();
        return;
    }
    if (!live()) return;
    const players = mergeScorers(games);
    const nodes = [heading(team), nav()];
    if (!players.length) {
        nodes.push(el("p", null, "切り抜ける試合の得点がありません。"));
    } else {
        const list = el("div", "kirinuki-options");
        for (const p of players) {
            list.append(option(playerLabel(p), `${p.total} 得点`, () => go(() => showTeamResult(team, p))));
        }
        nodes.push(el("p", "kirinuki-note", "選手を選ぶと、その選手の得点の場面の時間を出します。"), list);
    }
    show(...nodes);
}

function matchOption(entry) {
    const b = el("button", "kirinuki-option kirinuki-match");
    b.type = "button";
    b.setAttribute("aria-label", `${entry.homeTeamName} 対 ${entry.awayTeamName}`);
    b.append(
        el("span", "kirinuki-match-home", entry.homeTeamShortName ?? entry.homeTeamName),
        el("span", "kirinuki-match-vs", "vs"),
        el("span", "kirinuki-match-away", entry.awayTeamShortName ?? entry.awayTeamName),
    );
    b.addEventListener("click", () => go(() => showMatchPlayers(entry)));
    return b;
}

function groupBlocks(view, groups, defaultOpen) {
    if (!openGroups.has(view)) openGroups.set(view, new Set(defaultOpen));
    const open = openGroups.get(view);
    return groups.map(({ title, count, list }) => {
        const block = el("details", "kirinuki-round");
        block.open = open.has(title);
        block.addEventListener("toggle", () => (block.open ? open.add(title) : open.delete(title)));
        const summary = el("summary");
        summary.append(el("span", null, title), el("span", "kirinuki-round-count", count));
        block.append(summary, list);
        return block;
    });
}

function showMatches() {
    begin();
    const stages = new Map();
    for (const entry of entries) {
        if (!stages.has(entry.stage)) stages.set(entry.stage, []);
        stages.get(entry.stage).push(entry);
    }
    const groups = [...stages].map(([stage, games]) => {
        const list = el("div", "kirinuki-options kirinuki-grid");
        for (const entry of games) list.append(matchOption(entry));
        return { title: stage, count: `${games.length} 試合`, list };
    });
    show(heading("試合を選ぶ"), nav(), ...groupBlocks("matches", groups, [...stages.keys()].slice(-1)));
}

async function showMatchPlayers(entry) {
    const live = begin();
    show(heading(entry.label), nav(), el("p", "kirinuki-note", "読み込んでいます…"));
    let game;
    try {
        game = await loadGame(entry);
    } catch {
        if (live()) failed();
        return;
    }
    if (!live()) return;
    const nodes = [heading(entry.label), nav()];
    const scorers = game.usable ? scorersOfMatch(game.match) : [];
    if (!game.usable) {
        nodes.push(el("p", null, "この試合は、大会の切り抜きガイドラインで切り抜きの対象外です。"));
    } else if (!scorers.length) {
        nodes.push(el("p", null, "この試合の得点がありません。"));
    } else {
        const list = el("div", "kirinuki-options");
        for (const s of scorers) {
            list.append(option(playerLabel(s), `${s.goals.length} 得点・${s.team}`, () => go(() => showMatchResult(game, s))));
        }
        nodes.push(el("p", "kirinuki-note", "選手を選ぶと、その選手の得点の場面の時間を出します。"), list);
    }
    show(...nodes);
}

function gameBlock({ game, goals, scenes = [] }, { detail = false } = {}) {
    const segs = segments([...goals, ...scenes]);
    const block = el("section", "kirinuki-game");
    block.append(el("h3", null, game.entry.label));
    if (detail) {
        const picked = el("ul", "kirinuki-picked");
        const line = (g, text) => {
            const li = el("li");
            li.append(external(jumpUrl(game.videoId, startOf(g)), clockText(g.clock)), text);
            picked.append(li);
        };
        for (const g of goals) {
            const who = g.player ? playerLabel(g.player) : "選手不明";
            line(g, `　${who}（${g.team}）　${g.home}-${g.away}`);
        }
        for (const s of scenes) {
            line(s, `　${playerLabel(s.player)}（${s.team}）　${s.kind}の候補`);
        }
        block.append(picked);
    }
    if (scenes.length) block.append(el("p", "kirinuki-note", SCENE_NOTE));
    block.append(copyBox([
        external(watchUrl(game.videoId), watchUrl(game.videoId)),
        ...segs.map((seg) => external(jumpUrl(game.videoId, seg.start), rangeText(seg))),
    ], copyText(game.videoId, segs)));
    block.append(el("p", "kirinuki-total", `${segs.length} 場面・合計 ${formatDuration(totalSeconds(segs))}`));
    return { block, seconds: totalSeconds(segs), count: segs.length };
}

function rulesBlock(summary, warn) {
    const box = el("section", "kirinuki-rules");
    box.append(el("h3", null, "上記を切り抜いた場合の合計"));
    box.append(el("p", "kirinuki-summary", summary));
    if (warn) box.append(el("p", "kirinuki-warn", warn));
    box.append(el("h3", null, "投稿するときの決まり"));
    const list = el("ul");
    list.append(el("li", null, `1 本 ${formatDuration(RULES.maxClipSeconds)}まで。同じ試合から切り抜くのは合計 ${formatDuration(RULES.maxMatchSeconds)}まで`));
    list.append(el("li", null, "投稿に、次の 2 行と配信の URL を入れる（X では、配信の URL は返信に入れてもよい）"));
    list.append(el("li", null, `投稿できるのは ${RULES.periodEnd}まで`));
    box.append(list);
    const text = RULES.requiredText.join("\n");
    box.append(copyBox(RULES.requiredText, text));
    const more = el("p", "kirinuki-note");
    more.append(external(RULES.guidelineURL, "大会の切り抜きガイドライン"), "（日本ハンドボール協会）");
    box.append(more);
    return box;
}

function resultNodes(parts, options) {
    const blocks = parts.map((part) => gameBlock(part, options));
    const seconds = blocks.reduce((sum, b) => sum + b.seconds, 0);
    const count = blocks.reduce((sum, b) => sum + b.count, 0);
    const summary = `${blocks.length} 試合・${count} 場面・合計 ${formatDuration(seconds)}`;
    const warn = seconds > RULES.maxClipSeconds
        ? `合計が ${formatDuration(RULES.maxClipSeconds)}を超えています。1 本 ${formatDuration(RULES.maxClipSeconds)}までなので、分けるか場面を減らしてください。`
        : null;
    return [...blocks.map((b) => b.block), rulesBlock(summary, warn)];
}

function showTeamResult(team, player) {
    begin();
    const parts = [...player.games].sort((a, b) => a.game.entry.date.localeCompare(b.game.entry.date));
    show(heading(`${playerLabel(player)}（${team}）`), nav(), ...resultNodes(parts));
}

function showMatchResult(game, scorer) {
    begin();
    show(heading(`${playerLabel(scorer)}（${scorer.team}）`), nav(), ...resultNodes([{ game, goals: scorer.goals }]));
}

const CONSULT_ERRORS = {
    turnstile: "確認が済んでいませんでした。少し待ってから、もう一度送ってください。",
    unavailable: "今は相談できません。時間をおいて試すか、チームや試合から選んでください。",
};

async function picksParts(picks) {
    await ensureEntries();
    const parts = [];
    for (const pick of picks) {
        const entry = entries.find((e) => e.slug === pick.game);
        if (!entry) continue;
        const game = await loadGame(entry);
        if (!game.usable) continue;
        const goals = goalsByNumber(game.match, Array.isArray(pick.goals) ? pick.goals : []);
        const wanted = Array.isArray(pick.scenes) ? pick.scenes : [];
        const scenes = wanted.length ? scenesByNumber(game.match, await loadScenes(entry.slug).catch(() => null), wanted) : [];
        if (goals.length || scenes.length) parts.push({ game, goals, scenes });
    }
    return parts.sort((a, b) => a.game.entry.date.localeCompare(b.game.entry.date) || a.game.entry.slug.localeCompare(b.game.entry.slug));
}

function consultView() {
    return startChat({
        url: `${POST_BASE}/kirinuki`,
        sitekey: SITEKEY,
        errors: CONSULT_ERRORS,
        ...CONSULT,
        greeting: "作りたい切り抜きを教えてください。大会の得点の一覧と、守りの場面の候補から場面を選んで、時間を出します。",
        waiting: "場面を選んでいます…",
        pack: ({ reply, picks }) => ({ reply, picks }),
        async accept({ reply, picks }) {
            try {
                return { reply, picks, parts: picks.length ? await picksParts(picks) : null };
            } catch {
                return { reply, picks, parts: null, failed: true };
            }
        },
        answerRows(answer, messages) {
            const latest = answer === messages.findLast((m) => m.parts);
            const says = answer.failed ? [answer.reply, "場面を読み込めませんでした。時間をおいて、もう一度試してください。"] : [answer.reply];
            return [assistantRow(...says), ...(latest ? resultRows(answer.parts) : [])];
        },
        render({ log, form, busy, last }) {
            begin();
            const privacy = el("p", "kirinuki-note kirinuki-privacy", "書いた内容は、場面を選ぶために AI アシスタントに送ります。分析に使うことがあります。");
            const nodes = [privacy, heading("AI アシスタントに相談する"), nav(), log];
            if (form) {
                nodes.push(form({
                    label: "作りたい切り抜き",
                    sendLabel: last ? "続けて相談する" : "相談する",
                    placeholder: last ? "" : "決勝の後半の得点を全部\n準決勝で同点に追いついた得点\n最後の 5 分の得点",
                }).node);
            } else if (!busy) {
                const end = el("p", "kirinuki-note", "相談はここまでです。続けるときは、最初からやり直してください。");
                nodes.push(end, linkButton("最初からやり直す", () => go(consultView())));
            }
            show(...nodes);
        },
    });
}

function resultRows(parts) {
    return resultNodes(parts, { detail: true }).map((node) => {
        node.classList.add("chat-assistant");
        return assistantRow(node);
    });
}

function start() {
    if (!root) return;
    ensureEntries();
    go(showStart);
    root.removeAttribute("aria-busy");
}

start();
