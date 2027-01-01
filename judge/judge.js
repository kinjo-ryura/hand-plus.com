import { assistantRow, button, el, startChat } from "../chat.js";
import { LIMITS, rulingBlocks } from "./card.js";

const ERRORS = {
    turnstile: "確認が済んでいませんでした。少し待ってから、もう一度送ってください。",
    unavailable: "今は答えられません。時間をおいて、もう一度試してください。",
};
const EXAMPLES = [
    "速攻で走っている選手を、後ろから引き倒した",
    "ドリブルをやめてボールを持った後、またドリブルした",
    "シュートをゴールキーパーが弾いて、ゴールの横から外に出た",
];
const UNSURE = "分からない";

const root = document.getElementById("judge");

function choiceList(label, texts, onClick) {
    const list = el("div", "judge-choices");
    list.setAttribute("role", "group");
    list.setAttribute("aria-label", label);
    list.append(...texts.map((text) => button("judge-choice", text, () => onClick(text))));
    return list;
}

function card({ when, rulings }, names) {
    const box = el("section", "judge-card");
    if (when) box.append(el("h2", "judge-when", when));
    for (const { title, rows } of rulingBlocks({ rulings }, names)) {
        if (title) box.append(el("h3", "judge-event", title));
        const list = el("dl");
        for (const { label, lines } of rows) {
            list.append(el("dt", null, label), ...lines.map((line) => el("dd", null, line)));
        }
        box.append(list);
    }
    return box;
}

function answerRow(answer) {
    if (answer.kind === "ruling") {
        const unofficial = el("p", "chat-note", "競技規則をもとにした自動の判定で、公式の判定ではありません。");
        return assistantRow(...answer.cases.map((c) => card(c, answer.names)), answer.reply, unofficial);
    }
    if (answer.kind === "question") return assistantRow(answer.reply);
    const say = el("p", "chat-assistant");
    say.append(el("strong", "judge-cannot", "判定できませんでした"), answer.reply);
    return assistantRow(say);
}

function formNodes(form, last) {
    const { node, send, write } = form({
        label: last ? "返事" : "どんな場面だったか",
        sendLabel: last ? "送る" : "判定を聞く",
        placeholder: last ? "" : "誰が・何を・どの順でしたか",
    });
    if (!last) return [choiceList("場面の例", EXAMPLES, write), node];
    if (last.kind !== "question") return [node];
    return [choiceList("選べる答え", [...last.choices, UNSURE], send), node];
}

function start() {
    startChat({
        url: `${root.dataset.post}/scene`,
        sitekey: root.dataset.sitekey,
        errors: ERRORS,
        ...LIMITS,
        greeting: "どんな場面でしたか。誰が・何を・どの順でしたかを書いてください。下の例も使えます。",
        waiting: "判定しています…",
        pack: ({ kind, reply, choices, scene }) => ({ kind, reply, choices, scene }),
        accept: (answer) => answer,
        answerRows: (answer) => [answerRow(answer)],
        render({ log, form, busy, last }) {
            log.setAttribute("aria-live", "polite");
            const nodes = [log];
            if (form) nodes.push(...formNodes(form, last));
            else if (!busy) nodes.push(el("p", "chat-note", "この場面で聞けるのはここまでです。"));
            if (last && !busy) nodes.push(button("text-button judge-restart", "別の場面を聞く", start));
            root.replaceChildren(...nodes);
            const said = log.querySelectorAll(".chat-user");
            said[said.length - 1]?.scrollIntoView({ block: "start" });
        },
    })();
}

if (root) {
    start();
    root.removeAttribute("aria-busy");
}
