// In-browser replacement for play.py's Session + HTTP API.
(function () {
  const { H_OFF, V_OFF, NA, legalMask, applyAction, initialState, toAbsolute, FLIP, search, makeEvaluator } = QE;
  const MAX_PLY = 200, HINT_SIMS = 128, REVIEW_SIMS = 48, FILES = "abcdefghi";
  let sess, ev;

  const toAbs = (S, a) => S[134] === 1 ? FLIP[a] : a;
  const toCanon = (S, a) => S[134] === 1 ? FLIP[a] : a;
  function actionName(a) {
    if (a < H_OFF) { const r = (a / 9) | 0, c = a % 9; return `${FILES[c]}${9 - r}`; }
    const k = a < V_OFF ? a - H_OFF : a - V_OFF, i = (k / 8) | 0, j = k % 8;
    return `${FILES[j]}${8 - i}${a < V_OFF ? "h" : "v"}`;
  }
  function snap(S) {
    const t = toAbsolute(S), h = [], v = [];
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { if (t.hw[i * 8 + j]) h.push([i, j]); if (t.vw[i * 8 + j]) v.push([i, j]); }
    return { p: [t.p0, t.p1], w: [t.w0, t.w1], h, v };
  }
  const turn = () => "AB"[sess.S[134]];
  function absLegal() { const m = legalMask(sess.S), out = []; for (let a = 0; a < NA; a++) if (m[a]) out.push(toAbs(sess.S, a)); return out; }
  function apply(absA, info) {
    const who = turn();
    sess.hist.push([sess.S, absA, who, info || null]);
    const [S2, won] = applyAction(sess.S, toCanon(sess.S, absA));
    sess.S = S2;
    if (won) sess.winner = who; else if (S2[135] >= MAX_PLY) sess.winner = "draw";
  }
  const yieldUI = () => new Promise(r => setTimeout(r, 0));
  async function top(S, r, k = 3) {
    const order = r.pi.map((p, i) => [p, i]).sort((a, b) => b[0] - a[0]).slice(0, k);
    return order.map(([p, i]) => { const a = toAbs(S, r.root.actions[i]); return { a, name: actionName(a), p: Math.round(p * 100) / 100 }; });
  }
  async function aiMove() {
    if (sess.winner) return;
    await yieldUI();
    const r = await search(sess.S, sess.sims, ev);
    const t = await top(sess.S, r);
    sess.aiInfo = { net_v: +r.root.value.toFixed(2), search_v: +(r.value ?? r.root.value).toFixed(2), top: t.map(x => [x.name, x.p]) };
    apply(toAbs(sess.S, r.action), sess.aiInfo);
  }
  function state() {
    const last = sess.hist.length ? sess.hist[sess.hist.length - 1] : null;
    let prev = null;
    if (last && last[1] < H_OFF) { const q = snap(last[0]).p; prev = last[2] === "A" ? q[0] : q[1]; }
    return Object.assign(snap(sess.S), {
      turn: turn(), human: sess.human, winner: sess.winner,
      legal: (!sess.winner && turn() === sess.human) ? absLegal() : [],
      moves: sess.hist.map(([, a, w]) => ({ who: w, name: actionName(a) })),
      cheat: false, cheats: { break: 0, extra: 0 }, extra_pending: false,
      last: last ? { who: last[2], name: actionName(last[1]), a: last[1], prev } : null,
      ai: sess.aiInfo, sims: sess.sims, model: 0, models: [0], init_label: "", start_inset: 0,
    });
  }
  async function newGame(human, sims) {
    sess = { S: initialState(), hist: [], winner: null, aiInfo: null, human: human || "A", sims: sims || (sess ? sess.sims : 96) };
    if (sess.human === "B") await aiMove();
  }
  async function hint() {
    if (sess.winner || turn() !== sess.human) return { error: "現在不是你的回合" };
    const r = await search(sess.S, HINT_SIMS, ev), t = await top(sess.S, r);
    return { best: toAbs(sess.S, r.action), top: t, v: +r.value.toFixed(2) };
  }
  async function review() {
    const out = [];
    for (let k = 0; k < sess.hist.length; k++) {
      const [S, absA, who] = sess.hist[k];
      if (who !== sess.human) continue;
      const [S2, won] = applyAction(S, toCanon(S, absA));
      const r = await search(S, REVIEW_SIMS, ev), t = await top(S, r), best = toAbs(S, r.action);
      const vb = r.value;
      let va;
      if (won) va = 1; else if (S2[135] >= MAX_PLY) va = 0; else va = -(await search(S2, REVIEW_SIMS, ev)).value;
      const drop = best !== absA ? Math.max(0, vb - va) : 0;
      out.push({ ply: k + 1, played: actionName(absA), played_a: absA, best, best_name: actionName(best), top: t,
        v_before: +vb.toFixed(2), v_after: +va.toFixed(2), drop: +drop.toFixed(2), pos: snap(S) });
      await yieldUI();
    }
    return { items: out, sims: REVIEW_SIMS };
  }
  async function init() {
    ort.env.wasm.numThreads = 1;
    const model = await ort.InferenceSession.create("model.onnx", { executionProviders: ["wasm"] });
    ev = makeEvaluator(async feat => {
      const o = await model.run({ x: new ort.Tensor("float32", feat, [1, 20, 9, 9]) });
      return { logits: o.logits.data, wdl: o.wdl.data };
    });
    await newGame("A", 96);
  }
  async function api(path, body) {
    if (path === "/api/new") await newGame(body.human, body.sims);
    else if (path === "/api/move") {
      if (!sess.winner && turn() === sess.human && absLegal().includes(body.action)) { apply(body.action); await aiMove(); }
    } else if (path === "/api/undo") {
      sess.winner = null;
      while (sess.hist.length && sess.hist[sess.hist.length - 1][2] !== sess.human) sess.S = sess.hist.pop()[0];
      while (sess.hist.length && sess.hist[sess.hist.length - 1][2] === sess.human) sess.S = sess.hist.pop()[0];
      if (turn() !== sess.human && !sess.hist.length) await aiMove();
    } else if (path === "/api/hint") return hint();
    else if (path === "/api/review") return review();
    return state();
  }
  window.LOCAL = { init, api };
})();
