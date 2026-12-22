// Checks the built package the way a consumer loads it. Run after `npm run build`
// (it is not part of `npm test`, which must stay build-free).
//
// The package imports itself by name, so the `exports` map picks the files, the
// same as for an installed copy: "node" + "import" gives dist/node/esm, "node" +
// "require" gives dist/node/cjs. For each build it rebuilds the oracle tree on
// both curves through both entry points and compares every root with
// tests/oracle.json, the vectors tests/bls12381.test.ts asserts. It exits
// non-zero on a mismatch. It then checks that the BLS12-381 Poseidon constants
// stayed out of the root bundles. scripts/check-dist-types.mts, compiled in the
// same npm script, checks the emitted .d.ts the same way.
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { cwd, exit, stderr, stdout } from 'node:process';
import { fileURLToPath } from 'node:url';
import oracle from '../tests/oracle.json' with { type: 'json' };

const MAX_LEVELS = 10;
const INSERTS = [
  [1n, 10n],
  [2n, 20n],
  [7n, 70n]
];

const failures = [];

const checkBuild = async (label, files, root, bls) => {
  const { Merkletree, InMemoryDB } = root;
  const curves = { bn254: root.BN254, bls12381: bls.BLS12381 };
  stdout.write(`${label}: ${files.join(', ')}\n`);

  for (const [name, curve] of Object.entries(curves)) {
    if (!curve || curve.name !== name) {
      failures.push(`${label}: expected curve ${name}, got ${curve?.name}`);
      continue;
    }
    const mt = new Merkletree(new InMemoryDB(new Uint8Array()), true, MAX_LEVELS, curve);
    for (const [i, [k, v]] of INSERTS.entries()) {
      await mt.add(k, v);
      const got = (await mt.root()).bigInt().toString(10);
      const want = oracle[name].roots[i];
      if (got !== want) {
        failures.push(`${label} ${name} root after insert ${i + 1}: got ${got}, want ${want}`);
      }
    }
    stdout.write(`${label} ${name}: ${INSERTS.length} roots checked\n`);
  }
};

const require = createRequire(import.meta.url);
const rel = (path) => path.replace(`${cwd()}/`, '');

const esmFiles = ['@iden3/js-merkletree', '@iden3/js-merkletree/bls12381'].map((id) =>
  rel(fileURLToPath(import.meta.resolve(id)))
);
await checkBuild(
  'esm',
  esmFiles,
  await import('@iden3/js-merkletree'),
  await import('@iden3/js-merkletree/bls12381')
);

const cjsFiles = ['@iden3/js-merkletree', '@iden3/js-merkletree/bls12381'].map((id) =>
  rel(require.resolve(id))
);
await checkBuild(
  'cjs',
  cjsFiles,
  require('@iden3/js-merkletree'),
  require('@iden3/js-merkletree/bls12381')
);

// The BLS12-381 Poseidon constants table is about 1.1 MB and must never reach a
// root-entry bundle. No test would notice if it did: every tree would still
// hash correctly, just 1.1 MB heavier for consumers that only use BN254.
//
// Two ways in, so two checks. The esm and cjs bundles keep @iden3/js-crypto
// external, so a leak shows up as an import of its bls12381 subpath. The umd
// bundles inline their dependencies, so a leak shows up as the table itself.
//
// BLS_MARKER is one Poseidon round constant of that table, absent from the
// BN254 tables. dist/browser/umd/bls12381.js bundles js-crypto in, so it is the
// positive control: if the marker ever stops matching the table, that
// assertion fails instead of this check passing on a string nothing holds.
const BLS_MARKER = '19257038036680949359750312669786877991949435402254120286184196891950884077233';
const BLS_SUBPATH = '@iden3/js-crypto/bls12381';
const CONTROL_BUNDLE = 'dist/browser/umd/bls12381.js';
const ROOT_BUNDLES = [
  'dist/node/esm/index.js',
  'dist/node/cjs/index.cjs',
  'dist/browser/esm/index.js',
  'dist/browser/umd/index.js'
];

const checkBundles = async () => {
  const control = await readFile(CONTROL_BUNDLE, 'utf8');
  if (!control.includes(BLS_MARKER)) {
    failures.push(
      `bundles: BLS_MARKER is missing from ${CONTROL_BUNDLE}, so it no longer identifies the constants table`
    );
  }

  for (const file of ROOT_BUNDLES) {
    const source = await readFile(file, 'utf8');
    if (source.includes(BLS_MARKER)) {
      failures.push(`bundles: ${file} contains the BLS12-381 Poseidon constants`);
    }
    if (source.includes(BLS_SUBPATH)) {
      failures.push(`bundles: ${file} imports ${BLS_SUBPATH}`);
    }
  }
  stdout.write(`bundles: ${ROOT_BUNDLES.length} root bundles free of BLS12-381 constants\n`);
};

await checkBundles();

if (failures.length > 0) {
  stderr.write(`${failures.join('\n')}\n`);
  exit(1);
}
stdout.write('dist ok\n');
