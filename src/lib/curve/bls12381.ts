import { poseidon, Q } from '@iden3/js-crypto/bls12381';
import { Curve } from './curve';

/**
 * The scalar field of the BLS12-381 curve, with the Poseidon permutation the
 * iden3 circuits use over it. Pass it as the trailing `curve` argument, or to
 * `new Merkletree(db, true, maxLevels, BLS12381)`.
 *
 * This file is its own entry point (`@iden3/js-merkletree/bls12381`) because the
 * BLS12-381 Poseidon constants table is about 1.1 MB. A program that only hashes
 * over BN254 never links it.
 *
 * So never re-export this module from ./index: that file reaches the package
 * root through ../index, and the table would land in every consumer's bundle.
 * scripts/check-dist.mjs fails the build if it ever does.
 */
export const BLS12381 = new Curve('bls12381', Q, (inputs) => poseidon.hash(inputs));
