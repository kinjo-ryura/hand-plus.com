(() => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
    const after = (ms) => new Promise((rest) => setTimeout(rest, ms));
    const ROUNDS = 3, LINGER = 2200, EARLY = 1000, PATIENCE = 1500;
    const VERSION = 3;
    const scene = document.getElementById("top-scene");
    const [yours, theirs, result, final, verdict, again, share, save, picture, paste] =
        ["yours", "theirs", "result", "final", "verdict", "again", "share", "save", "picture", "paste"].map((id) => document.getElementById(id));

    const WIDE = 1600, TALL = 900, GAP = 14, HEAD = 134, FOOT = 46, ROW = 48, CELL = 64;
    let FONT, NAVY, SLOT, YOU, THEM, GOLD, MISS;
    const SHARP = 0.75, STEP = 50, SLOW = 80, REST = 1500, BITS = 7, CLEAR = (1 << BITS) - 1;
    function dress() {
        const style = getComputedStyle(scene);
        FONT = style.fontFamily;
        [NAVY, SLOT, YOU, THEM, GOLD, MISS] = ["--navy", "--slot", "--you", "--them", "--gold", "--miss"].map((name) => style.getPropertyValue(name).trim());
    }
    const taken = (mine) => shots.filter((shot) => shot.blue === mine);
    function panel(ctx, { blue, goal, clip }, step, x, y, w, h) {
        const over = !clip || step >= clip.long;
        ctx.save();
        ctx.translate(x, y);
        ctx.beginPath();
        ctx.rect(0, 0, w, h);
        ctx.clip();
        ctx.fillStyle = over && blue === goal ? "#d3e6fd" : "#e9ecf0";
        ctx.fillRect(0, 0, w, h);
        clip?.draw(ctx, step, w, h);
        if (over) {
            box(ctx, w - 74, 12, 62, 62, 12, NAVY);
            mark(ctx, w - 43, 43, goal, 1.3);
        }
        ctx.restore();
    }
    function box(ctx, x, y, w, h, r, color) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fillStyle = color;
        ctx.fill();
    }
    function mark(ctx, x, y, goal, big = 1) {
        ctx.beginPath();
        if (goal) {
            ctx.arc(x, y, 13 * big, 0, Math.PI * 2);
        } else {
            for (const way of [1, -1]) {
                ctx.moveTo(x - 11 * big, y - 11 * big * way);
                ctx.lineTo(x + 11 * big, y + 11 * big * way);
            }
        }
        ctx.strokeStyle = goal ? GOLD : MISS;
        ctx.lineWidth = 6 * big;
        ctx.stroke();
    }
    function board(ctx, head) {
        const name = (total) => total.parentElement.cells[0].textContent;
        ctx.font = `700 32px ${FONT}`;
        const names = 64 + Math.max(...[yours, theirs].map((total) => ctx.measureText(name(total)).width)), wide = names + (ROUNDS + 1) * CELL + 16;
        const left = head ? WIDE - GAP - wide : (WIDE - wide) / 2, top = (HEAD - 2 * ROW) / 2;
        box(ctx, left, top - 6, wide, 2 * ROW + 12, 16, NAVY);
        [[yours, YOU, true], [theirs, THEM, false]].forEach(([total, color, mine], n) => {
            const y = top + (n + 0.5) * ROW, middle = (i) => left + names + (i + 0.5) * CELL;
            box(ctx, left + 20, y - 10, 20, 20, 10, color);
            taken(mine).forEach((shot, i) => {
                box(ctx, middle(i) - 30, y - 22, 60, 44, 8, SLOT);
                mark(ctx, middle(i), y, shot.goal);
            });
            ctx.fillStyle = "#ffffff";
            ctx.textAlign = "left";
            ctx.font = `700 32px ${FONT}`;
            ctx.fillText(name(total), left + 52, y + 12);
            ctx.textAlign = "center";
            ctx.font = `700 56px ${FONT}`;
            ctx.fillText(total.textContent, middle(ROUNDS), y + 20);
        });
        return left;
    }
    const key = (data, i) => data[i] >> 3 << 10 | data[i + 1] >> 3 << 5 | data[i + 2] >> 3;
    function palette(looks) {
        const sums = new Float64Array(4 << 15);
        for (const data of looks) {
            for (let i = 0; i < data.length; i += 4) {
                const at = key(data, i) * 4;
                for (let n = 0; n < 3; n++) sums[at + n] += data[i + n];
                sums[at + 3]++;
            }
        }
        const all = [];
        for (let at = 0; at < sums.length; at += 4) {
            const many = sums[at + 3];
            if (many) all.push([sums[at] / many, sums[at + 1] / many, sums[at + 2] / many, many]);
        }
        const measured = (list) => {
            const many = list.reduce((sum, one) => sum + one[3], 0);
            const middle = [0, 1, 2].map((n) => list.reduce((sum, one) => sum + one[n] * one[3], 0) / many);
            const apart = middle.map((m, n) => list.reduce((sum, one) => sum + (one[n] - m) ** 2 * one[3], 0)), worst = Math.max(...apart);
            return { list, middle, worst, along: apart.indexOf(worst) };
        };
        const groups = [measured(all)];
        while (groups.length < CLEAR) {
            const widest = groups.reduce((a, b) => (b.worst > a.worst ? b : a));
            if (!(widest.worst > 0)) break;
            const { list, middle, along } = widest;
            groups.splice(groups.indexOf(widest), 1, ...[true, false].map((low) => measured(list.filter((one) => one[along] <= middle[along] === low))));
        }
        return groups.map(({ middle }) => middle.map(Math.round));
    }
    function gif(colors, wide, tall) {
        const near = new Int16Array(1 << 15).fill(-1), next = new Int16Array(4096 << BITS), stop = (1 << BITS) + 1, before = new Uint8Array(wide * tall).fill(CLEAR);
        const two = (n) => [n & 255, n >> 8];
        const closest = (data, i) => {
            let best = 0, least = Infinity;
            colors.forEach(([r, g, b], n) => {
                const far = (data[i] - r) ** 2 + (data[i + 1] - g) ** 2 + (data[i + 2] - b) ** 2;
                if (far < least) [best, least] = [n, far];
            });
            return best;
        };
        const parts = ["GIF89a", new Uint8Array([...two(wide), ...two(tall), 0xf0 | BITS - 1, 0, 0]),
            new Uint8Array(3 << BITS).map((_, i) => colors[Math.floor(i / 3)]?.[i % 3] ?? 0), new Uint8Array([0x21, 0xff, 11]), "NETSCAPE2.0", new Uint8Array([3, 1, 0, 0, 0])];
        return {
            add(data, ms) {
                const out = new Uint8Array(wide * tall * 2 + 1024);
                let size = 0, block = 0, held = 0, bits = 0, width = BITS + 1, last = stop, code = -1;
                const put = (value) => {
                    held |= value << bits;
                    for (bits += width; bits >= 8; bits -= 8) {
                        if (size === block) size++;
                        out[size++] = held & 255;
                        held >>>= 8;
                        if (size - block === 256) {
                            out[block] = 255;
                            block = size;
                        }
                    }
                };
                next.fill(0);
                put(stop - 1);
                for (let i = 0, n = 0; n < before.length; i += 4, n++) {
                    const at = key(data, i), color = near[at] < 0 ? (near[at] = closest(data, i)) : near[at], seen = color === before[n] ? CLEAR : color;
                    before[n] = color;
                    if (code < 0) {
                        code = seen;
                        continue;
                    }
                    const slot = code << BITS | seen;
                    if (next[slot]) {
                        code = next[slot];
                        continue;
                    }
                    put(code);
                    code = seen;
                    if (last === 4095) {
                        put(stop - 1);
                        next.fill(0);
                        [last, width] = [stop, BITS + 1];
                    } else {
                        next[slot] = ++last;
                        if (last === 1 << width) width++;
                    }
                }
                put(code);
                put(stop);
                if (bits) {
                    width = 8 - bits;
                    put(0);
                }
                if (size > block) out[block] = size - block - 1;
                parts.push(new Uint8Array([0x21, 0xf9, 4, 0b101, ...two(Math.round(ms / 10)), CLEAR, 0, 0x2c, 0, 0, 0, 0, ...two(wide), ...two(tall), 0, BITS]), out.slice(0, size), new Uint8Array([0]));
            },
            done: () => new Blob([...parts, new Uint8Array([0x3b])], { type: "image/gif" }),
        };
    }
    async function compose(head) {
        dress();
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d", { willReadFrequently: true });
        const w = Math.round((WIDE - GAP * (ROUNDS + 1)) / ROUNDS), h = (TALL - HEAD - GAP - FOOT) / 2;
        [canvas.width, canvas.height] = [WIDE * SHARP, TALL * SHARP];
        ctx.scale(SHARP, SHARP);
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, WIDE, TALL);
        const edge = board(ctx, head);
        if (head) {
            ctx.fillStyle = "#111111";
            ctx.textAlign = "left";
            ctx.font = `800 68px ${FONT}`;
            ctx.fillText(head, GAP + 6, 92, edge - 4 * GAP);
        }
        ctx.fillStyle = "#555555";
        ctx.textAlign = "right";
        ctx.font = `700 24px ${FONT}`;
        ctx.fillText(PAGE.replace("https://", "").replace(/\/$/, ""), WIDE - GAP, TALL - 16);
        const look = (step) => {
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(0, HEAD - 2, WIDE, TALL - HEAD - FOOT + 4);
            shots.forEach((shot, i) => panel(ctx, shot, step, GAP + (i >> 1) * (w + GAP), HEAD + (shot.blue ? 0 : h + GAP), w, h));
            return ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        };
        const clips = shots.flatMap(({ clip }) => clip ?? []), from = Math.min(...clips.map((clip) => clip.from)), long = Math.max(...clips.map((clip) => clip.long));
        const keys = [from, 0, long], looks = keys.map(look), made = gif(palette(looks), canvas.width, canvas.height);
        for (let step = from; step <= long; step++) {
            await after();
            made.add(looks[keys.indexOf(step)] ?? look(step), step === long ? REST : Math.abs(step) <= 2 ? SLOW : STEP);
        }
        return made.done();
    }

    const PAGE = document.querySelector('link[rel="canonical"]').href;
    const POST = share.textContent;
    const counted = {};
    let score, done, shots, text, file, way, blue = true;
    const OUTCOMES = {
        won: [translated("あなたの勝ち"), translated("ハンドボールのミニゲームで、{score} で勝ちました"), translated("勝ったのはあなたが {n} 人目です")],
        lost: [translated("相手の勝ち"), translated("ハンドボールのミニゲームで、{score} で負けました"), translated("負けたのはあなたが {n} 人目です")],
        drawn: [translated("引き分け"), translated("ハンドボールのミニゲームで、{score} で引き分けました"), translated("引き分けたのはあなたが {n} 人目です")],
    };
    async function ask(outcome) {
        const res = await fetch(`${scene.dataset.count}/play`, { method: "POST", body: JSON.stringify({ version: VERSION, result: outcome }) });
        if (!res.ok) throw new Error(res.status);
        return (await res.json()).count;
    }
    const count = (outcome) => counted[outcome] ??= ask(outcome).catch(() => {
        delete counted[outcome];
    });
    function show() {
        yours.textContent = score.yours;
        theirs.textContent = score.theirs;
        scene.dataset.side = blue ? "attack" : "defense";
        for (const total of [yours, theirs]) {
            const mine = total === yours, all = taken(mine);
            [...total.parentElement.cells].slice(1, -1).forEach((cell, n) => {
                const shot = all[n];
                [cell.className, cell.textContent] = !shot ? ["", ""] : shot.goal ? ["hit", "○"] : ["miss", "×"];
                cell.toggleAttribute("aria-current", blue === mine && n === all.length);
            });
        }
    }
    const pause = (detail) => scene.dispatchEvent(new CustomEvent("pause", { detail }));
    function begin() {
        score = { yours: 0, theirs: 0 };
        done = 0;
        shots = [];
        way = undefined;
        delete scene.dataset.over;
        pause(false);
        result.hidden = true;
        show();
    }
    const posted = () => `${text}\n${PAGE}`;
    const outcome = () => ["lost", "drawn", "won"][Math.sign(score.yours - score.theirs) + 1];
    async function finish(asked, lingered) {
        const points = `${score.yours} - ${score.theirs}`, [won, said, placed] = OUTCOMES[outcome()], stopped = lingered.then(() => pause(true));
        final.textContent = points;
        verdict.textContent = won;
        text = fill(said, { score: points });
        share.href = "https://x.com/intent/post?" + new URLSearchParams({ text: posted() });
        if (save) {
            URL.revokeObjectURL(picture.src);
            const n = await Promise.race([asked, after(PATIENCE)]);
            const head = n && fill(placed, { n: n.toLocaleString(document.documentElement.lang) });
            const blob = shots.length === ROUNDS * 2 && shots.some((shot) => shot.clip) && await compose(head).catch(() => {});
            picture.hidden = !blob;
            final.hidden = !!blob;
            verdict.hidden = !!(blob && head);
            if (blob) {
                file = new File([blob], save.download, { type: blob.type });
                save.href = picture.src = URL.createObjectURL(blob);
                picture.alt = [text, head].filter(Boolean).join(" ");
                way = !matchMedia("(pointer: coarse)").matches ? "save" : navigator.canShare?.({ files: [file] }) ? "sheet" : undefined;
            }
            paste.hidden = way !== "save";
            save.hidden = !blob || way === "sheet";
            share.textContent = way === "sheet" ? translated("結果を共有") : POST;
        }
        await stopped;
        result.hidden = false;
        again.focus({ preventScroll: true });
    }

    share.addEventListener("click", async (event) => {
        if (way === "save") save.click();
        if (way !== "sheet") return;
        event.preventDefault();
        await navigator.share({ files: [file], text: posted() }).catch(({ name }) => {
            if (!["AbortError", "InvalidStateError"].includes(name)) location.href = share.href;
        });
    });
    scene.addEventListener("turn", ({ detail }) => {
        blue = detail.blue;
        if (done === ROUNDS) return;
        if (detail.goal) score[blue ? "theirs" : "yours"]++;
        shots.push({ blue: !blue, goal: detail.goal, clip: detail.clip });
        if (blue && ++done === ROUNDS) {
            scene.dataset.over = "";
            setTimeout(finish, LINGER - EARLY, save && count(outcome()), after(LINGER));
        }
        show();
    });
    again.addEventListener("click", begin);
    begin();
})();
