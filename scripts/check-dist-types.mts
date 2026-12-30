// Type-checks a consumer of the emitted .d.ts, resolved through the `exports`
// map. `npm run test:dist` compiles it with no emit; it never runs.
import { type Curve, InMemoryDB, Merkletree } from '@iden3/js-merkletree';
import { BLS12381 } from '@iden3/js-merkletree/bls12381';

const curve: Curve = BLS12381;
export const tree = new Merkletree(new InMemoryDB(new Uint8Array()), true, 10, curve);
