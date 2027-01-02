(() => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const here = document.currentScript.src;
    const scene = document.getElementById("top-scene");
    if (!scene || !matchMedia("(scripting: enabled)").matches) return;

    const stage = scene.querySelector(".top-stage");
    const canvas = scene.querySelector("canvas");
    const title = scene.querySelector(".top-title");
    const bar = scene.querySelector(".game-bar");
    let ctx = canvas.getContext("2d");
    const calm = matchMedia("(prefers-reduced-motion: reduce)");
    const game = "game" in scene.dataset;

    const BONES = ["hip0", "hip1", "shoulder0", "shoulder1", "head", "elbow0", "elbow1", "hand0", "hand1", "knee0", "knee1",
        "heel0", "heel1", "toe0", "toe1"];
    const PEOPLE = 14, REFEREES = 2;
    const KEEPERS = [0, 7], PIVOT = 6;
    const PLAYERS = PEOPLE * BONES.length * 3, THEM = REFEREES * BONES.length * 3, SERIES = PLAYERS + THEM;
    const RATE = 25, BALL = 2, POINTS = SERIES + BALL * 3, NOW = 3, CALL = POINTS + NOW, CALLS = 4, LATE = CALL + CALLS, LEFT = LATE + 1;
    const HEAD = 4, SENT = CALL - THEM, CALLED = THEM + 1;
    const CHUNK = 0.2, SPARE = 0.3, LEAD = 0.1;
    const SLOW = 0.14, PULL = 0.22, WATCH = 0.6, SOON = 5, NEXT = 3, LEAST = 6, THINK = 4.4, SHOWN = 0.42, RUN = 16, HURRY = 2, KEPT = 60, WINDUP = 9, GRIP = 0.25;
    const FOUL = 1, GOAL = 2, THROW_IN = 4, PASSIVE = 6;
    const RESUMES = [1.9, 4.2, translated("フリースローで再開")];
    const SAYS = {
        [FOUL]: [[0, 1.9, translated("ホールディング（つかむ違反）")], RESUMES],
        [GOAL]: [[1.1, 3.5, translated("得点")]],
        3: [[0, 1.6, translated("スローオフ")]],
        [THROW_IN]: [[0.5, 2.9, translated("スローイン")]],
        5: [[0.6, 3, translated("ゴールキーパースロー")]],
        [PASSIVE]: [[0, 1.9, translated("パッシブプレー")], RESUMES],
    };
    const WARNS = translated("パッシブプレー あと {n} 本"), SHOOT = "すぐ打つ", NEEDS = { [SHOOT]: 0, "ユーゴ（左バックに預ける）": 2, "ユーゴ（左サイドに預ける）": 3 };
    const CORNERS = ["left_high", "right_high", "left_low", "right_low"], FACING = ["right_high", "left_high", "right_low", "left_low"];
    const OURS = [
        ["near_high", "far_low", "ユーゴ（左サイドに預ける）"],
        ["far_high", "far_high", "すぐ打つ（右バック）"],
        ["far_low", "near_high", "ユーゴ（左バックに預ける）"],
    ];
    const SURE = ["near_high", "far_low", "すぐ打つ（左バック）"];
    const THEIRS = [
        SURE,
        ["wide", "near_high", "ユーゴ（左サイドに預ける）"],
        ["far_low", "near_high", "すぐ打つ（センター）"],
        ["far_high", "far_high", "すぐ打つ（右バック）"],
    ];
    function asks(blue, wall, move) {
        const all = [{ do: "formation", side: "defense", name: blue ? "6-0" : wall }];
        if (move) {
            const [aim, guard, name, pressed] = move, shoots = pressed && (name === SHOOT ? { must_shoot: true } : { no_shot: true });
            all.push({ do: "aim", to: aim }, { do: "guard", to: guard }, { do: "move", name, by: blue ? "white" : "black", ...shoots });
        }
        return all;
    }

    function joined(all, them, calls, late, left) {
        const made = [];
        for (let i = HEAD, n = 0, c = 0; i < all.length; i += SENT, n += CALLED, c += CALLS) {
            const one = new Float32Array(LEFT + 1), foul = them?.[n + THEM];
            one.set(all.subarray(i, i + PLAYERS));
            one.set(all.subarray(i + PLAYERS, i + SENT), SERIES);
            if (them) one.set(them.subarray(n, n + THEM), PLAYERS);
            if (calls) one.set(calls.subarray(c, c + CALLS), CALL);
            else if (foul) one.set([foul, FOUL, 1], CALL);
            one[LATE] = late?.[made.length] ?? 0;
            one[LEFT] = (left?.[made.length] ?? 0) - 1;
            made.push(one);
        }
        return made;
    }

    const clamp = (v) => Math.min(1, Math.max(0, v));
    const lerp = (a, b, s) => a + (b - a) * s;
    const mix = (a, b, s) => a.map((v, i) => lerp(v, b[i], s));
    const ease = (s) => s * s * (3 - 2 * s);

    const tints = new Map();
    const channels = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
    function tint(a, b, s) {
        const key = a + b + s;
        let made = tints.get(key);
        if (!made) {
            const to = channels(b);
            made = "#" + channels(a).map((v, i) => Math.round(lerp(v, to[i], s)).toString(16).padStart(2, "0")).join("");
            if (tints.size > 2000) tints.clear();
            tints.set(key, made);
        }
        return made;
    }

    let width = 0, height = 0, wide = false, underTitle = 0, underBar = 0, family = "";
    function measure() {
        width = stage.clientWidth;
        height = stage.clientHeight;
        wide = width > 720;
        underTitle = title.offsetHeight + 64;
        if (bar) underBar = 2 * (bar.offsetTop + bar.offsetHeight);
        family = getComputedStyle(title).fontFamily;
        const ratio = Math.min(2, devicePixelRatio);
        canvas.width = Math.round(width * ratio);
        canvas.height = Math.round(height * ratio);
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
    }

    let motion, frames = [], gone = 0, t = 0, pace = [0, 0];
    const frame = (n) => frames[Math.min(frames.length - 1, Math.max(0, n - gone))];
    const held = () => (gone + frames.length - 1) / RATE;
    function pose(dt) {
        const { now, ball, centre } = motion, x = t * RATE, f = Math.floor(x), s = x - f;
        const [a, b, c, d] = [-1, 0, 1, 2].map((k) => frame(f + k));
        for (let i = 0; i < SERIES; i++) {
            const p = a[i], q = b[i], r = c[i], u = d[i];
            now[i] = q + 0.5 * s * (r - p + s * (2 * p - 5 * q + 4 * r - u + s * (3 * (q - r) + u - p)));
        }
        const y = x * BALL, n = Math.floor(y);
        for (let axis = 0; axis < 3; axis++) {
            const [from, to] = [n, n + 1].map((k) => frame(Math.floor(k / BALL))[SERIES + k % BALL * 3 + axis]);
            ball[axis] = lerp(from, to, y - n);
        }
        for (const axis of [0, 1]) {
            let to = ball[axis] * 0.45;
            for (let who = 0; who < PEOPLE; who++) {
                if (!KEEPERS.includes(who)) to += now[who * BONES.length * 3 + axis] / (PEOPLE - KEEPERS.length) * 0.55;
            }
            centre[axis] ??= to;
            pace[axis] += (12 * (to - centre[axis]) - 7 * pace[axis]) * dt;
            centre[axis] += pace[axis] * dt;
        }
    }

    const DEGREE = Math.PI / 180;
    const STOPS = [0, 0.33, 0.6, 0.929];
    const lensOf = () => Math.min(width * 1.5, height * 1.9);
    const centre = () => motion?.centre ?? [8, 10];
    const ACROSS = 30;
    function besideView([x, y] = centre()) {
        const at = [20 + (x - 20) * 1.02, 10, 0];
        const [ex, ey, ez] = [20 - at[0], 29, 13];
        const flat = Math.hypot(ex, ey), far = Math.hypot(ex, ey, ez), pitch = Math.atan2(ez, flat);
        const drop = (d) => lensOf() * d * Math.sin(pitch) / (far + d * Math.cos(pitch));
        const edge = 10 * flat / ey, span = drop(edge) - drop(-edge);
        const [head, low, most, aside] = game ? [underBar + (height > width ? 30 : 0), height - 76, width * far / (lensOf() * ACROSS), 0]
            : [wide ? height * 0.2 : underTitle, height * 0.645, 1.45, wide ? 0.13 : 0];
        const tele = Math.min(most, (low - head) / span);
        return {
            yaw: Math.atan2(ey, ex) / DEGREE, pitch: pitch / DEGREE, far, x: at[0], y: 10 + (y - 10) * 0.25, z: 0,
            lift: (head + tele * drop(edge)) / height, tele, aside,
        };
    }
    function viewAt(p) {
        const side = (centre()[0] - 20) / 12, low = wide ? ((side + 1) / 2) ** 2 : 0;
        const views = [
            { yaw: 0, pitch: 89, far: 33, x: wide ? 23.5 + 8 * side : 20 + 4.5 * side, y: 10, z: 0, lift: wide ? 0.65 - 0.05 * side : 0.5, tele: wide ? 0.62 : 1, aside: 0 },
            { yaw: 4, pitch: 48, far: 25, x: 20 + 8.5 * side + 3.5 * low, y: 10, z: 0.4, lift: 0.5, tele: wide ? 0.8 : 1, aside: 0 },
            { yaw: 17, pitch: 17, far: 18, x: 20 + 12 * side + 1.5 * low, y: 10, z: 0.9, lift: 0.42, tele: 1, aside: 0 },
            besideView(),
        ];
        const next = STOPS.findIndex((v) => v >= p), n = Math.max(0, (next < 0 ? 3 : next) - 1);
        const s = ease(clamp((p - STOPS[n]) / (STOPS[n + 1] - STOPS[n])));
        return blend(views[n], views[n + 1], s);
    }

    const blend = (a, b, s) => Object.fromEntries(Object.keys(a).map((k) => [k, lerp(a[k], b[k], s)]));
    let shot, focus = 0, behind = 0, speed = 1;
    const joint = (who, name, now = motion.now) => {
        const i = (who * BONES.length + BONES.indexOf(name)) * 3;
        return now.subarray(i, i + 3);
    };
    function behindOf(x, y, mouth, back, aside) {
        const far = Math.hypot(x - mouth, y - 10), u = [(x - mouth) / far, (y - 10) / far];
        return [x + u[0] * back - u[1] * aside, y + u[1] * back + u[0] * aside];
    }
    function gaze(from, to, focal, lift) {
        const d = from.map((v, i) => v - to[i]), far = Math.hypot(...d);
        return {
            yaw: Math.atan2(d[1], d[0]) / DEGREE, pitch: Math.asin(d[2] / far) / DEGREE, far,
            x: to[0], y: to[1], z: to[2], lift, tele: focal / lensOf(), aside: 0,
        };
    }
    function ownView() {
        const [x, y, z] = joint(shot.blue ? shot.who : KEEPERS[0], "head");
        const to = shot.blue ? [0, 10, 1] : [...shot.spot, 1.2];
        const from = mix([x, y], to, 0.15 / Math.hypot(to[0] - x, to[1] - y));
        return gaze([...from, z + 0.05], to, Math.min(width * 1.65, height * (game ? 1.9 : 1.35)), shot.blue ? 0.42 : 0.46);
    }
    function passView() {
        const [x, y] = joint(PIVOT, "head"), [along, across] = shot.side;
        return gaze([x + along, y + across, 4.6], [x, y, 1.1], Math.min(width * 1.3, height * 0.95), 0.5);
    }
    function backView() {
        if (shot.side) return passView();
        const [x, y] = shot.spot;
        if (!shot.blue) {
            const focal = Math.min(width * 2.1, height * 1.65), room = Math.atan(width / 2 / focal - 0.1);
            const angle = Math.atan2(y - 10, 40 - x);
            const seen = room + Math.asin(Math.min(1, 8.6 * Math.sin(room) / Math.hypot(40 - x, y - 10)));
            const yaw = (Math.max(-seen, Math.min(seen, angle)) - angle) / DEGREE;
            return { ...gaze([48.6, 10, 3.6], [40, 10, 1], focal, 0.5), yaw };
        }
        return gaze([...behindOf(x, y, 0, 4.5, y < 10 ? 0.8 : -0.8), 2.7], [0, 10, 1], Math.min(width * 1.9, height * 1.1), 0.4);
    }
    function view(p) {
        const from = viewAt(p);
        return shot ? blend(from, blend(ownView(), backView(), ease(behind)), ease(focus)) : from;
    }
    let eye, right, ahead, up, focal, middle, level;
    function aim(view) {
        const sy = Math.sin(view.yaw * DEGREE), cy = Math.cos(view.yaw * DEGREE);
        const sp = Math.sin(view.pitch * DEGREE), cp = Math.cos(view.pitch * DEGREE);
        eye = [view.x + view.far * cp * cy, view.y + view.far * cp * sy, view.z + view.far * sp];
        right = [-sy, cy];
        ahead = [-cp * cy, -cp * sy, -sp];
        up = [-sp * cy, -sp * sy, cp];
        focal = lensOf() * view.tele;
        middle = width * (0.5 + view.aside);
        level = height * view.lift;
    }
    function project(p) {
        const x = p[0] - eye[0], y = p[1] - eye[1], z = p[2] - eye[2];
        const deep = x * ahead[0] + y * ahead[1] + z * ahead[2];
        const k = focal / Math.max(deep, 0.2);
        return { x: middle + (x * right[0] + y * right[1]) * k, y: level - (x * up[0] + y * up[1] + z * up[2]) * k, k, deep };
    }

    const outside = (a, b, room) => (a.x < -room && b.x < -room) || (a.x > width + room && b.x > width + room)
        || (a.y < -room && b.y < -room) || (a.y > height + room && b.y > height + room);
    function lines(list, color, metres) {
        ctx.strokeStyle = color;
        ctx.lineCap = "round";
        const thin = new Path2D();
        for (const points of list) {
            let from = project(points[0]);
            for (let i = 1; i < points.length; i++) {
                const a = points[i - 1], b = points[i], last = project(b);
                if (from.deep > 0.3 && last.deep > 0.3 && Math.max(from.k, last.k) * metres <= 1) {
                    if (!outside(from, last, 2)) {
                        thin.moveTo(from.x, from.y);
                        thin.lineTo(last.x, last.y);
                    }
                    from = last;
                    continue;
                }
                const pieces = Math.max(1, Math.ceil(Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2])));
                for (let n = 1; n <= pieces; n++) {
                    const to = n === pieces ? last : project(mix(a, b, n / pieces));
                    const thick = Math.max(1, metres * (from.k + to.k) / 2);
                    if (from.deep > 0.3 && to.deep > 0.3 && !outside(from, to, thick)) {
                        ctx.lineWidth = thick;
                        ctx.beginPath();
                        ctx.moveTo(from.x, from.y);
                        ctx.lineTo(to.x, to.y);
                        ctx.stroke();
                    }
                    from = to;
                }
            }
        }
        ctx.lineWidth = 1;
        ctx.stroke(thin);
    }

    function around(x, radius) {
        const inward = x ? -1 : 1, points = [];
        const from = radius > 8.5 ? Math.acos(8.5 / radius) : 0;
        for (let i = 0; i <= 24; i++) {
            const a = from + (Math.PI / 2 - from) * i / 24;
            points.push([x + inward * radius * Math.sin(a), 11.5 + radius * Math.cos(a), 0]);
        }
        return [...points, ...points.map(([px, py]) => [px, 20 - py, 0]).reverse()];
    }
    function dashes(points) {
        const out = [];
        let walked = 0;
        for (let i = 1; i < points.length; i++) {
            const [a, b] = [points[i - 1], points[i]], long = Math.hypot(a[0] - b[0], a[1] - b[1]);
            for (let at = Math.floor(walked / 0.3) * 0.3; at < walked + long; at += 0.3) {
                const from = Math.max(at, walked), to = Math.min(at + 0.15, walked + long);
                if (to > from) out.push([mix(a, b, (from - walked) / long), mix(a, b, (to - walked) / long)]);
            }
            walked += long;
        }
        return out;
    }
    const MARKS = [
        [[0, 0, 0], [40, 0, 0], [40, 20, 0], [0, 20, 0], [0, 0, 0]],
        [[20, 0, 0], [20, 20, 0]],
        [...Array(33)].map((_, i) => [20 + 2 * Math.cos(i * Math.PI / 16), 10 + 2 * Math.sin(i * Math.PI / 16), 0]),
        ...[0, 40].flatMap((x) => {
            const inward = x ? -1 : 1;
            return [
                around(x, 6),
                ...dashes(around(x, 9)),
                [[x + 7 * inward, 9.5, 0], [x + 7 * inward, 10.5, 0]],
                [[x + 4 * inward, 9.93, 0], [x + 4 * inward, 10.07, 0]],
            ];
        }),
    ];
    function court(look) {
        if (look.grid > 0.001) {
            const till = 40 * look.grid, grid = [];
            for (let x = 0; x <= till; x++) grid.push([[x, 0, 0], [x, 20, 0]]);
            for (let y = 0; y <= 20; y++) grid.push([[0, y, 0], [till, y, 0]]);
            lines(grid, "#cfd9e4", 0.01);
        }
        lines(MARKS, "#5d6977", 0.05);
    }
    const goals = (look, front) => [0, 40].filter((x) => (x ? eye[0] > 40 : eye[0] < 0) === front).forEach((x) => goal(x, look));

    function block([a, b, half, color, edge]) {
        const lo = a.map((v, i) => Math.min(v, b[i]) - half[i]), hi = a.map((v, i) => Math.max(v, b[i]) + half[i]);
        for (const axis of [0, 1, 2]) {
            const at = eye[axis] > hi[axis] ? hi[axis] : eye[axis] < lo[axis] ? lo[axis] : undefined;
            if (at === undefined) continue;
            const [u, v] = [0, 1, 2].filter((i) => i !== axis);
            const face = [[lo[u], lo[v]], [hi[u], lo[v]], [hi[u], hi[v]], [lo[u], hi[v]]].map(([m, n]) => {
                const p = [];
                p[axis] = at;
                p[u] = m;
                p[v] = n;
                return project(p);
            });
            if (face.some((q) => q.deep < 0.3)) continue;
            ctx.beginPath();
            face.forEach((q) => ctx.lineTo(q.x, q.y));
            ctx.closePath();
            ctx.fillStyle = tint(color, axis === 2 ? "#ffffff" : "#1c2733", [0, 0.16, 0.12][axis]);
            ctx.fill();
            ctx.lineWidth = Math.max(0.5, 0.008 * face[0].k);
            ctx.lineJoin = "round";
            ctx.strokeStyle = edge;
            ctx.stroke();
        }
    }
    function catchNet(x, cols, rows, weave, at) {
        const top = 1.95, tall = 1.8, pull = 2.6, hit = struck?.x === x && struck;
        const falls = [...Array(rows + 1)].map((_, row) => tall * row / rows);
        const hung = [...Array(cols + 1)].map((_, col) => {
            const y = 8.5 + 3 * col / cols, fold = 0.056 * Math.sin(y * 7.3) + 0.032 * Math.sin(y * 17 + 1);
            return falls.map((down) => {
                const low = down / top, deep = HANG + low * fold;
                if (!hit) return at(deep, y, top - down * weave);
                const { push } = hit, [, by, bz] = motion.ball, aside = by - y, above = bz - top + down, apart = Math.abs(y - hit.y);
                const near = push * Math.min(1, down * 4) * Math.exp(-Math.hypot(aside, above) / 0.35);
                const late = Math.max(0, t - hit.at - 0.1 * low - 0.12 * apart);
                const swing = Math.min(0.62, 3.2 * hit.most) * low ** 1.5 * Math.exp(-apart / 1.4 - late / 1.1) * Math.sin(late * 4.4);
                const lift = pull * near * above + 1.1 * push * Math.max(0, above) * Math.exp(-Math.abs(aside) / 0.6) + 1.9 * swing * swing;
                const z = top - (down - lift) * weave;
                return at(Math.min(deep + near + swing, 1.08 - 0.1 * z), y + pull * near * aside, z);
            });
        });
        return [...hung, ...falls.map((_, row) => hung.map((line) => line[row]))];
    }
    function goal(x, { rise, thick, weave, stripe }) {
        const out = x ? 1 : -1, centre = project([x, 10, 1]), k = centre.k;
        if (centre.deep < 2 || outside(centre, centre, 3 * k)) return;
        const at = (d, y, z) => [x + out * d * rise, y, z * rise], sag = (s) => Math.sin(Math.PI * s);
        const wires = (sets, metres, least, color, alpha) => {
            const keep = ctx.globalAlpha;
            ctx.beginPath();
            for (const points of sets) {
                points.forEach((p, i) => {
                    const q = project(p);
                    if (i) ctx.lineTo(q.x, q.y);
                    else ctx.moveTo(q.x, q.y);
                });
            }
            ctx.lineWidth = Math.max(least, metres * k);
            ctx.strokeStyle = color;
            ctx.lineCap = ctx.lineJoin = "round";
            ctx.globalAlpha = keep * alpha;
            ctx.stroke();
            ctx.globalAlpha = keep;
        };
        if (weave > 0.01) {
            const close = k > 45, shown = Math.min(1, weave * 4), mesh = close ? 0.1 : 0.2, cols = Math.round(3 / mesh), rows = Math.round(2 / mesh), net = [];
            const deepAt = (z) => 1.1 - 0.1 * z;
            const back = (y, z) => at(deepAt(z) + 0.1 * sag(z / 2) * sag((y - 8.5) / 3), y, z);
            const eighths = [...Array(9)].map((_, i) => i / 8), reached = (z) => 1 - z / 2 <= weave;
            for (let i = 0; i <= cols; i++) {
                const y = 8.5 + 3 * i / cols;
                net.push([at(0.04, y, 2), at(0.45, y, 1.97), ...eighths.map((s) => back(y, 2 - 2 * s * weave))]);
            }
            for (let i = 0; i <= rows; i++) {
                const z = 2 * i / rows;
                if (reached(z)) net.push(eighths.map((s) => back(8.5 + 3 * s, z)));
            }
            for (let d = mesh; d < 0.85; d += mesh) net.push([at(d, 8.5, 2), at(d, 10, 1.96), at(d, 11.5, 2)]);
            for (const y of [8.5, 11.5]) {
                for (let i = 1; i < rows; i++) {
                    const z = 2 * i / rows;
                    if (reached(z)) net.push([at(0.04, y, z), at(deepAt(z), y, z)]);
                }
                for (let d = mesh; d < 1.05; d += mesh) {
                    const top = Math.min(d, 0.9);
                    net.push([at(top, y, 2), at(lerp(top, d, weave), y, 2 - 2 * weave)]);
                }
            }
            wires(net, 0.006, 0.45, "#7f8c9b", (close ? 0.55 : 0.5) * shown);
            wires(catchNet(x, cols, rows, weave, at), 0.013, 0.55, "#4d5b6b", (close ? 0.75 : 0.6) * shown);
        }
        const bone = "#5d6977", s = lerp(0.014, 0.04, thick);
        const pipe = [
            [at(0.04, 8.5, 0), at(1.1, 8.5, 0), at(1.1, 11.5, 0), at(0.04, 11.5, 0)],
            ...[8.5, 11.5].map((y) => [at(0.04, y, 2), at(0.9, y, 2), at(1.1, y, 0)]),
        ];
        if (thick < 0.98) pipe.push([at(0.9, 8.5, 2), at(0.9, 11.5, 2)]);
        wires(pipe, lerp(0.012, 0.035, thick), 0.9, tint("#a3afbc", "#76828f", thick), 1);
        const red = [tint(bone, "#d23b2e", stripe), tint(bone, "#8e2f26", stripe)];
        const white = [tint(bone, "#ffffff", stripe), tint(bone, "#8f9baa", stripe)];
        const post = [s, s, 0], bar = [s, 0, s], bands = [];
        for (const y of [8.5 - s, 11.5 + s]) {
            bands.push([at(0.04, y, 1.8), at(0.04, y, 2 + 2 * s), post, ...red]);
            for (let i = 0; i < 9; i++) {
                bands.push([at(0.04, y, 1.8 - 0.2 * (i + 1)), at(0.04, y, 1.8 - 0.2 * i), post, ...(i % 2 ? red : white)]);
            }
        }
        for (let i = -1; i < 14; i++) {
            const from = 8.7 + 0.2 * i;
            bands.push([at(0.04, from, 2 + s), at(0.04, from + 0.2, 2 + s), bar, ...(i % 2 ? red : white)]);
        }
        bands.map((b) => [project(mix(b[0], b[1], 0.5)).deep, b]).sort((a, b) => b[0] - a[0]).forEach(([, b]) => block(b));
        if (thick < 0.95) {
            const r = lerp(0.075, 0.02, thick);
            ctx.fillStyle = bone;
            ctx.beginPath();
            for (const y of [8.5, 11.5]) {
                for (const [d, z] of [[0.04, 0], [0.04, 2], [0.9, 2], [1.1, 0]]) {
                    const q = project(at(d, y, z));
                    limb(q, q, r, r, 0);
                }
            }
            ctx.fill();
        }
    }

    function limb(p, q, ra, rb, grow) {
        if (p.deep < 0.3 || q.deep < 0.3) return;
        const r1 = Math.max(0.2, Math.max(0.55, ra * p.k) + grow), r2 = Math.max(0.2, Math.max(0.55, rb * q.k) + grow);
        const long = Math.hypot(q.x - p.x, q.y - p.y);
        if (long <= Math.abs(r1 - r2) + 0.01) {
            const big = r1 > r2 ? p : q, r = Math.max(r1, r2);
            ctx.moveTo(big.x + r, big.y);
            ctx.arc(big.x, big.y, r, 0, Math.PI * 2);
            return;
        }
        const to = Math.atan2(q.y - p.y, q.x - p.x), open = Math.acos((r1 - r2) / long);
        ctx.moveTo(p.x + r1 * Math.cos(to + open), p.y + r1 * Math.sin(to + open));
        ctx.arc(p.x, p.y, r1, to + open, to - open + Math.PI * 2);
        ctx.arc(q.x, q.y, r2, to - open, to + open);
        ctx.closePath();
    }

    const LEG = (s) => [["hip" + s, "knee" + s, 0.09, 0.062], ["knee" + s, "ankle" + s, 0.06, 0.04],
        ["ankle" + s, "heel" + s, 0.042, 0.045], ["heel" + s, "toe" + s, 0.05, 0.04]];
    const ARM = (s) => [["shoulder" + s, "elbow" + s, 0.062, 0.044], ["elbow" + s, "hand" + s, 0.042, 0.034],
        ["hand" + s, "hand" + s, 0.05, 0.05]];
    const PARTS = [
        { by: "knee0", side: 0, bits: LEG(0) }, { by: "elbow0", side: 0, bits: ARM(0) },
        { by: "knee1", side: 1, bits: LEG(1) }, { by: "elbow1", side: 1, bits: ARM(1) },
        {
            by: "chest", side: 0, trunk: true,
            bits: [["shoulder0", "shoulder1", 0.075, 0.075], ["shoulder0", "waist0", 0.075, 0.08], ["shoulder1", "waist1", 0.075, 0.08],
                ["waist0", "hip0", 0.08, 0.09], ["waist1", "hip1", 0.08, 0.09], ["hip0", "hip1", 0.09, 0.09], ["low", "high", 0.1, 0.125]],
        },
        { by: "head", side: 0, head: true, bits: [["throat", "head", 0.05, 0.05]] },
    ];
    const BETWEEN = [["waist0", "hip0", "shoulder0", 0.18], ["waist1", "hip1", "shoulder1", 0.18], ["low", "hips", "neck", 0.25],
        ["high", "hips", "neck", 0.8], ["chest", "hips", "neck", 0.5], ["throat", "neck", "head", 0.3], ["belly", "hips", "neck", 0.4]];
    const DOTS = ["shoulder", "elbow", "hand", "hip", "knee", "ankle", "toe"].flatMap((name) => [name + 0, name + 1]);
    const TEAMS = [
        { main: "#1f6fd1", deep: "#164f97", light: "#7db4f5" },
        { main: "#4a5562", deep: "#333c47", light: "#a3afbc" },
        { main: "#0b8f6a", deep: "#08664c", light: "#5fc9a4" },
    ];

    function ankle(heel, toe) {
        const along = toe.map((v, i) => v - heel[i]), long = Math.hypot(...along), u = along.map((v) => v / long);
        const flat = Math.hypot(u[0], u[1]), up = [-u[0] * u[2] / flat, -u[1] * u[2] / flat, flat];
        return heel.map((v, i) => v + 0.06 * u[i] + 0.07 * up[i]);
    }
    function poseOf(who, rise) {
        const { now } = motion, real = {}, seen = {}, first = who * BONES.length * 3;
        BONES.forEach((name, i) => (real[name] = [...now.subarray(first + i * 3, first + i * 3 + 3)]));
        real.hips = mix(real.hip0, real.hip1, 0.5);
        real.neck = mix(real.shoulder0, real.shoulder1, 0.5);
        for (const side of [0, 1]) real["ankle" + side] = ankle(real["heel" + side], real["toe" + side]);
        const foot = real.hips.slice(0, 2);
        for (const name in real) real[name] = [lerp(foot[0], real[name][0], rise), lerp(foot[1], real[name][1], rise), real[name][2] * rise];
        for (const [name, a, b, s] of BETWEEN) real[name] = mix(real[a], real[b], s);
        for (const name in real) seen[name] = project(real[name]);
        return { seen, foot };
    }
    function person(seen, colors, { rise, thick, shade }) {
        const k = seen.hips.k, size = (r) => lerp(0.008, r, thick);
        const put = (part, color, grow, dx = 0, dy = 0) => {
            ctx.fillStyle = color;
            if (dx) ctx.translate(dx, dy);
            if (part.trunk && thick > 0.02) {
                const keep = ctx.globalAlpha;
                ctx.globalAlpha = keep * thick;
                ctx.beginPath();
                for (const name of ["shoulder0", "shoulder1", "hip1", "hip0"]) ctx.lineTo(seen[name].x, seen[name].y);
                ctx.fill();
                ctx.globalAlpha = keep;
            }
            ctx.beginPath();
            for (const [a, b, ra, rb] of part.bits) {
                if (thick >= 0.02 || (a !== b && a !== "low")) limb(seen[a], seen[b], size(ra), size(rb), grow);
            }
            if (part.head) limb(seen.head, seen.head, lerp(0.1, 0.115, thick), lerp(0.1, 0.115, thick), grow);
            ctx.fill();
            if (dx) ctx.translate(-dx, -dy);
        };
        if (rise > 0.02) {
            const order = PARTS.map((part) => [seen[part.by].deep - (part.head ? 0.05 : 0), part]).sort((a, b) => b[0] - a[0]);
            const edge = thick * Math.max(1, 0.025 * k) * lerp(1, 0.6, shade);
            if (edge > 0.05) for (const [, part] of order) put(part, "#ffffff", edge);
            for (const [, part] of order) {
                const { base, main, light } = colors.sides[part.side];
                put(part, base, 0);
                if (shade > 0.02) {
                    const d = k * shade;
                    put(part, main, -0.02 * d, -0.018 * d, -0.022 * d);
                    put(part, light, -0.052 * d, -0.03 * d, -0.038 * d);
                }
            }
        }
        if (thick < 0.9) {
            const r = lerp(0.45 * (1 - rise) ** 2 + 0.05, 0.03, thick);
            ctx.fillStyle = colors.main;
            ctx.beginPath();
            for (const name of DOTS) limb(seen[name], seen[name], r, r, 0);
            if (thick < 0.02) limb(seen.head, seen.head, Math.max(r, 0.1), Math.max(r, 0.1), 0);
            ctx.fill();
        }
    }
    function shadow(x, y, radius) {
        const ring = [...Array(16)].map((_, i) => project([x + radius * Math.cos(i * Math.PI / 8), y + radius * Math.sin(i * Math.PI / 8), 0]));
        if (ring.some((q) => q.deep < 0.3)) return;
        ctx.beginPath();
        ring.forEach((q) => ctx.lineTo(q.x, q.y));
        ctx.fillStyle = "rgba(20, 40, 70, 0.16)";
        ctx.fill();
    }
    function players(look, alpha) {
        const { rise, thick, shade } = look;
        const teams = TEAMS.map((team) => {
            const bone = tint(team.light, team.main, Math.min(1, thick * 3));
            return {
                main: team.main,
                sides: [team.main, team.deep].map((side) => {
                    const flat = tint(bone, side, Math.min(1, thick * 1.5));
                    return { base: tint(flat, team.deep, shade), main: tint(flat, team.main, shade), light: tint(flat, team.light, shade) };
                }),
            };
        });
        const [bx, by, bz] = motion.ball;
        const all = [...Array(motion.bodies).keys()].map((who) => {
            const { seen, foot } = poseOf(who, rise);
            const gap = Math.hypot(...joint(who, "head").map((v, i) => v - eye[i]));
            return {
                foot, deep: seen.belly.deep,
                draw() {
                    ctx.globalAlpha = alpha * clamp((gap - 0.5) / 0.9);
                    person(seen, teams[Math.floor(who / 7)], look);
                    ctx.globalAlpha = alpha;
                },
            };
        });
        ctx.globalAlpha = alpha * rise;
        for (const { foot } of all) shadow(...foot, 0.25);
        shadow(bx, by, 0.09);
        ctx.globalAlpha = alpha;
        all.push({
            deep: rise < 0.6 ? -1 : project([bx, by, bz]).deep,
            draw() {
                const q = project([bx, by, bz * rise]);
                if (q.deep < 0.3) return;
                ctx.beginPath();
                ctx.arc(q.x, q.y, lerp(0.24, 0.095, rise) * q.k, 0, Math.PI * 2);
                ctx.fillStyle = "#f2c200";
                ctx.fill();
                ctx.strokeStyle = "#7a5c00";
                ctx.lineWidth = Math.max(1, 0.025 * q.k);
                ctx.stroke();
            },
        });
        all.sort((a, b) => b.deep - a.deep).forEach((one) => one.draw());
        ctx.globalAlpha = 1;
    }

    function field(look, alpha, under) {
        court(look);
        goals(look, false);
        under?.();
        if (motion) players(look, alpha);
        goals(look, true);
    }

    function draw(p, alpha) {
        const made = lerp(p, 1, focus), step = (a, b) => ease(clamp((made - a) / (b - a)));
        const look = {
            rise: step(0.05, 0.22), thick: step(0.27, 0.45), shade: step(0.4, 0.56),
            grid: step(0.06, 0.26), weave: step(0.29, 0.52), stripe: step(0.35, 0.53),
        };
        aim(view(p));
        ctx.clearRect(0, 0, width, height);
        field(look, alpha);
        const dim = ease(focus) * (1 - ease(behind));
        if (dim > 0.01) {
            const shade = ctx.createRadialGradient(middle, level, height * 0.12, middle, level, Math.hypot(width, height) * 0.62);
            shade.addColorStop(0, "rgba(16, 30, 48, 0)");
            shade.addColorStop(1, `rgba(16, 30, 48, ${0.62 * dim})`);
            ctx.fillStyle = shade;
            ctx.fillRect(0, 0, width, height);
        }
        if (call && look.rise > 0.5 && shot?.phase !== "aim") signal();
        if (motion && look.rise > 0.5) warn();
    }

    function paint(pen, one, view, w, h, show) {
        const kept = [ctx, width, height, motion, struck];
        [ctx, width, height, struck] = [pen, w, h, undefined];
        try {
            motion = { ...motion, now: one.subarray(0, SERIES), ball: one.subarray(SERIES, SERIES + 3) };
            aim(view());
            show({ rise: 1, thick: 1, shade: 1, grid: 0, weave: 1, stripe: 1 });
        } finally {
            [ctx, width, height, motion, struck] = kept;
        }
    }
    function called() {
        const one = frame(Math.floor(t * RATE)), centre = [...motion.centre], heard = { ...call, blasts: [call.at] };
        return {
            from: 0,
            long: 0,
            draw: (pen, step, w, h) => paint(pen, one, () => besideView(centre), w, h, (look) => {
                field(look, 1);
                signal(heard, heard.at + 0.6, true);
            }),
        };
    }
    function fitted(eye, points) {
        const span = (axis, all) => [Math.min(...all.map((p) => p[axis])), Math.max(...all.map((p) => p[axis]))];
        const made = gaze(eye, [0, 1, 2].map((axis) => span(axis, points).reduce((a, b) => a + b) / 2), height, 0.5);
        aim(made);
        const seen = points.map(project), [[left, right], [top, low]] = ["x", "y"].map((axis) => span(axis, seen));
        const near = 0.74 * Math.min(width / (right - left), height / (low - top));
        return {
            ...made, tele: made.tele * near,
            aside: near * (0.5 - (left + right) / 2 / width), lift: 0.5 + near * (0.5 - (top + low) / 2 / height),
        };
    }
    function flight(path, good) {
        const seen = path.map(project), first = seen[0], last = seen.at(-1), fade = ctx.createLinearGradient(first.x, first.y, last.x, last.y);
        fade.addColorStop(0, "rgba(245, 158, 11, 0.25)");
        fade.addColorStop(1, good ? "rgba(245, 158, 11, 0.95)" : "rgba(110, 120, 132, 0.8)");
        ctx.beginPath();
        for (let i = 1; i < seen.length; i++) limb(seen[i - 1], seen[i], 0.11 * (i - 1) / seen.length, 0.11 * i / seen.length, 0);
        ctx.fillStyle = fade;
        ctx.fill();
    }
    function lately(blue, goal) {
        if (call?.shows === PASSIVE) return called();
        const n = Math.floor(t * RATE) - gone, past = frames.slice(Math.max(0, n - KEPT), n + 2);
        const aimed = past.findLastIndex((one) => one[POINTS + 2] > 0 && (one[POINTS] === 1) === blue);
        if (aimed < 0) return;
        const mouth = blue ? 0 : 40, who = KEEPERS[blue ? 0 : 1] + past[aimed][POINTS + 2];
        const ball = (one, k = 0) => one.subarray(SERIES + 3 * k, SERIES + 3 * k + 3), apart = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
        const held = past.findLastIndex((one) => ["hand0", "hand1"].some((hand) => apart([...joint(who, hand, one)], ball(one)) < GRIP));
        const start = Math.max(aimed, held), flown = past.slice(start), far = (one) => apart([mouth, 10, 1], ball(one));
        const long = goal ? flown.length - 1 : flown.reduce((best, one, i) => (far(one) < far(flown[best]) ? i : best), 0);
        const trail = flown.flatMap((one) => [[...ball(one)], [...ball(one, 1)]]), head = joint(who, "head", flown[0]);
        const posts = (room, high) => [8.3 - room, 11.7 + room].flatMap((side) => [[mouth, side, 0], [mouth, side, high]]);
        const near = [...posts(0, 2.1), ...["head", "hand0", "hand1", "toe0", "toe1", "heel0", "heel1"].map((name) => [...joint(who, name, flown[0])]), trail[0]];
        const close = posts(1.3, 2.5), spot = (back, aside, high) => [...behindOf(head[0], head[1], mouth, back, aside), high], from = -Math.min(WINDUP, start);
        return {
            from,
            long,
            draw(pen, step, w, h) {
                const k = Math.max(from, Math.min(step, long)), go = ease(clamp(1.15 * k / Math.max(1, long))), at = joint(who, "head", past[start + Math.min(k, 0)]);
                const moved = (p) => [p[0] + at[0] - head[0], p[1] + at[1] - head[1], p[2]];
                const eye = mix(moved(spot(2.6, 2.6, 0.7)), spot(-1.6, 1.5, 2.1), go), points = near.map((p, i) => mix(i < 4 ? p : moved(p), close[i % 4], go));
                paint(pen, past[start + k], () => fitted(eye, points), w, h, (look) => field(look, 1, () => {
                    if (k > 0) flight(trail.slice(0, 2 * k + 1), k < long || blue === goal);
                }));
            },
        };
    }

    const HANG = 0.65;
    let struck;
    function strike() {
        const [bx, by] = motion.ball, x = bx < 20 ? 0 : 40, push = Math.max(0, Math.abs(bx - 20) - 20 + 0.095 - HANG);
        if (struck && t - struck.at >= 4) struck = undefined;
        if (push && struck?.x !== x) struck = { x, y: by, at: t, most: 0 };
        if (struck) Object.assign(struck, { push, most: Math.max(struck.most, push) });
    }
    let call;
    function listen() {
        const [by, shows, blows, since] = frame(Math.floor(t * RATE)).subarray(CALL);
        if (call && t - call.at >= SAYS[call.shows].at(-1)[1] && shows !== call.shows) call = undefined;
        if (SAYS[shows] && shows !== call?.shows) {
            call = { who: PEOPLE + by - 1, shows, at: t - since, spot: [motion.ball[0], motion.ball[1], 2.2], blasts: [], blew: 0 };
        }
        if (!call) return;
        const now = shows === call.shows ? blows : 0;
        if (now > call.blew) call.blasts.push(t);
        call.blew = now;
    }
    function signal({ who, shows, at, spot, blasts } = call, now = t, big = wide) {
        const since = now - at, { main } = TEAMS[2], from = project(joint(who, "head"));
        ctx.save();
        ctx.lineCap = ctx.lineJoin = "round";
        for (const age of blasts.flatMap((blast) => ([FOUL, PASSIVE].includes(shows) ? [0, 0.3, 0.6] : [0]).map((late) => (now - blast) * 1.6 - late))) {
            if (from.deep < 0.3 || age <= 0 || age > 1.2) continue;
            ctx.globalAlpha = clamp((1.2 - age) / 0.5);
            for (const side of [0, Math.PI]) {
                ctx.beginPath();
                ctx.arc(from.x, from.y, (0.3 + 0.75 * age) * from.k, side - 0.62, side + 0.62);
                for (const [color, thick] of [["#ffffff", 0.17], [main, 0.08]]) {
                    ctx.strokeStyle = color;
                    ctx.lineWidth = Math.max(1.5, thick * from.k);
                    ctx.stroke();
                }
            }
        }
        const said = SAYS[shows].find(([first, last]) => first <= since && since < last);
        if (said) say(...said, since, spot, big);
        ctx.restore();
    }
    function lettering(big) {
        const size = big ? 26 : 20;
        ctx.font = `800 ${size}px ${family}`;
        ctx.textAlign = "center";
        ctx.lineJoin = "round";
        ctx.strokeStyle = "#ffffff";
        ctx.fillStyle = TEAMS[2].deep;
        ctx.lineWidth = size * 0.3;
        return size;
    }
    function label(words, x, y) {
        ctx.strokeText(words, x, y);
        ctx.fillText(words, x, y);
    }
    const passes = () => frame(Math.floor(t * RATE))[LEFT], warnsAt = () => (game ? 84 : underTitle);
    function warn() {
        const left = passes();
        if (left < 0 || focus === 1) return;
        ctx.save();
        lettering(wide);
        ctx.globalAlpha = 1 - focus;
        const words = WARNS.replace("{n}", left);
        label(words, game ? 12 + ctx.measureText(words).width / 2 : width / 2, warnsAt());
        ctx.restore();
    }
    function say(first, last, words, since, spot, big) {
        const size = lettering(big), half = ctx.measureText(words).width / 2 + 10, to = project(spot);
        const home = stage.getBoundingClientRect(), high = game ? Math.max(to.y, 76) : to.y;
        const y = passes() >= 0 && Math.abs(high - warnsAt()) < size * 1.4 ? warnsAt() + size * 1.4 : high;
        const beside = rows.map((letters) => letters.at(-1).getBoundingClientRect())
            .filter((taken) => taken.top - home.top < y + 8 && taken.bottom - home.top > y - size)
            .map((taken) => taken.right - home.left + half);
        const over = Math.max(half, to.x), x = Math.min(width - half, lerp(over, Math.max(over, ...beside), Number(title.style.opacity)));
        ctx.globalAlpha = clamp((since - first) / 0.12) * clamp((last - since) / 0.2);
        label(words, x, y);
    }

    const rows = [...title.children].map((row) => {
        const letters = [...row.textContent].map((letter) => Object.assign(document.createElement("i"), { textContent: letter === " " ? "\u00a0" : letter }));
        row.replaceChildren(...letters);
        return letters;
    });
    const ROWS_AT = [[-1, 0], [0.07, 0.2], [0.25, 0.4]];
    const panel = document.getElementById("moves");
    function write(p) {
        panel.inert = !motion || p < SHOWN || !!shot;
        title.style.opacity = 1 - clamp(focus * 1.5);
        rows.forEach((letters, i) => {
            const [from, to] = ROWS_AT[i], done = clamp((p - from) / (to - from)) * (letters.length + 1.5);
            letters.forEach((letter, n) => {
                letter.style.transform = `translateY(${(110 * (1 - clamp((done - n) / 2.5)) ** 3).toFixed(2)}%)`;
            });
        });
    }

    const scrolled = () => clamp(-scene.getBoundingClientRect().top / Math.max(1, scene.offsetHeight - height));
    const attack = document.getElementById("attack"), defense = document.getElementById("defense");
    const moves = [...attack.querySelectorAll("[data-move]")];
    const worker = new Worker(new URL("motion-worker.js", here));
    const laps = [0, 0];
    let playing = false, ours = true, tried = Infinity, waiting = 0, stale = 0, mine = game, last, chosen;
    function next() {
        if (playing) return;
        if (!ours && tried < Infinity) return SURE;
        tried = gone + frames.length;
        if (!ours) return THEIRS[laps[1]++ % THEIRS.length];
        if (!mine && !calm.matches) return OURS[laps[0]++ % OURS.length];
    }
    function ask(seconds, blue, move, from) {
        send(asks(blue, defense.querySelector("input:checked").value, move), seconds, from);
    }
    function send(orders, seconds, from) {
        if (motion && from !== undefined) {
            from = Math.min(from, gone + frames.length);
            frames.length = from - gone;
            stale = waiting;
        }
        last = [orders, seconds, from];
        waiting++;
        worker.postMessage({ orders, seconds, from });
    }
    function soften() {
        let [orders, ...rest] = last;
        const told = orders.find((order) => order.must_shoot || order.no_shot), lobbed = orders.find((order) => order.to === "lob");
        const known = orders.filter((order) => order.do !== "move" && order.do !== "feed");
        if (told) delete told[told.no_shot ? "no_shot" : "must_shoot"];
        else if (lobbed) lobbed.to = anywhere();
        else if (known.length < orders.length) orders = known;
        else return fail();
        if (shot?.phase === "feed") {
            shot.side = undefined;
            turn("watch");
        }
        send(orders, ...rest);
    }
    const soonest = () => Math.ceil((t + LEAD) * RATE);
    function press(move) {
        const from = soonest();
        mine = true;
        tried = Infinity;
        ask(CHUNK, !attack.hidden, move, from);
    }
    worker.onmessage = ({ data }) => {
        waiting--;
        if (stale > 0) return void stale--;
        if (data.error) return soften();
        const all = new Float32Array(data.body), was = ours;
        const [them, calls, late, left] = [data.referees, data.calls, data.committed, data.passive].map((part) => part && new Float32Array(part));
        frames.length = all[0] - gone;
        for (const one of joined(all, them, calls, late, left)) {
            for (let k = 0; k < POINTS; k += 3) {
                one[k] = 40 - one[k];
                one[k + 1] = 20 - one[k + 1];
            }
            frames.push(one);
        }
        [ours, playing] = [all[1] === 1, all[2] === 1];
        if (ours !== was) tried = Infinity;
        if (motion) return;
        motion = { now: new Float32Array(SERIES), ball: [0, 0, 0], centre: [], bodies: PEOPLE + (them ? REFEREES : 0) };
        run();
    };
    worker.onerror = fail;
    function fail() {
        cancelAnimationFrame(asked);
        scene.classList.add("plain");
        shot = undefined;
        focus = 0;
        corners.hidden = feed.hidden = lob.hidden = time.hidden = true;
        write(1);
    }
    function choose(button) {
        chosen = button;
        for (const one of moves) one.setAttribute("aria-pressed", one === button);
    }
    let pressing = false;
    function follow() {
        const n = Math.floor(t * RATE), blue = frame(n)[POINTS] === 1, busy = (one) => one[POINTS + 1] === 1;
        if (attack.hidden === blue) {
            attack.hidden = !blue;
            defense.hidden = !attack.hidden;
            choose();
            const [x, y, z] = motion.ball, goal = Math.abs(x - 20) > 20 && Math.abs(y - 10) < 1.5 && z < 2;
            scene.dispatchEvent(new CustomEvent("turn", { detail: { blue, goal, clip: lately(!blue, goal) } }));
        } else if (chosen && !waiting && !playing && !frames.slice(n - gone).some(busy)) {
            choose();
        }
        const soon = frame(soonest()), late = soon[LATE], left = soon[LEFT];
        pressing = late > 0 || left === 0;
        for (const one of moves) {
            const { move } = one.dataset;
            one.disabled = one !== chosen && (late > (move === SHOOT ? 1 : 0) || left >= 0 && left < (NEEDS[move] ?? 1));
        }
    }
    const corners = document.getElementById("corners"), spots = [...corners.children], [feed, lob] = ["feed", "lob"].map((id) => document.getElementById(id) ?? document.createElement("button"));
    const time = document.getElementById("time") ?? document.createElement("div");
    function turn(phase) {
        shot.phase = phase;
        shot.since = 0;
    }
    function seek(from, wanted, most = Infinity) {
        const more = frames.slice(from - gone, from - gone + most).findIndex((one) => wanted(one[POINTS + 2]));
        return more < 0 ? Infinity : from + more;
    }
    const thrown = (from) => seek(from, (number) => number === 0);
    function choice(n, wanted, most = SOON) {
        const start = seek(n + 1, wanted, most);
        if (start === Infinity) return;
        for (const button of [...spots, feed, lob]) button.setAttribute("aria-pressed", false);
        return { phase: "aim", since: 0, start, picked: false, left: Infinity, full: undefined };
    }
    function watch(dt) {
        const n = Math.floor(t * RATE), jump = calm.matches ? 100 : 1;
        if (!shot) {
            const far = Math.abs(motion.ball[0] - (attack.hidden ? 40 : 0)) > RUN;
            speed = lerp(speed, game && far && !call ? HURRY : 1, 1 - 0.9 ** (dt * 60));
            const found = p >= SHOWN && choice(n, (number) => number > 0);
            if (!found || thrown(found.start) - n < LEAST) return;
            const [white, , number] = frame(found.start).subarray(POINTS), blue = white === 1, who = KEEPERS[blue ? 0 : 1] + number;
            shot = { ...found, blue, who, spot: [...joint(who, "head").subarray(0, 2)] };
            corners.setAttribute("aria-label", blue ? translated("狙う隅") : translated("キーパーが止めに行く隅"));
            corners.classList.toggle("mouth", !blue);
        }
        const caught = shot.phase === "feed" && behind === 1 && choice(n, (number) => number === PIVOT, 1);
        if (caught) Object.assign(shot, caught, { who: PIVOT });
        shot.since += dt;
        const { phase, since } = shot, end = thrown(Math.max(shot.start, n + NEXT));
        if (phase === "aim" && end === n + NEXT) turn("watch");
        else if ((phase === "watch" || phase === "feed") && (frame(n)[POINTS] === 1) !== shot.blue) turn("over");
        else if (phase === "feed" && frame(n)[CALL + 1] === FOUL && frame(n)[CALL + 3] < since) turn("over");
        else if ((phase === "over" && since > 0.9) || ((phase === "watch" || phase === "feed") && since > 5) || p < SHOWN) shot.phase = "leave";
        if (phase === "aim" || phase === "watch") shot.spot = mix(shot.spot, joint(shot.who, "head"), 1 - 0.9 ** (dt * 60));
        if (phase === "feed" || (phase === "watch" && !waiting)) behind = clamp(behind + dt * jump * 1.6);
        else if (phase === "aim") behind = clamp(behind - dt * jump * 2.5);
        if (phase === "aim" && behind === 0) shot.side = undefined;
        const room = Math.max(0, (end - NEXT) / RATE - t);
        if (phase === "aim") shot.left = Math.min(shot.left, Math.max(0.01, THINK - since, room < Infinity ? room / SLOW : 0));
        const pace = { aim: Math.min(SLOW, room / shot.left), feed: WATCH, watch: behind < 1 ? PULL : WATCH }[phase] ?? 1;
        speed = lerp(speed, pace, 1 - 0.8 ** (dt * 60));
        focus = clamp(focus + dt * jump * (phase === "leave" ? -0.8 : 1.7));
        if (focus > 0) return;
        shot = undefined;
        behind = 0;
        speed = 1;
    }
    function place() {
        const shown = shot && focus >= 0.9, ready = shown && shot.phase === "aim" && behind === 0, fresh = shown && shot.picked && shot.since < 0.35;
        const aimed = fresh && shot.phase === "watch";
        time.hidden = !ready;
        if (ready) {
            shot.full ??= shot.left;
            time.style.setProperty("--left", shot.left / shot.full);
            time.classList.toggle("soon", shot.left < 1);
        }
        corners.hidden = !(ready || (aimed && shot.picked !== lob));
        lob.hidden = !((ready && shot.blue) || (aimed && shot.picked === lob));
        feed.hidden = !((ready && shot.blue && shot.who !== PIVOT) || (fresh && shot.phase === "feed"));
        if (!feed.hidden) {
            const { x, y } = project(joint(PIVOT, "hip0")), low = project([0, 10, 0]).y + 48;
            const edge = feed.offsetWidth / 2 + 8;
            Object.assign(feed.style, { left: Math.min(width - edge, Math.max(edge, x)) + "px", top: Math.min(game ? height - 36 : height * 0.66 - 40, Math.max(low, y)) + "px" });
        }
        if (!lob.hidden) {
            const { x, y } = project([0, 10, 2]);
            Object.assign(lob.style, { left: x + "px", top: Math.max(y - 40, game ? 32 : 90) + "px" });
        }
        if (corners.hidden) return;
        const across = Math.min(width * 0.76, height * (game ? 0.84 : 0.5));
        const [a, b] = shot.blue ? [project([0, 8.5, 2]), project([0, 11.5, 0])]
            : [{ x: (width - across) / 2, y: level - across / 3 }, { x: (width + across) / 2, y: level + across / 3 }];
        Object.assign(corners.style, { left: a.x + "px", top: a.y + "px", width: b.x - a.x + "px", height: b.y - a.y + "px" });
    }
    function pick(button, phase, orders) {
        shot.picked = button;
        turn(phase);
        button.setAttribute("aria-pressed", true);
        send(orders, CHUNK, Math.max(shot.start + 1, Math.floor(t * RATE) + NEXT));
    }
    const anywhere = () => CORNERS[Math.floor(Math.random() * CORNERS.length)];
    spots.forEach((spot, i) => spot.addEventListener("click", () => {
        if (shot?.phase !== "aim") return;
        const [ours, theirs] = shot.blue ? ["aim", "guard"] : ["guard", "aim"];
        pick(spot, "watch", [{ do: ours, to: (shot.blue ? CORNERS : FACING)[i] }, { do: theirs, to: anywhere() }]);
    }));
    lob.addEventListener("click", () => {
        if (shot?.phase === "aim") pick(lob, "watch", [{ do: "aim", to: "lob" }, { do: "guard", to: anywhere() }]);
    });
    feed.addEventListener("click", () => {
        if (shot?.phase !== "aim") return;
        const [x, y] = joint(shot.who, "head"), [px, py] = joint(PIVOT, "head"), far = Math.hypot(x - px, y - py) + 3;
        const straight = Math.atan2(y - py, x - px), angle = straight + (straight > 0.26 ? -0.44 : 0.44);
        shot.side = [Math.cos(angle) * far, Math.sin(angle) * far];
        pick(feed, "feed", [{ do: "feed", to: "PV" }]);
    });
    let paused = false;
    scene.addEventListener("pause", ({ detail }) => {
        paused = detail;
        run();
    });
    const resting = () => paused || calm.matches && !chosen && !attack.hidden && !shot && !call && !pressing;
    for (const one of moves) {
        one.disabled = false;
        one.addEventListener("click", () => {
            choose(one);
            press(["far_low", "near_high", one.dataset.move, true]);
            if (calm.matches) run();
        });
    }
    defense.addEventListener("change", () => press());

    let p, before, asked, shown = 0;
    function mark() {
        scene.dataset.now = corners.hidden ? (shot ? "watch" : attack.hidden ? "defense" : "attack") : shot.blue ? "aim" : "guard";
    }
    function tick(now) {
        const dt = Math.min(0.1, (now - (before ?? now)) / 1000), to = game || calm.matches ? 1 : scrolled();
        before = now;
        p = p === undefined ? to : p + (to - p) * (1 - 0.82 ** (dt * 60));
        if (motion) {
            watch(dt);
            t = Math.min(held(), t + dt * speed);
            shown += dt;
            if (!waiting && held() - t < SPARE) ask(p < SHOWN ? 1 : CHUNK, ours, next());
            pose(dt * speed);
            listen();
            strike();
            follow();
            const past = Math.floor(t * RATE) - 1 - KEPT - gone;
            if (past > 50) {
                frames.splice(0, past);
                gone += past;
            }
        }
        write(p);
        draw(p, clamp(shown / 0.4));
        place();
        mark();
        if (!resting()) asked = requestAnimationFrame(tick);
    }
    let near = true;
    function run() {
        cancelAnimationFrame(asked);
        if (scene.classList.contains("plain")) return;
        before = undefined;
        if (resting()) {
            if (motion) pose(0);
            write(1);
            draw(1, 1);
            mark();
        } else if (near) {
            asked = requestAnimationFrame(tick);
        }
    }

    new ResizeObserver(() => {
        measure();
        run();
    }).observe(stage);
    new IntersectionObserver(([entry]) => {
        near = entry.isIntersecting;
        run();
    }).observe(scene);
    calm.addEventListener("change", run);

    ask(1, ours, next());
})();
