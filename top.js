(async () => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const board = new URL("board/", document.currentScript.src);
    const list = document.getElementById("topics");
    if (!list) return;

    const SHOWN = 3;

    function row(issue) {
        const link = document.createElement("a");
        link.href = `${board}?n=${issue.number}`;
        link.lang = "ja";
        link.textContent = issue.title;
        const replies = document.createElement("span");
        replies.textContent = translated("返信 {n} 件").replace("{n}", issue.comments);
        const item = document.createElement("li");
        item.append(link, replies);
        return item;
    }

    try {
        const res = await fetch(`${list.dataset.boardRead}/issues`, { signal: AbortSignal.timeout(8000) });
        const topics = (await res.json()).filter((issue) =>
            !issue.pull_request && issue.state === "open" && issue.labels.some((l) => l.name === list.dataset.boardLabel));
        if (!topics.length) throw new Error("no topics");
        list.replaceChildren(...topics.slice(0, SHOWN).map(row));
        list.removeAttribute("aria-busy");
    } catch {
        list.remove();
    }
})();
