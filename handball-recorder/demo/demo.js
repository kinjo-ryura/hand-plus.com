import init, { requiredIdCount, buildMatchView } from './wasm/handball_toolkit_wasm.js';

const RAW_BASE = 'https://raw.githubusercontent.com/kinjo-ryura/handball-match-data/main';

const DEFAULT_SLUG = '2025-12-20-f352ea46';

const MATCH = { kind: 'match', param: 'match', pagePath: 'match', path: '/matches/', indexPath: '/matches/index.json' };
const HIGHLIGHT = { kind: 'highlight', param: 'highlight', pagePath: 'highlight', path: '/highlights/', indexPath: '/highlights/index.json' };

const APP_SCHEME = 'handballrecorder';

const SLUG_PATTERN = /^[A-Za-z0-9][A-Za-z0-9-]{0,63}$/;

function requestedTarget() {
    const preset = root ? root.dataset : {};
    const params = new URLSearchParams(location.search);
    if (preset.demoList !== undefined || params.has('list')) return { source: MATCH, list: true };
    for (const source of [HIGHLIGHT, MATCH]) {
        const raw = preset[source.param] || params.get(source.param);
        if (raw) return { source, slug: SLUG_PATTERN.test(raw) ? raw : null };
    }
    return { source: MATCH, slug: DEFAULT_SLUG };
}

const SEEK_OFFSET_SECONDS = 3;

const PLAYBACK_LEAD_IN_SECONDS = 4;
const PLAYBACK_TAIL_SECONDS = 2;
const PLAYBACK_POLL_MS = 250;
const SEEK_SETTLE_WINDOW_SECONDS = 1;

const ERROR_MESSAGES = {
    invalidJson: '試合データの形式を読み取れませんでした（データが壊れている可能性があります）。',
    decode: '試合データの内容を変換できませんでした。',
    insufficientNewIds: '内部エラーが発生しました（ID の生成数が不足）。',
    invalidUuid: '内部エラーが発生しました（ID の形式が不正）。',
};
const NETWORK_MESSAGE = 'データの取得に失敗しました。ネットワーク接続を確認して、もう一度お試しください。';
const GENERIC_MESSAGE = '予期しないエラーが発生しました。';
const NOT_FOUND_MESSAGES = {
    match: 'この試合は見つかりませんでした。URL が正しくないか、配信が終了した可能性があります。',
    highlight: 'このハイライトは見つかりませんでした。URL が正しくないか、配信が終了した可能性があります。',
};

class FetchError extends Error {
    constructor(url, status) {
        super(status ? url + ' (' + status + ')' : url);
        this.status = status || null;
    }
}

let root = null;
let els = null;

async function fetchText(url) {
    let res;
    try {
        res = await fetch(url);
    } catch (_) {
        throw new FetchError(url, null);
    }
    if (!res.ok) {
        throw new FetchError(url, res.status);
    }
    return res.text();
}

export function describeError(err) {
    console.error('[demo]', err);
    if (err instanceof FetchError) {
        return { message: NETWORK_MESSAGE, detail: String(err.message) };
    }
    if (err && typeof err.message === 'string') {
        try {
            const parsed = JSON.parse(err.message);
            if (parsed && parsed.code && ERROR_MESSAGES[parsed.code]) {
                return { message: ERROR_MESSAGES[parsed.code], detail: err.message };
            }
        } catch (_) {
        }
    }
    return { message: GENERIC_MESSAGE, detail: err && err.message ? String(err.message) : String(err) };
}

function setStatus(text) {
    els.status.textContent = text;
    els.status.style.display = text ? '' : 'none';
}

let hasOwnHeading = false;

function useOwnHeading({ source, slug }) {
    if (!els.heading || !els.heading.querySelector('h1')) return false;
    if (els.heading.hasAttribute('aria-busy') && (source !== MATCH || slug !== DEFAULT_SLUG)) return false;
    els.heading.removeAttribute('aria-busy');
    return true;
}

function setHeading(...nodes) {
    if (!els.heading) return;
    els.heading.replaceChildren(...nodes);
    els.heading.removeAttribute('aria-busy');
}

function showError(err) {
    const { message, detail } = describeError(err);
    if (!hasOwnHeading) setHeading();
    els.result.innerHTML = '';
    els.result.removeAttribute('aria-busy');
    els.videoWrap.hidden = true;
    hideAppOpen();
    setStatus('');
    const box = document.createElement('div');
    box.className = 'demo-error';
    box.textContent = message;
    if (detail) {
        const d = document.createElement('span');
        d.className = 'detail';
        d.textContent = detail;
        box.appendChild(d);
    }
    els.result.appendChild(box);
}

const YT_API_KEY = '__handballDemoYouTubeApi';
function loadYouTubeApi() {
    if (window[YT_API_KEY]) return window[YT_API_KEY];
    window[YT_API_KEY] = new Promise((resolve) => {
        if (window.YT && window.YT.Player) {
            resolve(window.YT);
            return;
        }
        const prev = window.onYouTubeIframeAPIReady;
        window.onYouTubeIframeAPIReady = () => {
            if (typeof prev === 'function') prev();
            resolve(window.YT);
        };
        const tag = document.createElement('script');
        tag.src = 'https://www.youtube.com/iframe_api';
        document.head.appendChild(tag);
    });
    return window[YT_API_KEY];
}

let player = null;
let playerVideoId = null;

async function setupVideo(videoId) {
    if (!videoId) {
        els.videoWrap.hidden = true;
        return null;
    }
    els.videoWrap.hidden = false;
    const YT = await loadYouTubeApi();
    if (player) {
        if (videoId !== playerVideoId) {
            player.cueVideoById(videoId);
            playerVideoId = videoId;
        }
        return videoId;
    }
    await new Promise((resolve) => {
        player = new YT.Player(els.videoMount, {
            videoId,
            playerVars: { playsinline: 1, rel: 0, modestbranding: 1, origin: location.origin },
            events: { onReady: () => resolve() },
        });
    });
    playerVideoId = videoId;
    return videoId;
}

function seekPlayer(seconds) {
    if (!player) return false;
    player.seekTo(seconds, true);
    player.playVideo();
    return true;
}

function revealVideo() {
    if (!els.videoWrap || els.videoWrap.hidden) return;
    const r = els.videoWrap.getBoundingClientRect();
    if (r.top >= 0 && r.bottom <= window.innerHeight) return;
    els.videoWrap.scrollIntoView({ block: 'start' });
}

function seekTo(seconds) {
    if (!player) return;
    revealVideo();
    seekPlayer(seconds);
}

function onResultClick(event) {
    const row = event.target.closest('.seekable');
    if (!row || row.dataset.videoSec == null) return;

    tapHintDone = true;
    for (const tap of els.result.querySelectorAll('.tl-tap')) {
        tap.closest('.tl-hint').classList.remove('tl-hint');
        tap.remove();
    }

    const index = row.dataset.factId ? clipIndexOfFact(row.dataset.factId) : -1;
    if (index >= 0 && startPlayAll(index)) return;

    stopPlayAll();
    seekTo(Math.max(0, Number(row.dataset.videoSec) - SEEK_OFFSET_SECONDS));
}

const playAll = {
    clips: [],
    index: 0,
    state: 'idle',
    lastSeekTo: null,
    timer: null,
    button: null,
};

function buildClips(view) {
    return view.timeline.resolvedFacts
        .filter((rf) => rf.fact.payload.play && rf.resolvedVideoClock)
        .map((rf) => ({
            factId: rf.fact.id,
            start: Math.max(0, rf.resolvedVideoClock.elapsedSeconds - PLAYBACK_LEAD_IN_SECONDS),
            end: rf.resolvedVideoClock.elapsedSeconds + PLAYBACK_TAIL_SECONDS,
        }))
        .sort((a, b) => a.start - b.start);
}

const sceneRowsByFactId = new Map();

function markPlayingRow() {
    for (const li of els.result.querySelectorAll('.tl-scene.playing')) li.classList.remove('playing');
    if (playAll.state !== 'playing') return;
    const clip = playAll.clips[playAll.index];
    if (!clip) return;
    const li = sceneRowsByFactId.get(clip.factId);
    if (!li) return;
    li.classList.add('playing');
    const card = li.closest('.timeline-card');
    if (card) {
        const top = li.offsetTop - card.clientHeight / 2 + li.clientHeight / 2;
        card.scrollTo({ top: Math.max(0, top), behavior: 'smooth' });
    }
}

function syncPlayAllButton() {
    const b = playAll.button;
    if (!b) return;
    if (playAll.state === 'playing') {
        b.textContent = '停止（' + (playAll.index + 1) + ' / ' + playAll.clips.length + '）';
        b.classList.add('playing');
    } else {
        b.textContent = 'すべて再生（' + playAll.clips.length + ' シーン）';
        b.classList.remove('playing');
    }
}

function seekToCurrentClip() {
    const clip = playAll.clips[playAll.index];
    playAll.lastSeekTo = clip.start;
    seekPlayer(clip.start);
    markPlayingRow();
    syncPlayAllButton();
}

function playAllTick() {
    if (playAll.state !== 'playing' || !player) return;
    const now = typeof player.getCurrentTime === 'function' ? player.getCurrentTime() : null;
    if (typeof now !== 'number' || Number.isNaN(now)) return;
    if (playAll.lastSeekTo != null && now < playAll.lastSeekTo - SEEK_SETTLE_WINDOW_SECONDS) return;
    if (now < playAll.clips[playAll.index].end) return;

    let next = playAll.index + 1;
    while (next < playAll.clips.length && now > playAll.clips[next].end) next += 1;
    if (next >= playAll.clips.length) {
        finishPlayAll();
        return;
    }
    playAll.index = next;
    if (now >= playAll.clips[next].start) {
        playAll.lastSeekTo = null;
        markPlayingRow();
        syncPlayAllButton();
    } else {
        seekToCurrentClip();
    }
}

function startPlayAll(fromIndex) {
    if (!playAll.clips.length || !player) return false;
    const index = Number.isInteger(fromIndex) ? fromIndex : 0;
    if (index < 0 || index >= playAll.clips.length) return false;
    playAll.state = 'playing';
    playAll.index = index;
    revealVideo();
    seekToCurrentClip();
    clearInterval(playAll.timer);
    playAll.timer = setInterval(playAllTick, PLAYBACK_POLL_MS);
    return true;
}

function clipIndexOfFact(factId) {
    return playAll.clips.findIndex((c) => c.factId === factId);
}

function stopPlayAll() {
    clearInterval(playAll.timer);
    playAll.timer = null;
    if (playAll.state === 'playing') playAll.state = 'idle';
    playAll.lastSeekTo = null;
    markPlayingRow();
    syncPlayAllButton();
}

function finishPlayAll() {
    clearInterval(playAll.timer);
    playAll.timer = null;
    playAll.state = 'finished';
    playAll.lastSeekTo = null;
    if (player && typeof player.pauseVideo === 'function') player.pauseVideo();
    markPlayingRow();
    syncPlayAllButton();
}

function onPlayAllClick() {
    if (playAll.state === 'playing') stopPlayAll();
    else startPlayAll();
}

function formatClock(seconds) {
    const s = Math.max(0, Math.round(seconds));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return m + ':' + String(r).padStart(2, '0');
}

function rateWithFraction(goals, misses) {
    const attempts = goals + misses;
    if (attempts === 0) return '—';
    return Math.round((goals / attempts) * 100) + '% (' + goals + '/' + attempts + ')';
}

function el(tag, className, text) {
    const node = document.createElement(tag);
    if (className) node.className = className;
    if (text != null) node.textContent = text;
    return node;
}

function card(title, ...children) {
    const c = el('div', 'demo-card');
    if (title) c.appendChild(el('h2', null, title));
    for (const ch of children) {
        if (ch) c.appendChild(ch);
    }
    return c;
}

function isMinimal() {
    return (root.dataset.view || 'full') === 'minimal';
}

function sectionLabel(text, note) {
    if (isMinimal()) return document.createDocumentFragment();
    const h = el('h2', 'section-label' + (note ? ' with-note' : ''), null);
    h.appendChild(el('span', null, text));
    if (note) h.appendChild(el('span', 'section-note', note));
    return h;
}

function phaseLabel(kind, regularCount) {
    if (kind === 'shootout') return '7m スローコンテスト';
    if (regularCount === 1) return '前半';
    if (regularCount === 2) return '後半';
    return '延長 ' + (regularCount - 2);
}

let tapHintDone = false;

const PLAY_KIND_LABELS = {
    goal: '得点',
    shotMissed: 'シュートミス',
    freeNote: 'メモ',
    yellowCard: 'イエローカード',
    twoMinuteSuspension: '2分間退場',
    redCard: 'レッドカード',
};

function playerLabel(player) {
    if (!player) return null;
    if (player.jerseyNumber == null) return player.name;
    if (player.name === player.jerseyNumber + '番') return '#' + player.jerseyNumber;
    return '#' + player.jerseyNumber + ' ' + player.name;
}

function renderSceneTimeline(view, playersById) {
    const scenes = [];
    view.timeline.resolvedFacts.forEach((rf, i) => {
        const play = rf.fact.payload.play;
        if (!play) return;
        const videoClock = rf.resolvedVideoClock ? rf.resolvedVideoClock.elapsedSeconds : null;
        scenes.push({ play, videoClock, factId: rf.fact.id, sort: videoClock != null ? videoClock : Infinity, i });
    });
    scenes.sort((a, b) => (a.sort - b.sort) || (a.i - b.i));

    const list = el('ul', 'timeline');
    let hintTarget = tapHintDone ? null : scenes.find((s) => s.videoClock != null);
    for (const s of scenes) {
        const li = el('li', 'tl-scene' + (s.videoClock != null ? ' seekable' : ''));
        if (s.videoClock != null) li.dataset.videoSec = String(Math.round(s.videoClock));
        li.dataset.factId = s.factId;
        sceneRowsByFactId.set(s.factId, li);

        const kindLabel = PLAY_KIND_LABELS[s.play.kind] || s.play.kind;
        const chip = el('span', 'tl-kind' + (s.play.kind === 'goal' ? ' goal' : ''), kindLabel);
        const name = playerLabel(s.play.playerId ? playersById.get(s.play.playerId) : null);
        const text = [name, s.play.title].filter(Boolean).join('・');

        li.append(chip, el('span', 'tl-name', text), el('span', 'tl-time', s.videoClock != null ? formatClock(s.videoClock) : ''));
        li.appendChild(el('span', 'tl-play', s.videoClock == null ? '' : '▶'));
        if (s === hintTarget) {
            li.classList.add('tl-hint');
            li.appendChild(el('span', 'tl-tap', '▶ タップ'));
        }
        list.appendChild(li);
    }
    return list;
}

function renderPlayerTable(view, playersById) {
    const stats = view.summary.playerStats.filter((s) => s.goals > 0 || s.shotMisses > 0);
    if (stats.length === 0) return null;
    stats.sort((a, b) => (b.goals - a.goals) || (b.shotMisses - a.shotMisses));

    const table = el('table', 'stat-table by-player');
    const thead = el('thead');
    const htr = el('tr');
    htr.append(el('th', null, '選手'), el('th', null, '得点'), el('th', null, 'シュートミス'), el('th', null, '成功率'));
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = el('tbody');
    for (const s of stats) {
        const tr = el('tr');
        tr.append(
            el('th', null, playerLabel(playersById.get(s.playerId)) || '選手'),
            el('td', null, String(s.goals)),
            el('td', null, String(s.shotMisses)),
            el('td', null, rateWithFraction(s.goals, s.shotMisses)),
        );
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return table;
}

function renderTimeline(view, playersById) {
    const entries = [];
    view.timeline.resolvedFacts.forEach((rf, i) => {
        const payload = rf.fact.payload;
        const matchClock = rf.resolvedMatchClock ? rf.resolvedMatchClock.elapsedSeconds : null;
        const videoClock = rf.resolvedVideoClock ? rf.resolvedVideoClock.elapsedSeconds : null;
        const sort = matchClock != null ? matchClock : (videoClock != null ? videoClock : Infinity);
        if (payload.control && payload.control.phaseStart) {
            entries.push({ type: 'phase', kind: payload.control.phaseStart.kind, sort, i });
        } else if (payload.play && payload.play.kind === 'goal') {
            entries.push({ type: 'goal', play: payload.play, matchClock, videoClock, sort, i });
        }
    });
    entries.sort((a, b) => (a.sort - b.sort) || (a.i - b.i));

    const list = el('ul', 'timeline');
    let regularCount = 0;
    for (const e of entries) {
        if (e.type === 'phase') {
            if (e.kind === 'regular') regularCount += 1;
            list.appendChild(el('li', 'tl-phase', phaseLabel(e.kind, regularCount)));
            continue;
        }
        const isHome = e.play.teamId === view.homeTeam.id;
        const label = playerLabel(e.play.playerId ? playersById.get(e.play.playerId) : null) || '得点';

        const li = el('li', 'tl-goal' + (e.videoClock != null ? ' seekable' : ''));
        if (e.videoClock != null) li.dataset.videoSec = String(Math.round(e.videoClock));

        const left = el('div', 'ev left');
        const right = el('div', 'ev right');
        const cell = isHome ? left : right;
        cell.appendChild(el('span', 'tl-check', '✓'));
        cell.appendChild(el('span', 'tl-name', label));

        li.append(left, el('div', 'tl-time', e.matchClock != null ? formatClock(e.matchClock) : ''), right);
        list.appendChild(li);
    }
    return list;
}

const MIN_MISS_RATIO = 0.15;

function hasFullShotRecords(home, away) {
    const missed = home.shotMisses + away.shotMisses;
    const shots = home.goals + away.goals + missed;
    return shots > 0 && missed / shots >= MIN_MISS_RATIO;
}

function renderTeamTable(view) {
    const h = view.summary.homeTeam;
    const a = view.summary.awayTeam;
    if (!hasFullShotRecords(h, a)) return null;
    const rows = [
        ['得点', String(h.goals), String(a.goals)],
        ['シュートミス', String(h.shotMisses), String(a.shotMisses)],
        ['シュート数', String(h.goals + h.shotMisses), String(a.goals + a.shotMisses)],
        ['成功率', rateWithFraction(h.goals, h.shotMisses), rateWithFraction(a.goals, a.shotMisses)],
    ];
    const table = el('table', 'stat-table');
    const thead = el('thead');
    const htr = el('tr');
    htr.append(el('th', null, ''), el('th', null, view.homeTeam.name), el('th', null, view.awayTeam.name));
    thead.appendChild(htr);
    table.appendChild(thead);
    const tbody = el('tbody');
    for (const [label, hv, av] of rows) {
        const tr = el('tr');
        tr.append(el('th', null, label), el('td', null, hv), el('td', null, av));
        tbody.appendChild(tr);
    }
    table.appendChild(tbody);
    return table;
}

function formatDate(iso) {
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '';
    return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

function matchHeading(view) {
    const score = view.summary.homeTeam.goals + ' - ' + view.summary.awayTeam.goals;
    const h1 = el('h1', 'match-score');
    h1.append(el('span', null, view.homeTeam.name), ' ', el('span', 'match-points', score), ' ', el('span', null, view.awayTeam.name));
    const box = el('div', 'demo-card match-heading');
    box.append(el('p', 'match-date', formatDate(view.match.date)), h1);
    return [box];
}

function highlightHeading(view) {
    const parts = [view.homeTeam.name + ' vs ' + view.awayTeam.name, formatDate(view.match.date)].filter(Boolean);
    return [el('h1', 'demo-title', view.match.title), el('p', 'demo-subtitle', parts.join('・'))];
}

export function render(view, kind) {
    const isHighlight = kind === HIGHLIGHT.kind;
    const playersById = new Map(view.players.map((p) => [p.id, p]));
    stopPlayAll();
    sceneRowsByFactId.clear();
    if (!hasOwnHeading) setHeading(...(isHighlight ? highlightHeading(view) : matchHeading(view)));
    els.result.innerHTML = '';
    const frag = document.createDocumentFragment();

    playAll.clips = isHighlight && !isMinimal() ? buildClips(view) : [];
    playAll.state = 'idle';
    playAll.index = 0;
    playAll.button = null;
    if (playAll.clips.length) {
        const b = el('button', 'play-all', null);
        b.type = 'button';
        b.disabled = true;
        b.addEventListener('click', onPlayAllClick);
        playAll.button = b;
        syncPlayAllButton();
        const bar = el('div', 'play-all-bar');
        bar.appendChild(b);
        frag.appendChild(bar);
    }

    frag.appendChild(sectionLabel(isHighlight ? 'シーン' : '得点シーン', isHighlight ? '時刻は動画時間' : null));
    const timelineCard = card(null, isHighlight ? renderSceneTimeline(view, playersById) : renderTimeline(view, playersById));
    timelineCard.classList.add('timeline-card');
    frag.appendChild(timelineCard);

    const table = isMinimal() ? null : (isHighlight ? renderPlayerTable(view, playersById) : renderTeamTable(view));
    if (table) {
        frag.appendChild(sectionLabel(isHighlight ? 'このハイライトの記録' : 'スタッツ', null));
        frag.appendChild(card(null, table));
    }

    els.result.appendChild(frag);
    els.result.removeAttribute('aria-busy');
    setStatus('');
}

function pageHref(source, slug) {
    const base = root && root.dataset.demoBase ? root.dataset.demoBase : '.';
    return base + '/' + source.pagePath + '/' + encodeURIComponent(slug) + '/';
}

function appLinkHref(source, slug) {
    return APP_SCHEME + '://' + source.pagePath + '/' + encodeURIComponent(slug);
}

function showAppOpen(source, slug) {
    if (!els.appOpen) return;
    els.appOpen.href = appLinkHref(source, slug);
    els.appOpen.hidden = false;
}

function hideAppOpen() {
    if (els.appOpen) els.appOpen.hidden = true;
    hideAppOpenNote();
}

function hideAppOpenNote() {
    if (els.appOpenNote) els.appOpenNote.hidden = true;
    clearTimeout(appOpenTimer);
}

const APP_OPEN_TIMEOUT_MS = 1200;
let appOpenTimer = null;
let leftForApp = false;

function onAppOpenClick() {
    if (!els.appOpenNote) return;
    els.appOpenNote.hidden = true;
    leftForApp = false;
    clearTimeout(appOpenTimer);
    appOpenTimer = setTimeout(() => {
        if (!leftForApp && document.visibilityState === 'visible') els.appOpenNote.hidden = false;
    }, APP_OPEN_TIMEOUT_MS);
}

function markLeftForApp() {
    leftForApp = true;
}

async function collectionCard(source, title, describe, videoOnly) {
    let items;
    try {
        const index = JSON.parse(await fetchText(RAW_BASE + source.indexPath));
        items = source === HIGHLIGHT ? index.highlights : index.matches;
        if (!Array.isArray(items)) throw new Error('index の形が想定と違う: ' + source.indexPath);
    } catch (err) {
        console.error('[demo]', err);
        return null;
    }
    if (videoOnly) items = items.filter((item) => item.hasVideo);
    items = items.filter((item) => {
        if (typeof item.slug === 'string' && SLUG_PATTERN.test(item.slug)) return true;
        console.warn('[demo] index の slug が形式外のため一覧から外す:', item.slug);
        return false;
    });
    if (!items.length) return null;
    const list = el('ul', 'match-list');
    for (const item of items) {
        const li = el('li');
        const a = el('a', null, describe(item));
        a.href = pageHref(source, item.slug);
        li.appendChild(a);
        if (!videoOnly && item.hasVideo) li.appendChild(el('span', 'badge', '動画あり'));
        list.appendChild(li);
    }
    return card(title, list);
}

async function showCollections(source, message, videoOnly) {
    const prefix = videoOnly ? '' : '配信中の';
    const cards = await Promise.all([
        collectionCard(MATCH, prefix + '試合', (m) => m.displayName + '（' + m.homeScore + '–' + m.awayScore + '）', videoOnly),
        collectionCard(HIGHLIGHT, prefix + 'ハイライト', (h) => h.displayName + '（' + h.homeTeamName + ' vs ' + h.awayTeamName + '・' + formatDate(h.date) + '）', videoOnly),
    ]);
    if (source === HIGHLIGHT) cards.reverse();
    if (message) cards.unshift(el('div', 'demo-error', message));

    setHeading();
    els.videoWrap.hidden = true;
    hideAppOpen();
    setStatus('');
    els.result.replaceChildren(...cards.filter(Boolean));
    els.result.removeAttribute('aria-busy');
}

async function showNotFound(source) {
    await showCollections(source, NOT_FOUND_MESSAGES[source.kind]);
}

const YOUTUBE_VIDEO_ID_PATTERN = /^[A-Za-z0-9_-]{11}$/;

function videoIdOf(configuration) {
    const source = configuration.video || configuration.videoHighlight;
    if (!source || source.externalId == null) return null;
    const id = String(source.externalId);
    if (!YOUTUBE_VIDEO_ID_PATTERN.test(id)) {
        console.warn('[demo] 動画 ID の形式が想定と違うため動画なしとして扱う:', id);
        return null;
    }
    return id;
}

async function loadTarget(target) {
    const { source, slug, list } = target;
    if (list) {
        await showCollections(source, null, true);
        return;
    }
    if (!slug) {
        await showNotFound(source);
        return;
    }
    hasOwnHeading = useOwnHeading(target);

    const core = init();
    core.catch(() => {});
    if (hasOwnHeading && !els.videoWrap.hidden) loadYouTubeApi();

    let json;
    try {
        json = await fetchText(RAW_BASE + source.path + slug + '.json');
    } catch (err) {
        if (err instanceof FetchError && err.status === 404) {
            await showNotFound(source);
        } else {
            showError(err);
        }
        return;
    }

    let view;
    try {
        await core;
        const count = requiredIdCount(json);
        const ids = Array.from({ length: count }, () => crypto.randomUUID());
        view = JSON.parse(buildMatchView(slug, json, ids));
    } catch (err) {
        showError(err);
        return;
    }

    try {
        render(view, source.kind);
    } catch (err) {
        showError(err);
        return;
    }
    showAppOpen(source, slug);
    try {
        const videoId = await setupVideo(videoIdOf(view.match.configuration));
        if (playAll.button && videoId) playAll.button.disabled = false;
    } catch (err) {
        console.error('[demo]', err);
        els.videoWrap.hidden = true;
    }
}

export async function mount(rootEl) {
    root = rootEl;
    els = {
        status: rootEl.querySelector('[data-demo-status]'),
        heading: rootEl.querySelector('[data-demo-heading]'),
        result: rootEl.querySelector('[data-demo-result]'),
        videoWrap: rootEl.querySelector('[data-demo-video-wrap]'),
        videoMount: rootEl.querySelector('[data-demo-video-mount]'),
        appOpen: rootEl.querySelector('[data-demo-app-open]'),
        appOpenNote: rootEl.querySelector('[data-demo-app-open-note]'),
    };

    els.result.addEventListener('click', onResultClick);
    if (els.appOpen) {
        els.appOpen.addEventListener('click', onAppOpenClick);
        document.addEventListener('visibilitychange', () => {
            if (document.visibilityState === 'hidden') markLeftForApp();
        });
        window.addEventListener('pagehide', markLeftForApp);
    }
    await loadTarget(requestedTarget());
}
