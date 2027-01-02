"use strict";

let wasm;

function answer(at) {
    const view = new DataView(wasm.memory.buffer, at), size = view.getUint32(4, true);
    const body = wasm.memory.buffer.slice(at + 8, at + 8 + size);
    if (!view.getUint32(0, true)) throw new Error(new TextDecoder().decode(body));
    return body;
}

const ready = WebAssembly.instantiateStreaming(fetch("motion.wasm")).then(({ instance }) => {
    wasm = instance.exports;
    answer(wasm.begin());
});

self.onmessage = async ({ data: { orders, seconds, from } }) => {
    try {
        await ready;
        if (from !== undefined) wasm.back(from);
        const text = new TextEncoder().encode(JSON.stringify(orders)), at = wasm.room(text.length);
        new Uint8Array(wasm.memory.buffer, at, text.length).set(text);
        const body = answer(wasm.more(at, text.length, seconds));
        const [referees, calls, committed, passive] = [wasm.referees, wasm.calls, wasm.committed, wasm.passive].map((part) => part && answer(part()));
        self.postMessage({ body, referees, calls, committed, passive }, [body]);
    } catch (error) {
        self.postMessage({ error: String(error) });
    }
};
