export const LIMITS = { questionMax: 400, turnsMax: 12 };

const THROWS = {
    throw_off: "スローオフ",
    throw_in: "スローイン",
    goalkeeper_throw: "ゴールキーパースロー",
    free_throw: "フリースロー",
    seven_metre_throw: "7m スロー",
};

const SPOTS = {
    infraction: "違反のあった所から",
    ball: "ボールがあった所から",
    better_of_infraction_and_ball: "違反のあった所か、ボールがあった所の、有利なほうから",
    where_crossed_side_line: "ボールがサイドラインを越えた所から",
    corner: "サイドラインとゴールラインの角から",
    nearest_side_line: "天井に当たった所から一番近いサイドラインから",
};

const PUNISHMENTS = {
    warning: "警告",
    suspension: "2 分間退場",
    disqualification: "失格",
    team_reduction: "本人の罰則は変わらない",
    report_only: "報告書を出す",
};

const PERSON = /\b(white|black):(\d{1,2}|[A-E])\b/g;

function namer(names) {
    const given = new Map(names.map(({ ref, name }) => [ref, name]));
    const team = (ref) => given.get(ref) ?? { white: "白のチーム", black: "黒のチーム" }[ref] ?? ref;
    const person = (ref) => {
        const [side, id] = ref.split(":");
        return given.get(ref) ?? `${team(side)}の${/\d/.test(id) ? `選手（${id} 番）` : "役員"}`;
    };
    return { team, person, event: (ref) => given.get(ref) ?? null };
}

function punishmentText(p, name) {
    const parts = [`${name.person(p.to)}: ${PUNISHMENTS[p.kind] ?? p.kind}`];
    const plain = p.kind === "suspension" && p.reduction_minutes === 2;
    if (p.reduction_minutes && !plain) parts.push(`チームは ${p.reduction_minutes} 分間 1 人少なくなる`);
    if (p.report && p.kind !== "report_only") parts.push("報告書を出す");
    return parts.join("。");
}

function restartText(ruling, name) {
    const r = ruling.restart;
    if (r) {
        const spot = SPOTS[r.spot];
        return `${name.team(r.team)}の${r.throw === "seven_metre_throw" ? " " : ""}${THROWS[r.throw] ?? r.throw}${spot ? `（${spot}）` : ""}`;
    }
    return { continue: "止めずに続ける", period_over: "ここで終わり" }[ruling.play] ?? null;
}

export function rulingBlocks({ rulings }, names) {
    const name = namer(names);
    if (!rulings.length) return [{ title: null, rows: [{ label: "判定", lines: ["違反はありません"] }] }];
    return rulings.map((ruling) => {
        const { punishments = [], notes = [] } = ruling;
        const rows = [];
        const add = (label, ...said) => {
            const lines = said.filter(Boolean);
            if (lines.length) rows.push({ label, lines });
        };
        add("得点", ruling.goal && `${name.team(ruling.goal)}の得点を認める`, ruling.disallowed_goal && `${name.team(ruling.disallowed_goal)}の得点を取り消す`);
        add("罰則", ...(punishments.length ? punishments.map((p) => punishmentText(p, name)) : ["なし"]));
        add("再開", restartText(ruling, name));
        add("補足", ...notes.map((note) => note.replace(PERSON, (ref) => name.person(ref)).replace(/^[白黒](?=の)/, (side) => name.team({ 白: "white", 黒: "black" }[side]))));
        add("条文", [...new Set([...ruling.articles, ...punishments.flatMap((p) => p.articles)])].join("・"));
        return { title: rulings.length > 1 ? name.event(ruling.event) : null, rows };
    });
}
