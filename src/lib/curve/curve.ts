// Deliberately free of runtime imports: the bls12381 entry point builds a Curve
// from this file alone, so it must not drag the rest of the library (or the
// BN254 Poseidon tables) along with it.
//
// The price is that a bundler copies this class privately into each
// entry point, so `BLS12381 instanceof Curve` is false across the index and
// bls12381 bundles. Nothing compares curves by identity today. Do not write
// `curve === BN254` or a Curve type guard; compare `curve.name` or `curve.modulus`.

export type PoseidonHash = (inputs: bigint[]) => bigint;

/**
 * Curve is the scalar field a Merkletree hashes in. It holds the only two
 * things that differ between curves, the order of the field and the Poseidon
 * permutation over it, and every hash and range check is derived from them.
 *
 * A Curve is immutable. Nothing about the curve is global: trees over different
 * curves run side by side in one process. BN254 is the default everywhere; pass
 * BLS12381 from '@iden3/js-merkletree/bls12381' to work in the other field.
 */
export class Curve {
  readonly name: string;
  readonly modulus: bigint;
  readonly hash: PoseidonHash;

  constructor(name: string, modulus: bigint, hash: PoseidonHash) {
    this.name = name;
    this.modulus = modulus;
    this.hash = hash;
  }

  /** Reports whether v is a canonical element of the scalar field. */
  inField(v: bigint): boolean {
    return v >= 0n && v < this.modulus;
  }

  /** Reports whether every value is a canonical element of the scalar field. */
  inFieldAll(vs: bigint[]): boolean {
    return vs.every((v) => this.inField(v));
  }
}
