// Lap counting with ordered checkpoints.
// The track index runs 0..N-1 around the loop and the start/finish line is index 0. A lap only counts when a dog
// crosses the line going forward AND has passed every checkpoint (N/CPN apart) in order since the last lap.
// Going backward over a checkpoint or the line undoes it, so driving in reverse, rocking back and forth over the
// line, or a sudden jump of the projected index can never add a lap.
export const CPN = 8;              // the loop is cut into 8 sectors: checkpoints at N*1/8 .. N*7/8, the line at 0
const NEAR = 1 / 6;                // a crossing only counts if the dog was within N/6 of the point (ignores wrap-around)

const wrapD = (a, b, N) => { const d = (((b - a) % N) + N) % N; return d > N / 2 ? d - N : d; }; // signed a -> b

export function initLap(k) { k.lap = -1; k.cp = CPN; } // grid is behind the line: the first crossing starts lap 0

// prev, idx: track index before and after this step. Returns 'lap' (lap +1), 'unlap' (lap -1), 'skip' (crossed the
// line forward without all checkpoints: no lap) or null.
export function advance(k, prev, idx, N) {
  if (prev === idx) return null;
  const lim = N * NEAR;
  const fwd = c => { const a = wrapD(prev, c, N), b = wrapD(idx, c, N); return a > 0 && b <= 0 && a < lim; };
  const back = c => { const a = wrapD(prev, c, N), b = wrapD(idx, c, N); return a <= 0 && b > 0 && b < lim; };
  // checkpoints first (a single step can only realistically cross one, but handle them in travel order)
  const dir = wrapD(prev, idx, N) >= 0 ? 1 : -1;
  for (let s = 0; s < CPN - 1; s++) {
    const j = dir > 0 ? s + 1 : CPN - 1 - s, c = Math.round(N * j / CPN);
    if (dir > 0 && fwd(c) && k.cp === j) k.cp = j + 1;
    else if (dir < 0 && back(c) && k.cp === j + 1) k.cp = j;
  }
  if (fwd(0)) {
    if (k.cp >= CPN) { k.lap++; k.cp = 1; return 'lap'; }
    k.cp = 1; return 'skip';       // missed checkpoints: this lap does not count, start collecting again
  }
  if (back(0)) {
    if (k.cp === 1) { k.lap--; k.cp = CPN; return 'unlap'; }
    return null;
  }
  return null;
}
