import { launch, shift, useNitro, lastGear } from './physics.js';
import { TRACK_LEN } from './config.js';

const rnd = ([a, b]) => a + Math.random() * (b - a);

// Pengawal lawan. Untuk mod online nanti, pengawal ini diganti dengan
// data dari pemain lain melalui server; fizik kekal sama.
export function createAI(diff, spec) {
  return {
    react: rnd(diff.react),
    launchN: rnd(diff.launch),
    shiftAt: spec.gears.map(() => rnd(diff.shift)),
    nitroAt: rnd(diff.nitro) * TRACK_LEN
  };
}

export function updateAI(ai, r, game) {
  const red = r.spec.engine.redline;
  if (r.state === 'staged') {
    // pegang RPM sekitar sasaran sementara tunggu lampu
    if (game.phase === 'stage' && game.light >= 1) r.throttle = r.rpm / red < ai.launchN ? 1 : 0;
    else r.throttle = 0;
    if (game.phase === 'race' && game.clock - game.greenAt >= ai.react) { r.throttle = 1; launch(r, game.clock); }
    return;
  }
  if (r.state !== 'racing') { r.throttle = 0; return; }
  r.throttle = 1;
  if (!lastGear(r) && r.rpm / red >= ai.shiftAt[r.gear]) shift(r);
  if (r.x >= ai.nitroAt) useNitro(r);
}
