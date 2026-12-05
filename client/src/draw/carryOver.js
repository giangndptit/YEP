import { removeBall } from './physics.js';

/**
 * When the ball set is rebuilt (new code, or after confirmation), give every ball of
 * the new simulation an animation state:
 * - balls that were out of the cage (tray / mid-flight / returning) keep their state
 *   and leave the physics sim;
 * - all others are cage balls, keeping their old physics position when they persist.
 * Balls are matched across sets by "char#k" key because ids shift with the code.
 *
 * Note: removal happens after the loop. Splicing sim.balls while iterating it skipped
 * the ball after every carried one, leaving it without a state: its mesh froze where
 * it was — e.g. in the tray after XÁC NHẬN KẾT QUẢ — and it could never be dropped.
 */
export function carryOverStates({ sim, keys, oldSim, oldKeys, oldStates, makeCageState }) {
  const byKey = new Map();
  if (oldSim) {
    for (const b of oldSim.balls) byKey.set(oldKeys.get(b.id), b);
  }
  const outByKey = new Map();
  for (const [oid, st] of oldStates) {
    if (st.mode !== 'cage') outByKey.set(oldKeys.get(oid), st);
  }
  const newStates = new Map();
  const leaving = [];
  for (const b of sim.balls) {
    const key = keys.get(b.id);
    const carried = outByKey.get(key);
    if (carried) {
      leaving.push(b.id);
      newStates.set(b.id, carried);
      continue;
    }
    const prev = byKey.get(key);
    if (prev) {
      b.pos = prev.pos.slice();
      b.vel = prev.vel.slice();
    }
    newStates.set(b.id, makeCageState(b));
  }
  for (const id of leaving) removeBall(sim, id);
  return newStates;
}
