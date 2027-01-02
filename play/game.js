(() => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
    const ROUNDS = 3, LINGER = 2200, PATIENCE = 1500;
    const VERSION = 2;
    const scene = document.getElementById("top-scene");
    const [yours, theirs, result, final, verdict, again, share, save, picture, paste] =
        ["yours", "theirs", "result", "final", "verdict", "again", "share", "save", "picture", "paste"].map((id) => document.getElementById(id));

    const WIDE = 1600, TALL = 900, GAP = 14, HEAD = 116, FOOT = 46;
    const STYLE = getComputedStyle(scene), FONT = STYLE.fontFamily;
    const [NAVY, YOU, THEM, GOLD] = ["--navy", "--you", "--them", "--gold"].map((name) => STYLE.getPropertyValue(name).trim());
    const polar = (x, y, angle, far) => [x + far * Math.cos(angle), y + far * Math.sin(angle)];
    const star = (x, y, r) => [...Array(26)].map((_, i) => polar(x, y, i * Math.PI / 13 - 0.2, i % 2 ? r * 0.6 : r * (1 + 0.13 * ((i * 5) % 3 - 1))));
    function shape(ctx, points, color) {
        ctx.beginPath();
        for (const [x, y] of points) ctx.lineTo(x, y);
        ctx.closePath();
        ctx.fillStyle = color;
        ctx.fill();
    }
    function disc(ctx, x, y, r, color, edge, thick) {
        ctx.beginPath();
        ctx.arc(x, y, r, 0, Math.PI * 2);
        ctx.fillStyle = color;
        ctx.fill();
        ctx.strokeStyle = edge;
        ctx.lineWidth = thick;
        ctx.stroke();
    }
    function panel(ctx, { blue, goal, still }, w, h) {
        const good = blue === goal;
        ctx.fillStyle = good ? "#e4effd" : "#e9ecf0";
        ctx.fillRect(0, 0, w, h);
        if (!still) return;
        const made = still(w, h), ball = h * 0.042, edge = ball * 1.6;
        if (made.image) return void ctx.drawImage(made.image, 0, 0);
        const inside = (v, most) => Math.min(most - edge, Math.max(edge, v));
        const x = inside(made.goal.x, w), y = inside(made.goal.y, h), down = h * 0.06;
        const fromX = inside(made.shooter.x + (x < w / 2 ? 0.3 : -0.3) * w, w), fromY = made.shooter.y + down;
        const long = Math.hypot(x - fromX, y - fromY) || 1, across = [(fromY - y) / long * ball, (x - fromX) / long * ball];
        for (let i = 0; i < 30; i++) {
            const angle = i * Math.PI / 15 + 0.05 * (i % 3), half = 0.03 + 0.014 * (i % 4), near = (0.28 + 0.07 * ((i * 7) % 5)) * h;
            shape(ctx, [polar(x, y, angle, near), polar(x, y, angle - half, 2 * w), polar(x, y, angle + half, 2 * w)], good ? "rgba(31, 111, 209, 0.16)" : "rgba(74, 85, 98, 0.13)");
        }
        ctx.drawImage(made.goal.image, 0, 0);
        const flight = ctx.createLinearGradient(fromX, fromY, x, y);
        flight.addColorStop(0, "rgba(245, 158, 11, 0)");
        flight.addColorStop(1, good ? "rgba(245, 158, 11, 0.75)" : "rgba(110, 120, 132, 0.55)");
        shape(ctx, [[fromX, fromY], [x + across[0], y + across[1]], [x - across[0], y - across[1]]], flight);
        if (good) {
            shape(ctx, star(x, y, h * 0.195), "#ffffff");
            shape(ctx, star(x, y, h * 0.17), GOLD);
        }
        ctx.drawImage(made.keeper.image, 0, 0);
        disc(ctx, x, y, ball, "#f2c200", "#7a5c00", h * 0.011);
        ctx.shadowColor = "rgba(20, 40, 80, 0.3)";
        ctx.shadowBlur = 14;
        ctx.shadowOffsetY = 6;
        ctx.drawImage(made.shooter.image, fromX - made.shooter.x, down);
    }
    function board(ctx, x, y) {
        ctx.save();
        ctx.translate(x, y);
        for (const [color, grow] of [["#ffffff", 12], [NAVY, 0]]) {
            ctx.beginPath();
            ctx.roundRect(-190 - grow, -62 - grow, 380 + 2 * grow, 124 + 2 * grow, 20 + grow);
            ctx.fillStyle = color;
            ctx.fill();
        }
        disc(ctx, -140, 0, 20, YOU, "#ffffff", 4);
        disc(ctx, 140, 0, 20, THEM, "#ffffff", 4);
        ctx.fillStyle = "#ffffff";
        ctx.textAlign = "center";
        ctx.font = `800 96px ${FONT}`;
        ctx.fillText(score.yours, -66, 34);
        ctx.fillText(score.theirs, 66, 34);
        ctx.fillRect(-14, -5, 28, 10);
        ctx.restore();
    }
    async function compose(head) {
        const canvas = document.createElement("canvas"), ctx = canvas.getContext("2d"), top = head ? HEAD : GAP;
        const w = Math.round((WIDE - GAP * (ROUNDS + 1)) / ROUNDS), h = (TALL - top - GAP - FOOT) / 2;
        [canvas.width, canvas.height] = [WIDE, TALL];
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, WIDE, TALL);
        shots.forEach((shot, i) => {
            ctx.save();
            ctx.translate(GAP + (i >> 1) * (w + GAP), top + (shot.blue ? 0 : h + GAP));
            ctx.beginPath();
            ctx.rect(0, 0, w, h);
            ctx.clip();
            panel(ctx, shot, w, h);
            ctx.restore();
        });
        board(ctx, WIDE / 2, top + h + GAP / 2);
        if (head) {
            ctx.fillStyle = "#111111";
            ctx.textAlign = "center";
            ctx.font = `800 68px ${FONT}`;
            ctx.fillText(head, WIDE / 2, 82);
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
        won: [translated("あなたの勝ち"), translated("3 回の攻防、{score} で勝ちました"), translated("{n} 人目の勝者")],
        lost: [translated("相手の勝ち"), translated("3 回の攻防、{score} で負けました"), translated("{n} 人が負けた")],
        drawn: [translated("引き分け"), translated("3 回の攻防、{score} で引き分けました"), translated("{n} 人目の引き分け")],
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
            const mine = total === yours, taken = shots.filter((shot) => shot.blue === mine);
            [...total.parentElement.cells].slice(1, -1).forEach((cell, n) => {
                const shot = taken[n];
                [cell.className, cell.textContent] = !shot ? ["", ""] : shot.goal ? ["hit", "○"] : ["miss", "×"];
                cell.toggleAttribute("aria-current", blue === mine && n === taken.length);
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
