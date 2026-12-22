import { clear, createStore, type UseStore } from 'idb-keyval';
import { beforeEach, describe, expect, it } from 'vitest';
import { BLS12381 } from '../src/bls12381';
import { BN254 } from '../src/lib/curve/bn254';
import { Curve } from '../src/lib/curve/curve';
import { hashElems } from '../src/lib/curve/hashElems';
import { IndexedDBStorage, InMemoryDB, LocalStorageDB } from '../src/lib/db';
import { Data, ElemBytes, Entry, elemBytesToBigInts } from '../src/lib/entry';
import { Hash, ZERO_HASH } from '../src/lib/hash/hash';
import {
  Merkletree,
  Proof,
  type ProofJSON,
  rootFromProof,
  verifyProof
} from '../src/lib/merkletree';
import { NodeEmpty, NodeLeaf, NodeMiddle } from '../src/lib/node/node';
import { bigIntToUINT8Array, str2Bytes, swapEndianness } from '../src/lib/utils';
import { leafKey } from '../src/lib/utils/node';

import 'mock-local-storage';
import 'fake-indexeddb/auto';
import type { ITreeStorage } from '../src/types/storage';

// The oracle: roots and siblings produced by the host-side sparse merkle tree
// of iden3/circuits (test/host/smt.js, buildSMTFor(curveName)), which is
// circomlibjs' SMT with hash0 = poseidon([l, r]) and hash1 = poseidon([k, v, 1])
// over the named curve. These are the same vectors go-merkletree-sql checks in
// bls12381/curve_test.go, so a difference in any number below means this tree
// no longer agrees with the Go library and the circuits.
//
// Inserts, in order: (1, 10), (2, 20), (7, 70) into a tree of 10 levels. Roots
// are listed after each insert; siblings are those of key 7.
const ORACLE_MAX_LEVELS = 10;
const ORACLE_INSERTS: Array<[bigint, bigint]> = [
  [1n, 10n],
  [2n, 20n],
  [7n, 70n]
];

const oracle = [
  {
    curve: BN254,
    // modulus - 1: the largest legal value on this curve
    bigValue: BN254.modulus - 1n,
    roots: [
      '17745286145841574461080870515538432642488178426701997089182084200349283295644',
      '2243354727973194904208150097383675929225085167146388325102388445506045315681',
      '411077126263727265751904347674725979609399319520592990931011122500320882104'
    ],
    siblings: [
      '7398415189647967895035437815563588268929825865390342290245057481027523700934',
      '17745286145841574461080870515538432642488178426701997089182084200349283295644'
    ]
  },
  {
    curve: BLS12381,
    // On BLS12-381 this exceeds the BN254 modulus, so any site that range-checks
    // or hashes it with BN254 fails rather than quietly agreeing.
    bigValue: BLS12381.modulus - 1n,
    roots: [
      '16373341135859600146739963883423408843106656035978369766016575718460532341332',
      '37284617642992486608546357742309557318341241546638187952071697141581375604808',
      '16740582383635463847209549531502134794737933526629890690058143514199338709057'
    ],
    siblings: [
      '47891271127626168815522019446463574756483533484595137090860745552994517277335',
      '16373341135859600146739963883423408843106656035978369766016575718460532341332'
    ]
  }
];

// Values of the BLS12-381 field that do not fit BN254. Both are taken from the
// oracle above: the second bls12381 root and its first sibling.
const ABOVE_BN254 = [
  '37284617642992486608546357742309557318341241546638187952071697141581375604808',
  '47891271127626168815522019446463574756483533484595137090860745552994517277335'
].map((s) => BigInt(s));

enum TreeStorageType {
  LocalStorageDB = 'localStorage',
  InMemoryDB = 'memoryStorage',
  IndexedDB = 'indexedDB'
}

const storages = [
  TreeStorageType.InMemoryDB,
  TreeStorageType.LocalStorageDB,
  TreeStorageType.IndexedDB
];

const newStorage = (kind: TreeStorageType, prefix: string): ITreeStorage => {
  switch (kind) {
    case TreeStorageType.LocalStorageDB:
      return new LocalStorageDB(str2Bytes(prefix));
    case TreeStorageType.IndexedDB:
      return new IndexedDBStorage(str2Bytes(prefix));
    default:
      return new InMemoryDB(str2Bytes(prefix));
  }
};

const rejection = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p;
  } catch (err) {
    return err instanceof Error ? err.message : String(err);
  }
  throw new Error('expected the promise to reject');
};

const elemBytes = (v: bigint): ElemBytes => {
  const e = new ElemBytes();
  e.value = swapEndianness(bigIntToUINT8Array(v));
  return e;
};

const entryOf = (index0: bigint, value0: bigint): Entry => {
  const elems = Array.from({ length: 8 }, () => elemBytes(0n));
  elems[0] = elemBytes(index0);
  elems[4] = elemBytes(value0);
  const data = new Data();
  data.value = elems;
  return new Entry(data);
};

const decimals = (hs: Hash[]): string[] => hs.map((h) => h.bigInt().toString(10));

describe('the curve is a value, not global state', () => {
  it('derives range checks from the modulus', () => {
    const small = new Curve('small', 7n, (xs) => xs[0]);
    expect(small.inField(0n)).toBe(true);
    expect(small.inField(6n)).toBe(true);
    expect(small.inField(7n)).toBe(false);
    expect(small.inField(-1n)).toBe(false);
    expect(small.inFieldAll([1n, 6n])).toBe(true);
    expect(small.inFieldAll([1n, 7n])).toBe(false);
  });

  it('names both curves and orders the BLS field above the BN254 one', () => {
    expect(BN254.name).toBe('bn254');
    expect(BLS12381.name).toBe('bls12381');
    expect(BLS12381.modulus).toBeGreaterThan(BN254.modulus);
  });
});

for (const storage of storages) {
  describe(`bls12381 binding over ${storage}`, () => {
    const store: UseStore = createStore(
      `${IndexedDBStorage.storageName}-db`,
      IndexedDBStorage.storageName
    );

    beforeEach(async () => {
      localStorage.clear();
      await clear(store);
    });

    for (const tc of oracle) {
      it(`reproduces the ${tc.curve.name} oracle: roots, siblings, verify and delete`, async () => {
        const mt = new Merkletree(newStorage(storage, 'oracle'), true, ORACLE_MAX_LEVELS, tc.curve);
        expect(mt.curve).toBe(tc.curve);

        for (const [i, [k, v]] of ORACLE_INSERTS.entries()) {
          await mt.add(k, v);
          expect((await mt.root()).bigInt().toString(10)).toBe(tc.roots[i]);
        }

        const [key, value] = ORACLE_INSERTS[ORACLE_INSERTS.length - 1];
        const { proof, value: gotValue } = await mt.generateProof(key);
        expect(proof.existence).toBe(true);
        expect(gotValue).toBe(value);
        expect(decimals(proof.allSiblings())).toEqual(tc.siblings);
        expect(await verifyProof(await mt.root(), proof, key, value, tc.curve)).toBe(true);

        // Delete rebuilds middle nodes through a different path than add, so
        // walking back up the oracle covers hash sites add never reaches.
        for (let i = ORACLE_INSERTS.length - 1; i > 0; i--) {
          await mt.delete(ORACLE_INSERTS[i][0]);
          expect((await mt.root()).bigInt().toString(10)).toBe(tc.roots[i - 1]);
        }
      });
    }

    it('keeps the BN254 oracle under the untouched default API', async () => {
      const mt = new Merkletree(newStorage(storage, 'default'), true, ORACLE_MAX_LEVELS);
      expect(mt.curve).toBe(BN254);
      for (const [i, [k, v]] of ORACLE_INSERTS.entries()) {
        await mt.add(k, v);
        expect((await mt.root()).bigInt().toString(10)).toBe(oracle[0].roots[i]);
      }
      const { proof } = await mt.generateProof(7n);
      expect(await verifyProof(await mt.root(), proof, 7n, 70n)).toBe(true);
      expect((await rootFromProof(proof, 7n, 70n)).bigInt().toString(10)).toBe(oracle[0].roots[2]);
    });

    // If the curve leaked into module state instead of living on the tree, the
    // second tree would reproduce the first one's roots.
    it('runs trees over both curves side by side in one process', async () => {
      const trees = oracle.map(
        (tc, i) =>
          new Merkletree(newStorage(storage, `side-${i}`), true, ORACLE_MAX_LEVELS, tc.curve)
      );
      for (const [step, [k, v]] of ORACLE_INSERTS.entries()) {
        for (const [i, mt] of trees.entries()) {
          await mt.add(k, v);
          expect((await mt.root()).bigInt().toString(10)).toBe(oracle[i].roots[step]);
        }
      }
    });

    // The trap that makes this a binding and not a hash swap: a legal
    // BLS12-381 value can exceed the BN254 modulus, and the BN254 range check
    // rejects it.
    it('accepts values above the BN254 modulus only on BLS12-381, through a full round trip', async () => {
      const [key, value] = ABOVE_BN254;
      expect(key).toBeGreaterThan(BN254.modulus);
      expect(value).toBeGreaterThan(BN254.modulus);
      expect(value).toBeLessThan(BLS12381.modulus);

      const mt = new Merkletree(newStorage(storage, 'above-bls'), true, 40, BLS12381);
      await mt.add(key, value);
      const got = await mt.get(key);
      expect(got.key).toBe(key);
      expect(got.value).toBe(value);

      const { proof } = await mt.generateProof(key);
      expect(await verifyProof(await mt.root(), proof, key, value, BLS12381)).toBe(true);

      await mt.update(key, 2n);
      const updated = await mt.generateProof(key);
      expect(await verifyProof(await mt.root(), updated.proof, key, 2n, BLS12381)).toBe(true);
      await mt.delete(key);
      expect((await mt.root()).equals(ZERO_HASH)).toBe(true);

      const bn = new Merkletree(newStorage(storage, 'above-bn'), true, 40);
      expect(await rejection(bn.add(key, value))).toContain('bn254');
      expect(await rejection(bn.update(key, 1n))).toContain('bn254');
    });

    it('reaches this curve at every hash site and differs from its BN254 twin', async () => {
      const roots: Record<string, string> = {};

      for (const tc of oracle) {
        const { curve, bigValue } = tc;
        const mt = new Merkletree(newStorage(storage, `sites-${curve.name}`), true, 40, curve);

        // Enough leaves to force deep paths, so delete and update rebuild
        // through recalculatePathUntilRoot.
        for (let i = 1n; i <= 8n; i++) {
          await mt.add(i, i * 100n);
        }

        // On BLS12-381 the value is above the BN254 modulus, so a BN254 range
        // check or a BN254 hash of it fails instead of silently agreeing.
        const cpUpdate = await mt.update(3n, bigValue);
        expect(cpUpdate.newRoot.equals(await mt.root())).toBe(true);

        // addEntry hashes the whole Entry through the curve.
        const entry = entryOf(11n, bigValue);
        await mt.addEntry(entry);

        // The leaf must sit at this curve's hIndex. A differential root check
        // cannot see this: hashing the index with BN254 would still give a
        // different root, just a wrong one.
        const hIndex = hashElems(elemBytesToBigInts(entry.index, curve), curve);
        expect(hIndex.equals(await entry.hIndex(curve))).toBe(true);
        const entryProof = await mt.generateProof(hIndex.bigInt());
        expect(entryProof.proof.existence).toBe(true);

        const cp = await mt.addAndGetCircomProof(9n, bigValue);
        expect(cp.newRoot.equals(await mt.root())).toBe(true);

        // A non-existence proof with a nodeAux hashes the aux leaf through a
        // branch the oracle never takes.
        const missing = await mt.generateProof(17n);
        expect(missing.proof.existence).toBe(false);
        expect(missing.proof.nodeAux).toBeDefined();
        expect(await verifyProof(await mt.root(), missing.proof, 17n, 0n, curve)).toBe(true);

        await mt.delete(9n);
        await mt.delete(5n);

        const scp = await mt.generateSCVerifierProof(3n, ZERO_HASH);
        expect(scp.key.bigInt()).toBe(3n);
        expect(scp.value.bigInt()).toBe(bigValue);

        // The key is range-checked in the tree's curve too. On BLS12-381 this
        // one is above the BN254 modulus, so a BN254 check of it would throw.
        const bigKey = curve.modulus - 2n;
        await mt.add(bigKey, 1n);
        const bigScp = await mt.generateSCVerifierProof(bigKey, ZERO_HASH);
        expect(bigScp.key.bigInt()).toBe(bigKey);
        expect(bigScp.value.bigInt()).toBe(1n);

        const { proof } = await mt.generateProof(3n);
        const rebuilt = await rootFromProof(proof, 3n, bigValue, curve);
        expect(rebuilt.bigInt()).toBe((await mt.root()).bigInt());

        roots[curve.name] = (await mt.root()).bigInt().toString(10);
      }

      expect(roots.bn254).not.toBe(roots.bls12381);
    });

    it('rejects a BN254 proof checked against BLS12-381 instead of agreeing', async () => {
      const mt = new Merkletree(newStorage(storage, 'mixed'), true, ORACLE_MAX_LEVELS, BLS12381);
      for (const [k, v] of ORACLE_INSERTS) {
        await mt.add(k, v);
      }
      const { proof } = await mt.generateProof(7n);
      const root = await mt.root();
      expect(await verifyProof(root, proof, 7n, 70n, BLS12381)).toBe(true);
      // Omitting the curve falls back to BN254, which must not accept it.
      const wrong = await verifyProof(root, proof, 7n, 70n).catch(() => false);
      expect(wrong).toBe(false);
    });
  });
}

describe('node and entry keys are per curve', () => {
  const one = Hash.fromBigInt(1n);
  const ten = Hash.fromBigInt(10n);

  for (const [name, node] of [
    ['leaf', new NodeLeaf(one, ten)],
    ['middle', new NodeMiddle(one, ten)]
  ] as const) {
    it(`gives a ${name} a different key per curve, stable on repeat calls`, async () => {
      const bn = await node.getKey(BN254);
      const bls = await node.getKey(BLS12381);
      expect(bn.hex()).not.toBe(bls.hex());

      expect((await node.getKey(BN254)).hex()).toBe(bn.hex());
      expect((await node.getKey(BLS12381)).hex()).toBe(bls.hex());
      expect((await node.getKey(BN254)).hex()).toBe(bn.hex());

      // No argument is the BN254 binding of the same computation.
      expect((await node.getKey()).hex()).toBe(bn.hex());
    });
  }

  it('hashes an empty node to zero on every curve', async () => {
    const empty = new NodeEmpty();
    expect((await empty.getKey(BLS12381)).equals(ZERO_HASH)).toBe(true);
    expect((await empty.getKey()).equals(ZERO_HASH)).toBe(true);
  });

  it('keeps leafKey and NodeLeaf.getKey the same computation', async () => {
    for (const curve of [BN254, BLS12381]) {
      const viaLeafKey = await leafKey(one, ten, curve);
      const viaNode = await new NodeLeaf(one, ten).getKey(curve);
      expect(viaLeafKey.hex()).toBe(viaNode.hex());
    }
  });

  it('hashes an entry in the curve it is asked for', async () => {
    const entry = entryOf(11n, 22n);
    const bn = await entry.hiHv(BN254);
    const bls = await entry.hiHv(BLS12381);
    expect(bn.hi.hex()).not.toBe(bls.hi.hex());
    expect(bn.hv.hex()).not.toBe(bls.hv.hex());
    expect((await entry.hIndex()).hex()).toBe(bn.hi.hex());
    expect((await entry.hValue()).hex()).toBe(bn.hv.hex());
  });
});

describe('values above the BN254 modulus', () => {
  for (const v of ABOVE_BN254) {
    it(`Hash and hashElems take ${v.toString(10).slice(0, 8)}... on BLS12-381 and refuse it on BN254`, () => {
      expect(v).toBeGreaterThan(BN254.modulus);

      const h = Hash.fromBigInt(v, BLS12381);
      expect(h.bigInt()).toBe(v);
      expect(Hash.fromString(v.toString(10), BLS12381).hex()).toBe(h.hex());

      expect(() => Hash.fromBigInt(v)).toThrow('bn254');
      expect(() => Hash.fromBigInt(v, BN254)).toThrow('bn254');
      expect(() => Hash.fromString(v.toString(10))).toThrow();

      expect(() => hashElems([v, 1n])).toThrow();
      expect(() => hashElems([v, 1n], BN254)).toThrow();
      expect(hashElems([v, 1n], BLS12381).bigInt()).toBeLessThan(BLS12381.modulus);
    });
  }

  it('names the curve when a value is out of its field', () => {
    expect(() => Hash.fromBigInt(BLS12381.modulus, BLS12381)).toThrow('bls12381');
    expect(() => Hash.fromBigInt(-1n, BLS12381)).toThrow('bls12381');
  });
});

// A BLS12-381 sibling above the BN254 modulus: what a user passes when they
// deserialize a BLS12-381 proof and forget the curve.
const BLS12381_SIBLING =
  '47891271127626168815522019446463574756483533484595137090860745552994517277335';

describe('Proof.fromJSON', () => {
  it('round-trips a BLS12-381 proof whose siblings exceed the BN254 modulus', async () => {
    const mt = new Merkletree(new InMemoryDB(str2Bytes('json')), true, ORACLE_MAX_LEVELS, BLS12381);
    for (const [k, v] of ORACLE_INSERTS) {
      await mt.add(k, v);
    }
    const { proof } = await mt.generateProof(7n);
    expect(proof.allSiblings().some((s) => s.bigInt() > BN254.modulus)).toBe(true);

    const json = JSON.parse(JSON.stringify(proof)) as ProofJSON;
    const back = Proof.fromJSON(json, BLS12381);
    expect(decimals(back.allSiblings())).toEqual(oracle[1].siblings);
    expect(await verifyProof(await mt.root(), back, 7n, 70n, BLS12381)).toBe(true);

    // The BN254 default cannot parse them, which is why fromJSON takes a curve.
    // The error must name the curve and the value, not fail somewhere else.
    const offender = json.siblings.find((s) => BigInt(s) >= BN254.modulus);
    expect(offender).toBeDefined();
    expect(() => Proof.fromJSON(json)).toThrow(
      `Value not inside the bn254 finite field (got ${offender})`
    );
  });

  it('names the curve and the value when a sibling is out of the field', () => {
    const outOfField = BLS12381_SIBLING;
    expect(() => Proof.fromJSON({ existence: true, siblings: [outOfField] })).toThrow(
      `bn254 finite field (got ${outOfField})`
    );
    expect(() => Hash.fromString(outOfField)).toThrow(`bn254 finite field (got ${outOfField})`);
    expect(Hash.fromString(outOfField, BLS12381).string()).toBe(outOfField);
  });

  it('round-trips a BLS12-381 non-existence proof, nodeAux included', async () => {
    const mt = new Merkletree(
      new InMemoryDB(str2Bytes('json-ne')),
      true,
      ORACLE_MAX_LEVELS,
      BLS12381
    );
    for (const [k, v] of ORACLE_INSERTS) {
      await mt.add(k, v);
    }
    const { proof } = await mt.generateProof(3n);
    expect(proof.existence).toBe(false);
    expect(proof.nodeAux).toBeDefined();
    const back = Proof.fromJSON(JSON.parse(JSON.stringify(proof)) as ProofJSON, BLS12381);
    expect(await verifyProof(await mt.root(), back, 3n, 0n, BLS12381)).toBe(true);
  });
});
