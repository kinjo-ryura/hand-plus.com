(() => {
    "use strict";

    const translated = (text) => window.TEXT?.[text] ?? text;
    const fill = (text, values) => text.replace(/\{(\w+)\}/g, (_, name) => values[name]);
    const ROUNDS = 3, LINGER = 2200;
    const scene = document.getElementById("top-scene");
    const [yours, theirs, round, result, final, verdict, again, share] =
        ["yours", "theirs", "round", "result", "final", "verdict", "again", "share"].map((id) => document.getElementById(id));

    let score, done, blue = true;
    function show() {
        yours.textContent = score.yours;
        theirs.textContent = score.theirs;
        round.textContent = fill(blue ? translated("{n} 回目の攻め") : translated("{n} 回目の守り"), { n: done + 1 });
    }
    function begin() {
        score = { yours: 0, theirs: 0 };
        done = 0;
        delete scene.dataset.over;
        result.hidden = true;
        show();
    }
    function finish() {
        const ahead = score.yours - score.theirs, points = `${score.yours} - ${score.theirs}`;
        final.textContent = points;
        const [won, said] = ahead > 0 ? [translated("あなたの勝ち"), translated("3 回の攻防、{score} で勝ちました")]
            : ahead < 0 ? [translated("相手の勝ち"), translated("3 回の攻防、{score} で負けました")]
            : [translated("引き分け"), translated("3 回の攻防、{score} で引き分けました")];
        verdict.textContent = won;
        const page = document.querySelector('link[rel="canonical"]').href;
        share.href = "https://x.com/intent/post?" + new URLSearchParams({ text: fill(said, { score: points }), url: page });
        result.hidden = false;
        again.focus({ preventScroll: true });
    }

    scene.addEventListener("goal", ({ detail }) => {
        score[detail.blue ? "yours" : "theirs"]++;
        show();
    });
    scene.addEventListener("turn", ({ detail }) => {
        blue = detail.blue;
        if (blue && ++done === ROUNDS) {
            scene.dataset.over = "";
            setTimeout(finish, LINGER);
        }
        show();
    });
    again.addEventListener("click", begin);
    begin();
})();
