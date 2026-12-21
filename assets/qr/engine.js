// Port of qai/game.py + qai/mcts.py (Gumbel search) for in-browser play.
(function (root) {
  const NA = 209, H_OFF = 81, V_OFF = 145, NP = 20, INF = 99, MAX_PLY = 200;
  const DR = [-1, 1, 0, 0], DC = [0, 0, -1, 1];

  function wallBlocked(S, r, c, d) {
    if (d === 0) { if (r === 0) return false; const i = r - 1; return (c > 0 && S[i * 8 + c - 1] !== 0) || (c < 8 && S[i * 8 + c] !== 0); }
    if (d === 1) { if (r === 8) return false; const i = r; return (c > 0 && S[i * 8 + c - 1] !== 0) || (c < 8 && S[i * 8 + c] !== 0); }
    if (d === 2) { if (c === 0) return false; const j = c - 1; return (r > 0 && S[64 + (r - 1) * 8 + j] !== 0) || (r < 8 && S[64 + r * 8 + j] !== 0); }
    if (c === 8) return false; const j = c; return (r > 0 && S[64 + (r - 1) * 8 + j] !== 0) || (r < 8 && S[64 + r * 8 + j] !== 0);
  }
  function blocked(S, r, c, d) {
    const nr = r + DR[d], nc = c + DC[d];
    if (nr < 0 || nr > 8 || nc < 0 || nc > 8) return true;
    return wallBlocked(S, r, c, d);
  }
  function bfsDist(S, goal) {
    const dist = new Int16Array(81).fill(INF), q = new Int16Array(81); let h = 0, t = 0;
    for (let c = 0; c < 9; c++) { const k = goal * 9 + c; dist[k] = 0; q[t++] = k; }
    while (h < t) {
      const x = q[h++], r = (x / 9) | 0, c = x % 9;
      for (let d = 0; d < 4; d++) if (!blocked(S, r, c, d)) {
        const y = (r + DR[d]) * 9 + c + DC[d];
        if (dist[y] === INF) { dist[y] = dist[x] + 1; q[t++] = y; }
      }
    }
    return dist;
  }
  function hasPath(S, r0, c0, goal) {
    const seen = new Uint8Array(81), q = new Int16Array(81); let h = 0, t = 1;
    q[0] = r0 * 9 + c0; seen[q[0]] = 1;
    while (h < t) {
      const x = q[h++], r = (x / 9) | 0, c = x % 9;
      if (r === goal) return true;
      for (let d = 0; d < 4; d++) if (!blocked(S, r, c, d)) {
        const y = (r + DR[d]) * 9 + c + DC[d];
        if (!seen[y]) { seen[y] = 1; q[t++] = y; }
      }
    }
    return false;
  }
  function markPath(S, r, c, dist, ch, cv) {
    while (dist[r * 9 + c] > 0) {
      let moved = false;
      for (let d = 0; d < 4; d++) {
        if (blocked(S, r, c, d)) continue;
        const nr = r + DR[d], nc = c + DC[d];
        if (dist[nr * 9 + nc] === dist[r * 9 + c] - 1) {
          if (d < 2) { const i = d === 0 ? r - 1 : r; if (c > 0) ch[i * 8 + c - 1] = 1; if (c < 8) ch[i * 8 + c] = 1; }
          else { const j = d === 2 ? c - 1 : c; if (r > 0) cv[(r - 1) * 8 + j] = 1; if (r < 8) cv[r * 8 + j] = 1; }
          r = nr; c = nc; moved = true; break;
        }
      }
      if (!moved) break;
    }
  }
  function hFree(S, i, j) { const k = i * 8 + j; if (S[k] || S[64 + k]) return false; if (j > 0 && S[k - 1]) return false; if (j < 7 && S[k + 1]) return false; return true; }
  function vFree(S, i, j) { const k = i * 8 + j; if (S[64 + k] || S[k]) return false; if (i > 0 && S[64 + k - 8]) return false; if (i < 7 && S[64 + k + 8]) return false; return true; }
  function pawnMoves(S, out) {
    const r = S[128], c = S[129], orr = S[130], oc = S[131];
    for (let d = 0; d < 4; d++) {
      if (blocked(S, r, c, d)) continue;
      const nr = r + DR[d], nc = c + DC[d];
      if (nr === orr && nc === oc) {
        if (!blocked(S, nr, nc, d)) out[(nr + DR[d]) * 9 + nc + DC[d]] = 1;
        else { const p0 = d < 2 ? 2 : 0; for (let p = p0; p < p0 + 2; p++) if (!blocked(S, nr, nc, p)) out[(nr + DR[p]) * 9 + nc + DC[p]] = 1; }
      } else out[nr * 9 + nc] = 1;
    }
  }
  function legalMask(S0) {
    const S = S0.slice(), mask = new Uint8Array(NA);
    pawnMoves(S, mask);
    if (S[132] <= 0) return mask;
    const dm = bfsDist(S, 0), dO = bfsDist(S, 8), ch = new Uint8Array(64), cv = new Uint8Array(64);
    markPath(S, S[128], S[129], dm, ch, cv); markPath(S, S[130], S[131], dO, ch, cv);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const k = i * 8 + j;
      if (hFree(S, i, j)) {
        if (!ch[k]) mask[H_OFF + k] = 1;
        else { S[k] = 1; mask[H_OFF + k] = hasPath(S, S[128], S[129], 0) && hasPath(S, S[130], S[131], 8) ? 1 : 0; S[k] = 0; }
      }
      if (vFree(S, i, j)) {
        if (!cv[k]) mask[V_OFF + k] = 1;
        else { S[64 + k] = 1; mask[V_OFF + k] = hasPath(S, S[128], S[129], 0) && hasPath(S, S[130], S[131], 8) ? 1 : 0; S[64 + k] = 0; }
      }
    }
    return mask;
  }
  function flipSwap(S) {
    const T = new Int16Array(136);
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { T[(7 - i) * 8 + j] = S[i * 8 + j]; T[64 + (7 - i) * 8 + j] = S[64 + i * 8 + j]; }
    T[128] = 8 - S[130]; T[129] = S[131]; T[130] = 8 - S[128]; T[131] = S[129];
    T[132] = S[133]; T[133] = S[132]; T[134] = 1 - S[134]; T[135] = S[135] + 1;
    return T;
  }
  function applyAction(S, a) {
    const T = S.slice();
    if (a < H_OFF) { T[128] = (a / 9) | 0; T[129] = a % 9; }
    else if (a < V_OFF) { T[a - H_OFF] = 1; T[132]--; }
    else { T[64 + a - V_OFF] = 1; T[132]--; }
    return [flipSwap(T), T[128] === 0];
  }
  function vulnerability(S, who) {
    let pr, pc, goal, qr, qc, qgoal;
    if (who === 0) { if (S[133] <= 0) return 0; pr = S[128]; pc = S[129]; goal = 0; qr = S[130]; qc = S[131]; qgoal = 8; }
    else { if (S[132] <= 0) return 0; pr = S[130]; pc = S[131]; goal = 8; qr = S[128]; qc = S[129]; qgoal = 0; }
    const d = bfsDist(S, goal), base = d[pr * 9 + pc], ch = new Uint8Array(64), cv = new Uint8Array(64);
    markPath(S, pr, pc, d, ch, cv);
    let best = 0;
    for (let k = 0; k < 64; k++) {
      const i = (k / 8) | 0, j = k % 8;
      if (ch[k] && hFree(S, i, j)) { S[k] = 1; const nd = bfsDist(S, goal)[pr * 9 + pc]; if (nd < INF && hasPath(S, qr, qc, qgoal)) best = Math.max(best, nd - base); S[k] = 0; }
      if (cv[k] && vFree(S, i, j)) { S[64 + k] = 1; const nd = bfsDist(S, goal)[pr * 9 + pc]; if (nd < INF && hasPath(S, qr, qc, qgoal)) best = Math.max(best, nd - base); S[64 + k] = 0; }
    }
    return best;
  }
  function encode(S0, mask) {
    const S = S0.slice(), o = new Float32Array(NP * 81), at = (p, r, c) => p * 81 + r * 9 + c;
    o[at(0, S[128], S[129])] = 1; o[at(1, S[130], S[131])] = 1;
    for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
      for (let d = 0; d < 4; d++) if (wallBlocked(S, r, c, d)) o[at(2 + d, r, c)] = 1;
      o[at(12, r, c)] = mask[r * 9 + c] ? 1 : 0;
    }
    for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
      const k = i * 8 + j;
      o[at(6, i, j)] = S[k]; o[at(7, i, j)] = S[64 + k];
      o[at(13, i, j)] = mask[H_OFF + k] ? 1 : 0; o[at(14, i, j)] = mask[V_OFF + k] ? 1 : 0;
    }
    const dm = bfsDist(S, 0), dO = bfsDist(S, 8);
    for (let k = 0; k < 81; k++) { const r = (k / 9) | 0, c = k % 9; o[at(8, r, c)] = Math.min(dm[k], 24) / 16; o[at(9, r, c)] = Math.min(dO[k], 24) / 16; }
    const wm = S[132] / 10, wo = S[133] / 10, pl = S[135] / MAX_PLY;
    let diff = (dO[S[130] * 9 + S[131]] - dm[S[128] * 9 + S[129]]) / 10; diff = Math.max(-2, Math.min(2, diff));
    const vm = Math.min(vulnerability(S, 0), 8) / 8, vo = Math.min(vulnerability(S, 1), 8) / 8;
    for (let k = 0; k < 81; k++) { o[10 * 81 + k] = wm; o[11 * 81 + k] = wo; o[15 * 81 + k] = pl; o[16 * 81 + k] = 1; o[17 * 81 + k] = diff; o[18 * 81 + k] = vm; o[19 * 81 + k] = vo; }
    return o;
  }
  function initialState() { const S = new Int16Array(136); S[128] = 8; S[129] = 4; S[130] = 0; S[131] = 4; S[132] = S[133] = 10; return S; }
  const FLIP = new Int32Array(NA);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) FLIP[r * 9 + c] = (8 - r) * 9 + c;
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { FLIP[H_OFF + i * 8 + j] = H_OFF + (7 - i) * 8 + j; FLIP[V_OFF + i * 8 + j] = V_OFF + (7 - i) * 8 + j; }
  function toAbsolute(S) {
    const hw = [], vw = []; for (let k = 0; k < 64; k++) { hw.push(S[k]); vw.push(S[64 + k]); }
    const me = [S[128], S[129]], op = [S[130], S[131]];
    if (S[134] === 0) return { hw, vw, p0: me, p1: op, w0: S[132], w1: S[133] };
    const fh = [], fv = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) { fh.push(hw[(7 - i) * 8 + j]); fv.push(vw[(7 - i) * 8 + j]); }
    return { hw: fh, vw: fv, p0: [8 - op[0], op[1]], p1: [8 - me[0], me[1]], w0: S[133], w1: S[132] };
  }

  // ---------------------------------------------------------- Gumbel search (gumbel_scale = 0, as in play.py)
  function softmax(x) { let m = -Infinity; for (const v of x) m = Math.max(m, v); const e = x.map(v => Math.exp(v - m)); const s = e.reduce((a, b) => a + b, 0); return e.map(v => v / s); }
  function logSoftmax(x) { let m = -Infinity; for (const v of x) m = Math.max(m, v); let s = 0; for (const v of x) s += Math.exp(v - m); const l = m + Math.log(s); return x.map(v => v - l); }
  class Node {
    constructor(S, terminal = null) { this.S = S; this.terminal = terminal; this.expanded = false; this.children = new Map(); }
    expand(actions, logits, value) { this.actions = actions; this.logits = logits; this.prior = softmax(logits); this.value = value; this.N = new Int32Array(actions.length); this.W = new Float64Array(actions.length); this.expanded = true; }
  }
  function sigma(node, cVisit, cScale) {
    const N = node.N, n = N.length; let sumN = 0, maxN = 0; for (const v of N) { sumN += v; maxN = Math.max(maxN, v); }
    const q = new Float64Array(n); let pv = 0, wq = 0;
    for (let i = 0; i < n; i++) if (N[i] > 0) { q[i] = node.W[i] / N[i]; pv += node.prior[i]; wq += node.prior[i] * q[i]; }
    const vmix = sumN > 0 ? (node.value + sumN * (wq / Math.max(pv, 1e-12))) / (1 + sumN) : node.value;
    let lo = Infinity, hi = -Infinity; const cq = new Float64Array(n);
    for (let i = 0; i < n; i++) { cq[i] = N[i] > 0 ? q[i] : vmix; lo = Math.min(lo, cq[i]); hi = Math.max(hi, cq[i]); }
    const s = (cVisit + maxN) * cScale, den = Math.max(hi - lo, 1e-8);
    return Array.from(cq, v => s * (v - lo) / den);
  }
  async function search(S, nSims, evaluate, opts = {}) {
    const cVisit = 50, cScale = 0.1, mMax = 16, onProgress = opts.onProgress;
    const evalNode = async node => { const r = await evaluate(node.S); node.expand(r.actions, r.logits, r.value); };
    const root = new Node(S); await evalNode(root);
    const k = root.actions.length;
    if (k === 1) return { action: root.actions[0], root, pi: [1] };
    const m = Math.min(mMax, k, nSims);
    let remaining = root.logits.map((v, i) => [v, i]).sort((a, b) => b[0] - a[0]).slice(0, Math.max(m, 1)).map(x => x[1]);
    const nPhases = Math.max(1, Math.ceil(Math.log2(Math.max(m, 2))));
    let queue = [], phase = 0, sims = 0;
    const rootScore = i => root.logits[i] + sigma(root, cVisit, cScale)[i];
    const nextRoot = () => {
      if (!queue.length) {
        if (phase > 0 && remaining.length > 1) {
          const sg = sigma(root, cVisit, cScale);
          remaining = remaining.map(i => [root.logits[i] + sg[i], i]).sort((a, b) => b[0] - a[0]).slice(0, Math.ceil(remaining.length / 2)).map(x => x[1]);
        }
        const per = Math.max(1, Math.floor(nSims / (nPhases * remaining.length)));
        for (let p = 0; p < per; p++) queue.push(...remaining);
        phase++;
      }
      return queue.shift();
    };
    while (sims < nSims) {
      let node = root, a = nextRoot(); const path = [];
      let leaf;
      while (true) {
        path.push([node, a]);
        let child = node.children.get(a);
        if (!child) {
          const [S2, won] = applyAction(node.S, node.actions[a]);
          child = new Node(S2, won ? -1 : (S2[135] >= MAX_PLY ? 0 : null)); node.children.set(a, child);
        }
        if (child.terminal !== null || !child.expanded) { leaf = child; break; }
        node = child;
        const sg = sigma(node, cVisit, cScale); let sumN = 0; for (const v of node.N) sumN += v;
        const pi = softmax(node.logits.map((v, i) => v + sg[i]));
        let best = 0, bv = -Infinity; for (let i = 0; i < pi.length; i++) { const s = pi[i] - node.N[i] / (1 + sumN); if (s > bv) { bv = s; best = i; } }
        a = best;
      }
      let v;
      if (leaf.terminal !== null) v = leaf.terminal; else { await evalNode(leaf); v = leaf.value; }
      for (let i = path.length - 1; i >= 0; i--) { v = -v; const [n, aa] = path[i]; n.N[aa]++; n.W[aa] += v; }
      sims++;
      if (onProgress && sims % 8 === 0) onProgress(sims / nSims);
    }
    const sg = sigma(root, cVisit, cScale), pi = softmax(root.logits.map((v, i) => v + sg[i]));
    let nmax = 0; for (const i of remaining) nmax = Math.max(nmax, root.N[i]);
    let best = -1, bv = -Infinity; for (const i of remaining) if (root.N[i] === nmax) { const s = root.logits[i] + sg[i]; if (s > bv) { bv = s; best = i; } }
    let sumN = 0, sumW = 0; for (let i = 0; i < k; i++) { sumN += root.N[i]; sumW += root.W[i]; }
    return { action: root.actions[best], root, pi, value: (root.value + sumW) / (1 + sumN) };
  }
  function makeEvaluator(runModel) {
    return async S => {
      const mask = legalMask(S), feat = encode(S, mask);
      const { logits, wdl } = await runModel(feat);
      const actions = []; for (let a = 0; a < NA; a++) if (mask[a]) actions.push(a);
      return { actions, logits: logSoftmax(actions.map(a => logits[a])), value: wdl[0] - wdl[2] };
    };
  }
  const api = { NA, H_OFF, V_OFF, NP, legalMask, applyAction, encode, initialState, toAbsolute, FLIP, search, makeEvaluator, bfsDist };
  if (typeof module !== 'undefined') module.exports = api; else root.QE = api;
})(this);
