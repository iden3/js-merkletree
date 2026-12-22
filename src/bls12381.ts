import { poseidon, Q } from '@iden3/js-crypto/bls12381';
import { Curve } from './lib/curve/curve';

/**
 * The scalar field of the BLS12-381 curve, with the Poseidon permutation the
 * iden3 circuits use over it. Pass it as the trailing `curve` argument, or to
 * `new Merkletree(db, true, maxLevels, BLS12381)`.
 *
 * This is a separate entry point (`@iden3/js-merkletree/bls12381`) so the 1.1 MB
 * BLS12-381 Poseidon constants table stays out of the root bundle: a program
 * that only hashes over BN254 never links it.
 */
export const BLS12381 = new Curve('bls12381', Q, (inputs) => poseidon.hash(inputs));
