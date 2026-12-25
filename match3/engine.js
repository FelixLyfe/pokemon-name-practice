// Rows are contiguous. All event indices refer to the board before gravity.
const Match3 = (() => {
  'use strict';
  const sizes = new Map([[7, 7], [9, 8], [11, 9]]);
  const grids = new Map();
  for (const n of sizes.values()) {
    grids.set(n * n, Array.from({length: 2 * n}, (_, k) =>
      Array.from({length: n}, (_, j) => k < n ? k * n + j : (k - n) + j * n)));
  }
  let lastId = 0;
  const tile = (kind, special = null) => ({ id: ++lastId, kind, special });
  const pick = list => list[Math.floor(Math.random() * list.length)];
  const inside = (i, size) => Number.isInteger(i) && i >= 0 && i < size;
  const adjacent = (a, b, n) => inside(a, n*n) && inside(b, n*n) &&
    (Math.abs(a-b) === n || (Math.abs(a-b) === 1 && Math.floor(a/n) === Math.floor(b/n)));

  function swap(board, a, b) {
    const next = board.slice();
    if (inside(a, board.length) && inside(b, board.length)) [next[a], next[b]] = [board[b], board[a]];
    return next;
  }

  function matches(board) {
    const lines = grids.get(board.length);
    const runs = [];
    for (const line of lines) {
      const N = line.length;
      let start = 0;
      for (let end = 1; end <= N; end++) {
        if (end < N && board[line[start]].kind === board[line[end]].kind) continue;
        if (end - start >= 3) runs.push(line.slice(start, end));
        start = end;
      }
    }
    return runs;
  }

  const direct = (x, y) => x.special === 'rainbow' || y.special === 'rainbow' ||
    Boolean(x.special && y.special);
  const makesMatch = (runs, a, b) => runs.some(run => run.includes(a) || run.includes(b));

  function findMove(board, needed = 1) {
    const N = Math.sqrt(board.length);
    for (let a = 0; a < board.length; a++) {
      for (const b of [a + 1, a + N]) {
        if (!adjacent(a, b, N)) continue;
        if (direct(board[a], board[b]) ||
            (board[a].kind !== board[b].kind && makesMatch(matches(swap(board, a, b)), a, b))) {
          if (--needed === 0) return [a, b];
        }
      }
    }
    return null;
  }

  // Build left-to-right, avoiding triples as each tile is placed. A final
  // constrained layout (A B A, with A beneath B) guarantees a move even
  // when the supplied tiles cannot all fit on a stable board.
  function arrange(pool, K) {
    const N = sizes.get(K), SIZE = N * N;
    if (!N) throw new RangeError('Expected 7, 9 or 11 kinds');
    for (const t of pool) lastId = Math.max(lastId, t.id);
    const kinds = Array.from({length: K}, (_, i) => i);
    let best, kept = -1;
    for (let attempt = 0; attempt <= 64; attempt++) {
      const bag = pool.slice();
      for (let i = bag.length - 1; i > 0; --i) {
        const j = Math.floor(Math.random() * (i + 1));
        [bag[i], bag[j]] = [bag[j], bag[i]];
      }
      const board = [];
      const forced = attempt === 64;
      if (forced && !pool.length) {
        // Even a constant random source must produce a playable full roster.
        for (let i = 0; i < SIZE; i++) board.push(tile((Math.floor(i/N)*2 + i%N) % K));
        board[2] = tile(0);
        board[N+1] = tile(0);
        return board;
      }
      const first = bag[0]?.kind ?? 0;
      const other = bag.find(t => t.kind !== first)?.kind ?? (first + 1) % K;
      for (let i = 0; i < SIZE; i++) {
        const allowed = k => {
          if (forced && (i === 0 || i === 2 || i === N + 1)) return k === first;
          if (forced && i === 1) return k === other;
          return !(i % N >= 2 && board[i-1].kind === k && board[i-2].kind === k) &&
            !(i >= 2*N && board[i-N].kind === k && board[i-2*N].kind === k);
        };
        const pos = bag.findIndex(t => allowed(t.kind));
        board.push(pos < 0 ? tile(pick(kinds.filter(allowed))) : bag.splice(pos, 1)[0]);
      }
      // On a fresh board include the full roster and offer a choice of moves.
      if (!pool.length && new Set(board.map(t => t.kind)).size < K) continue;
      const used = pool.length - bag.length;
      if (used > kept && findMove(board, attempt < 8 ? 3 : 1)) {
        if (!bag.length) return board;
        best = board;
        kept = used;
      }
    }
    return best;
  }

  // Only intersecting lines form a compound match. Adjacent parallel
  // triples are independent. A long line takes precedence over a crossing.
  function upgrades(board, runs, pair) {
    const groups = [];
    for (const run of runs) {
      const group = [run];
      for (let i = groups.length - 1; i >= 0; i--) {
        if (groups[i].some(line => line.some(p => run.includes(p))))
          group.push(...groups.splice(i, 1)[0]);
      }
      groups.push(group);
    }
    const result = new Map();
    const prefer = cells => (pair && cells.includes(pair[1])) ? pair[1] :
      (pair && cells.includes(pair[0])) ? pair[0] : cells[Math.floor(cells.length / 2)];
    for (const group of groups) {
      const long = group.filter(run => run.length >= 5);
      const line = group[0];
      let where, special;
      if (long.length) {
        where = prefer(long.flat());
        special = 'rainbow';
      } else if (group.length > 1) {
        const cells = group.flat();
        where = prefer(cells.filter((p, i) => cells.indexOf(p) !== i));
        special = 'burst';
      } else if (line.length === 4) {
        where = prefer(line);
        special = line[1] === line[0] + 1 ? 'row' : 'col';
      } else continue;
      result.set(where, tile(board[where].kind, special));
    }
    return result;
  }

  // A manual step receives the already-swapped board. Cascades omit pair.
  function step(board, K, pair = null) {
    const SIZE = board.length, N = Math.sqrt(SIZE);
    const lines = grids.get(SIZE);
    const runs = matches(board);
    const [a, b] = pair || [];
    if (pair && !adjacent(a, b, N)) return null;
    const combo = pair && direct(board[a], board[b]);
    if (!combo) {
      if (!runs.length) return null;
      if (pair && (board[a].kind === board[b].kind || !makesMatch(runs, a, b))) return null;
    }
    for (const t of board) lastId = Math.max(lastId, t.id);
    const made = upgrades(board, runs, pair);
    const cleared = new Set(runs.flat());
    if (combo) cleared.add(a).add(b);
    const triggered = [];
    // Set iteration also visits newly added indices, once each. Only the
    // original tiles can explode; this step's upgrades survive the chain.
    for (const i of cleared) {
      const { special, kind } = board[i];
      if (!special) continue;
      triggered.push(i);
      const row = Math.floor(i/N), col = i%N;
      if (special === 'row' || special === 'col') {
        const line = lines[special === 'row' ? row : N + col];
        for (const j of line) cleared.add(j);
      } else if (special === 'burst') {
        for (let r = Math.max(0, row-1); r <= Math.min(N-1, row+1); r++)
          for (let c = Math.max(0, col-1); c <= Math.min(N-1, col+1); c++)
            cleared.add(r * N + c);
      } else if (special === 'rainbow') {
        const target = i === a ? board[b].kind : i === b ? board[a].kind : kind;
        for (let j = 0; j < SIZE; j++) if (board[j].kind === target) cleared.add(j);
      }
    }
    const next = Array(SIZE), fresh = [];
    for (let c = 0; c < N; c++) {
      let dest = SIZE - N + c;
      for (let i = dest; i >= 0; i -= N) {
        if (!cleared.has(i) || made.has(i)) {
          next[dest] = made.get(i) || board[i];
          dest -= N;
        }
      }
      for (; dest >= 0; dest -= N) {
        fresh.push(dest);
        next[dest] = tile(Math.floor(Math.random() * K));
      }
    }
    // Keep cascades and surviving pieces intact. Before a dead board is
    // shown, try alternative fills for just the newly dropped pieces.
    if (fresh.length && !matches(next).length && !findMove(next)) {
      const original = fresh.map(i => next[i].kind);
      for (let attempt = 0; attempt < 8; attempt++) {
        for (const i of fresh) next[i].kind = Math.floor(Math.random() * K);
        if (!matches(next).length && findMove(next)) break;
        fresh.forEach((i,j) => next[i].kind = original[j]);
      }
    }
    return {board: next, cleared: [...cleared], created: [...made.keys()], triggered};
  }

  return {create: K => arrange([], K), findMove, swap, step, shuffle: arrange};
})();

if (typeof module !== 'undefined' && module.exports) module.exports = Match3;
