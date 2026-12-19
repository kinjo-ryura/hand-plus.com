export const COMPETITION_ID = "nihon-senshuken-2026";

export const BEFORE_SECONDS = 6;
export const AFTER_SECONDS = 1;
export const AFTER_WHISTLE_SECONDS = 1;
export const SCENE_BEFORE_SECONDS = 8;
const STOP_SECONDS = { afterGoal: 8, longest: 25, nearest: 3 };

export const SCENE_KINDS = { block: "ブロック", passCut: "パスカット", save: "セーブ", defense: "ディフェンス" };
export const SCENE_NOTE = "守りの場面は、自動で拾った候補です。外れも混ざるので、開いて確かめてください。";

export const RULES = {
    maxClipSeconds: 180,
    maxMatchSeconds: 600,
    requiredText: ["#ハンド日本選手権2026", "切り抜き元：日本ハンドボール協会公式配信"],
    periodEnd: "2027年1月11日",
    guidelineURL: "https://www.handball.or.jp/game/2026/nihon_senshuken_news_detail.html?c=50&article_idno=1844",
};

export const EXCLUDED_VIDEOS = new Set(["T9LJxI8DjQc", "2r-HaoOjUls"]);

export function videoIdOf(match) {
    const conf = match?.match?.configuration;
    if (conf?.kind !== "video") return null;
    const src = conf.video?.source;
    return src?.provider === "youtube" && src.externalID ? src.externalID : null;
}

export function sideOf(match, teamName) {
    for (const side of ["home", "away"]) {
        if (match?.teams?.[side]?.name === teamName) return side;
    }
    return null;
}

export function goalsOf(match, side) {
    const out = [];
    for (const fact of match?.facts ?? []) {
        const play = fact.payload?.kind === "play" ? fact.payload.play : null;
        if (!play || play.kind !== "goal" || play.teamKey !== side) continue;
        const seconds = play.anchor?.videoClock?.elapsedSeconds;
        if (typeof seconds !== "number") continue;
        const whistle = play.whistleVideoElapsedSeconds;
        out.push({ seconds, whistle: typeof whistle === "number" ? whistle : null, playerKey: play.playerKey ?? null });
    }
    return out.sort((a, b) => a.seconds - b.seconds);
}

export const CONSULT = { questionMax: 300, turnsMax: 5 };

const PERIOD_STARTS = [0, 30 * 60, 60 * 60, 65 * 60];
const PERIOD_NAMES = ["前半", "後半", "延長前半", "延長後半"];

function controlSpans(match, kind) {
    const out = [];
    for (const fact of match?.facts ?? []) {
        const control = fact.payload?.kind === "control" ? fact.payload.control : null;
        if (!control || control.kind !== kind) continue;
        const start = control.anchor?.videoClock?.elapsedSeconds;
        const end = control.anchor?.endVideoElapsedSeconds;
        if (typeof start === "number" && typeof end === "number") out.push({ start, end });
    }
    return out.sort((a, b) => a.start - b.start);
}

export function matchClock(match) {
    const phases = controlSpans(match, "phaseStart").slice(0, PERIOD_STARTS.length);
    const stoppages = controlSpans(match, "stoppage");
    return (t) => {
        for (const [i, p] of phases.entries()) {
            if (t < p.start || t > p.end) continue;
            const stopped = stoppages.reduce((sum, s) => sum + Math.max(0, Math.min(s.end, t) - Math.max(s.start, p.start)), 0);
            return { period: i, seconds: PERIOD_STARTS[i] + (t - p.start) - stopped };
        }
        return null;
    };
}

export function clockText(clock) {
    return clock ? `${PERIOD_NAMES[clock.period]} ${formatClock(clock.seconds)}` : "時計なし";
}

export function allGoalsOf(match) {
    const players = new Map();
    for (const side of ["home", "away"]) {
        for (const p of match?.teams?.[side]?.players ?? []) players.set(`${side}:${p.key}`, p);
    }
    const clock = matchClock(match);
    const goals = [...goalsOf(match, "home").map((g) => ({ ...g, side: "home" })), ...goalsOf(match, "away").map((g) => ({ ...g, side: "away" }))]
        .sort((a, b) => a.seconds - b.seconds);
    const score = { home: 0, away: 0 };
    return goals.map((g, i) => {
        score[g.side] += 1;
        const p = players.get(`${g.side}:${g.playerKey}`);
        return {
            ...g,
            no: i + 1,
            team: match.teams[g.side].name,
            player: p ? { id: playerId(p), name: p.name ?? null, jersey: p.jerseyNumber ?? null } : null,
            home: score.home,
            away: score.away,
            clock: clock(g.seconds),
        };
    });
}

function nextGoalFinder(match, goals) {
    const starts = controlSpans(match, "phaseStart").map((p) => p.start);
    let prev = null;
    const windows = goals.map((g) => {
        const since = Math.max(0, prev ? prev.seconds + STOP_SECONDS.afterGoal : 0, ...starts.filter((s) => s < g.seconds));
        const attacking = prev && prev.side !== g.side && !starts.some((s) => s > prev.seconds && s < g.seconds);
        prev = g;
        return { goal: g, attacking, from: Math.max(since, g.seconds - STOP_SECONDS.longest), to: g.seconds - STOP_SECONDS.nearest };
    });
    return (side, seconds) => {
        const g = windows.find((w) => !w.attacking && w.goal.side === side && w.from <= seconds && seconds <= w.to)?.goal;
        return g ? { no: g.no, seconds: g.seconds, home: g.home, away: g.away } : null;
    };
}

export function scenesOf(match, doc, goals = allGoalsOf(match)) {
    const players = new Map();
    for (const side of ["home", "away"]) {
        for (const p of match?.teams?.[side]?.players ?? []) players.set(`${side}:${p.key}`, p);
    }
    const clock = matchClock(match);
    const nextGoal = nextGoalFinder(match, goals);
    const out = [];
    for (const [i, s] of (Array.isArray(doc?.scenes) ? doc.scenes : []).entries()) {
        const seconds = s?.videoElapsedSeconds;
        const p = players.get(`${s?.teamKey}:${s?.playerKey}`);
        if (typeof seconds !== "number" || !Object.hasOwn(SCENE_KINDS, s.kind) || !p) continue;
        out.push({
            no: i + 1,
            seconds,
            whistle: null,
            before: SCENE_BEFORE_SECONDS,
            side: s.teamKey,
            team: match.teams[s.teamKey].name,
            player: { id: playerId(p), name: p.name ?? null, jersey: p.jerseyNumber ?? null },
            kind: SCENE_KINDS[s.kind],
            clock: clock(seconds),
            nextGoal: nextGoal(s.teamKey, seconds),
        });
    }
    return out;
}

export function scenesByNumber(match, doc, numbers) {
    const wanted = new Set(numbers);
    return scenesOf(match, doc).filter((s) => wanted.has(s.no));
}

export function scorersOfMatch(match) {
    const byId = new Map();
    for (const g of allGoalsOf(match)) {
        if (!g.player) continue;
        const id = `${g.side}|${g.player.id}`;
        if (!byId.has(id)) byId.set(id, { id, name: g.player.name, jersey: g.player.jersey, team: g.team, goals: [] });
        byId.get(id).goals.push(g);
    }
    return [...byId.values()].sort((a, b) => b.goals.length - a.goals.length || (a.jersey ?? 999) - (b.jersey ?? 999));
}

export function goalsByNumber(match, numbers) {
    const wanted = new Set(numbers);
    return allGoalsOf(match).filter((g) => wanted.has(g.no));
}

export function playerId(player) {
    return `${player.jerseyNumber ?? ""}|${player.name ?? ""}`;
}

export function scorersOf(match, side) {
    const players = new Map((match?.teams?.[side]?.players ?? []).map((p) => [p.key, p]));
    const byId = new Map();
    for (const goal of goalsOf(match, side)) {
        const player = players.get(goal.playerKey);
        if (!player) continue;
        const id = playerId(player);
        if (!byId.has(id)) byId.set(id, { id, name: player.name ?? null, jersey: player.jerseyNumber ?? null, goals: [] });
        byId.get(id).goals.push(goal);
    }
    return [...byId.values()];
}

export function mergeScorers(games) {
    const byId = new Map();
    for (const game of games) {
        for (const s of game.scorers) {
            if (!byId.has(s.id)) byId.set(s.id, { id: s.id, name: s.name, jersey: s.jersey, total: 0, games: [] });
            const entry = byId.get(s.id);
            entry.total += s.goals.length;
            entry.games.push({ game, goals: s.goals });
        }
    }
    return [...byId.values()].sort((a, b) => b.total - a.total || (a.jersey ?? 999) - (b.jersey ?? 999));
}

export function playerLabel(player) {
    const number = player.jersey == null ? "" : `#${player.jersey}`;
    return [number, player.name].filter(Boolean).join(" ");
}

export function startOf(g, before = BEFORE_SECONDS) {
    return Math.floor(Math.max(0, g.seconds - (g.before ?? before)));
}

export function segments(goals, { before = BEFORE_SECONDS, after = AFTER_SECONDS, afterWhistle = AFTER_WHISTLE_SECONDS } = {}) {
    const times = new Set(goals.map((g) => g.seconds));
    const raw = [...goals]
        .sort((a, b) => a.seconds - b.seconds)
        .map((g) => {
            let end = g.seconds + after;
            if (g.whistle != null) end = Math.max(end, g.whistle + afterWhistle);
            if (g.nextGoal && times.has(g.nextGoal.seconds)) end = Math.max(end, g.nextGoal.seconds);
            return { start: startOf(g, before), end: Math.ceil(end) };
        });
    const merged = [];
    for (const seg of raw) {
        const last = merged[merged.length - 1];
        if (last && seg.start <= last.end) last.end = Math.max(last.end, seg.end);
        else merged.push({ ...seg });
    }
    return merged;
}

export function totalSeconds(segs) {
    return segs.reduce((sum, s) => sum + (s.end - s.start), 0);
}

export function formatClock(seconds) {
    const s = Math.max(0, Math.round(seconds));
    const h = Math.floor(s / 3600);
    const m = Math.floor((s % 3600) / 60);
    const sec = String(s % 60).padStart(2, "0");
    return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${sec}` : `${m}:${sec}`;
}

export function rangeText(seg) {
    return `${formatClock(seg.start)}–${formatClock(seg.end)}`;
}

export function formatDuration(seconds) {
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m === 0) return `${s} 秒`;
    return s === 0 ? `${m} 分` : `${m} 分 ${s} 秒`;
}

export function watchUrl(videoId) {
    return `https://www.youtube.com/watch?v=${videoId}`;
}

export function jumpUrl(videoId, seconds) {
    return `https://youtu.be/${videoId}?t=${seconds}`;
}

export function copyText(videoId, segs) {
    return [watchUrl(videoId), ...segs.map(rangeText)].join("\n");
}

export function gameLabel(entry, divisionTitle) {
    const stage = `${divisionTitle ?? ""}${entry.round ?? ""}`;
    const teams = `${entry.homeTeamName}vs${entry.awayTeamName}`;
    return stage ? `${stage} ${teams}` : teams;
}

export function shortDate(iso) {
    const d = new Date(iso);
    return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

export function goalTable(games) {
    const lines = [];
    const counts = {};
    const sceneCounts = {};
    for (const game of games) {
        const goals = allGoalsOf(game.match);
        counts[game.slug] = goals.length;
        lines.push(`## 試合 ${game.slug}: ${game.label}（${shortDate(game.date)}）`);
        lines.push(`H=${game.match.teams.home.name} A=${game.match.teams.away.name}`);
        let level = false;
        for (const g of goals) {
            const who = g.player ? playerLabel(g.player) : "選手不明";
            const turn = g.home === g.away ? " 同点" : level ? " 勝ち越し" : "";
            lines.push(`${g.no} ${clockText(g.clock)} ${g.side === "home" ? "H" : "A"} ${who} ${g.home}-${g.away}${turn}`);
            level = g.home === g.away;
        }
        const scenes = scenesOf(game.match, game.scenes, goals);
        if (!scenes.length) continue;
        sceneCounts[game.slug] = Math.max(...scenes.map((s) => s.no));
        lines.push("守りの場面の候補:");
        for (const s of scenes) {
            const next = s.nextGoal ? ` →得点${s.nextGoal.no}（${s.nextGoal.home}-${s.nextGoal.away}）` : "";
            lines.push(`D${s.no} ${clockText(s.clock)} ${s.side === "home" ? "H" : "A"} ${playerLabel(s.player)} ${s.kind}${next}`);
        }
    }
    return { text: lines.join("\n"), counts, sceneCounts };
}

export const TEAM_GROUPS = ["リーグH", "大学", "その他"];

export function teamGroupsOf(entries) {
    const shortNamed = new Set();
    for (const e of entries) {
        if (e.homeTeamShortName) shortNamed.add(e.homeTeamName);
        if (e.awayTeamShortName) shortNamed.add(e.awayTeamName);
    }
    const groups = new Map(TEAM_GROUPS.map((title) => [title, []]));
    for (const name of teamsOf(entries)) {
        const title = shortNamed.has(name) ? "リーグH" : name.endsWith("大学") ? "大学" : "その他";
        groups.get(title).push(name);
    }
    return [...groups].filter(([, teams]) => teams.length).map(([title, teams]) => ({ title, teams }));
}

export function teamsOf(entries) {
    const seen = new Set();
    const out = [];
    for (const e of entries) {
        for (const name of [e.homeTeamName, e.awayTeamName]) {
            if (name && !seen.has(name)) {
                seen.add(name);
                out.push(name);
            }
        }
    }
    return out;
}
