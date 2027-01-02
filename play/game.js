(() => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
    const ROUNDS = 3, LINGER = 2200, PATIENCE = 1500;
    const VERSION = 3;
    const scene = document.getElementById("top-scene");
    const [yours, theirs, result, final, verdict, again, share, save, picture, paste] =
        ["yours", "theirs", "result", "final", "verdict", "again", "share", "save", "picture", "paste"].map((id) => document.getElementById(id));

    const WIDE = 1600, TALL = 900, GAP = 14, HEAD = 134, FOOT = 46, ROW = 48, CELL = 64;
    let FONT, NAVY, SLOT, YOU, THEM, GOLD, MISS;
    function dress() {
        const style = getComputedStyle(scene);
        FONT = style.fontFamily;
        [NAVY, SLOT, YOU, THEM, GOLD, MISS] = ["--navy", "--slot", "--you", "--them", "--gold", "--miss"].map((name) => style.getPropertyValue(name).trim());
    }
    const taken = (mine) => shots.filter((shot) => shot.blue === mine);
    function panel(ctx, { blue, goal, still }, x, y, w, h) {
        ctx.fillStyle = blue === goal ? "#e4effd" : "#e9ecf0";
        ctx.fillRect(x, y, w, h);
        if (still) ctx.drawImage(still(w, h).image, x, y);
    }
    function box(ctx, x, y, w, h, r, color) {
        ctx.beginPath();
        ctx.roundRect(x, y, w, h, r);
        ctx.fillStyle = color;
        ctx.fill();
    }
    function mark(ctx, x, y, goal) {
        ctx.beginPath();
        if (goal) {
            ctx.arc(x, y, 13, 0, Math.PI * 2);
        } else {
            for (const way of [1, -1]) {
                ctx.moveTo(x - 11, y - 11 * way);
                ctx.lineTo(x + 11, y + 11 * way);
            }
        }
        ctx.strokeStyle = goal ? GOLD : MISS;
        ctx.lineWidth = 6;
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
    async function compose(head) {
        dress();
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d");
        const w = Math.round((WIDE - GAP * (ROUNDS + 1)) / ROUNDS), h = (TALL - HEAD - GAP - FOOT) / 2;
        [canvas.width, canvas.height] = [WIDE, TALL];
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, WIDE, TALL);
        shots.forEach((shot, i) => panel(ctx, shot, GAP + (i >> 1) * (w + GAP), HEAD + (shot.blue ? 0 : h + GAP), w, h));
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
        return new Promise((done) => canvas.toBlob(done, "image/png"));
    }

    const PAGE = document.querySelector('link[rel="canonical"]').href;
    const POST = share.textContent;
    const counted = {};
    let score, done, shots, text, file, way, blue = true;
    const OUTCOMES = {
        won: [translated("あなたの勝ち"), translated("3 回の攻防、{score} で勝ちました"), translated("勝ったのはあなたが {n} 人目です")],
        lost: [translated("相手の勝ち"), translated("3 回の攻防、{score} で負けました"), translated("負けたのはあなたが {n} 人目です")],
        drawn: [translated("引き分け"), translated("3 回の攻防、{score} で引き分けました"), translated("引き分けたのはあなたが {n} 人目です")],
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
    async function finish() {
        const points = `${score.yours} - ${score.theirs}`, outcome = ["lost", "drawn", "won"][Math.sign(score.yours - score.theirs) + 1];
        const [won, said, placed] = OUTCOMES[outcome];
        final.textContent = points;
        verdict.textContent = won;
        text = fill(said, { score: points });
        share.href = "https://x.com/intent/post?" + new URLSearchParams({ text: posted() });
        if (save) {
            URL.revokeObjectURL(picture.src);
            const n = await Promise.race([count(outcome), new Promise((late) => setTimeout(late, PATIENCE))]);
            const head = n && fill(placed, { n: n.toLocaleString(document.documentElement.lang) });
            const blob = shots.length === ROUNDS * 2 && shots.some((shot) => shot.still) && await compose(head).catch(() => {});
            picture.hidden = !blob;
            final.hidden = !!blob;
            verdict.hidden = !!(blob && head);
            if (blob) {
                file = new File([blob], save.download, { type: blob.type });
                save.href = picture.src = URL.createObjectURL(blob);
                picture.alt = [text, head].filter(Boolean).join(" ");
                way = matchMedia("(pointer: coarse)").matches && navigator.canShare?.({ files: [file] }) ? "sheet"
                    : navigator.clipboard?.write ? "copy" : undefined;
            }
            paste.hidden = way !== "copy";
            save.hidden = !blob || way === "sheet";
            share.textContent = way === "sheet" ? translated("結果を共有") : POST;
        }
        result.hidden = false;
        pause(true);
        again.focus({ preventScroll: true });
    }

    share.addEventListener("click", async (event) => {
        if (!way) return;
        event.preventDefault();
        if (way === "sheet") {
            await navigator.share({ files: [file], text: posted() }).catch(({ name }) => {
                if (!["AbortError", "InvalidStateError"].includes(name)) location.href = share.href;
            });
        } else {
            await navigator.clipboard.write([new ClipboardItem({ [file.type]: file })]).catch(() => {
                paste.hidden = true;
            });
            const tab = open(share.href, "_blank");
            if (tab) tab.opener = null;
            else location.href = share.href;
        }
    });
    scene.addEventListener("turn", ({ detail }) => {
        blue = detail.blue;
        if (detail.goal) score[blue ? "theirs" : "yours"]++;
        shots.push({ blue: !blue, goal: detail.goal, still: detail.still });
        if (blue && ++done === ROUNDS) {
            scene.dataset.over = "";
            document.head.append(Object.assign(document.createElement("link"), { rel: "preconnect", href: scene.dataset.count, crossOrigin: "anonymous" }));
            setTimeout(finish, LINGER);
        }
        show();
    });
    again.addEventListener("click", begin);
    begin();
})();
