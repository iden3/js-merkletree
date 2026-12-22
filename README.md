# js-merkletree

A browsers compatible TypeScript implementation of a Merkle Tree data structure for efficient and secure data verification and storage. This library is developed and maintained by the Iden3 team

## Installation

```bash
npm install @iden3/js-merkletree
```

For more detailed usage and examples, please refer to the documentation and tests.

## BLS12-381

A `Merkletree` hashes over the BN254 scalar field by default. To hash over the BLS12-381 scalar field, import `BLS12381` from the `bls12381` entry point and pass it as the trailing `curve` argument:

```ts
import { InMemoryDB, Merkletree, verifyProof } from '@iden3/js-merkletree';
import { BLS12381 } from '@iden3/js-merkletree/bls12381';

const mt = new Merkletree(new InMemoryDB(new Uint8Array()), true, 40, BLS12381);
await mt.add(1n, 10n);

const { proof } = await mt.generateProof(1n);
await verifyProof(await mt.root(), proof, 1n, 10n, mt.curve);
```

The curve is a value, not global state, so trees over both curves can run side by side in one process. Existing code that omits the argument keeps hashing over BN254.

Every function that hashes or range-checks takes the same optional trailing `curve`: `Hash.fromBigInt`, `Hash.fromString`, `hashElems`, `hashElemsKey`, `Node.getKey`, `Entry.hIndex`, `Entry.hValue`, `Proof.fromJSON`, `verifyProof` and `rootFromProof`. A `Merkletree` passes its own curve to all of them. To compute a leaf's key on its own, use `new NodeLeaf(k, v).getKey(curve)`.

The free functions `verifyProof`, `rootFromProof` and `Proof.fromJSON` do not know which tree a proof came from. Pass `mt.curve` to them. If you omit it for a BLS12-381 proof, they check it against BN254: `verifyProof` returns `false` or throws, and `Proof.fromJSON` throws when a sibling exceeds the BN254 modulus.

`@iden3/js-merkletree/bls12381` is a separate entry point because the BLS12-381 Poseidon constants table is about 1.1 MB. A program that only uses BN254 never links it.

## Contributing

We welcome contributions to the js-merkletree library.

## License

js-merkletree is part of the iden3 project copyright 2024 0kims association

This project is licensed under either of

- [Apache License, Version 2.0](https://www.apache.org/licenses/LICENSE-2.0) ([`LICENSE-APACHE`](LICENSE-APACHE))
- [MIT license](https://opensource.org/licenses/MIT) ([`LICENSE-MIT`](LICENSE-MIT))

at your option.

## Acknowledgments

This library is developed and maintained by the Iden3 team as part of their effort to build a decentralized, privacy-preserving identity management system. Special thanks to all the contributors and the open-source community for their support.
