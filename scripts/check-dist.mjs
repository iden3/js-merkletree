// Checks the built package the way a consumer loads it. Run after `npm run build`
// (it is not part of `npm test`, which must stay build-free).
//
// The package imports itself by name, so the `exports` map picks the files, the
// same as for an installed copy: "node" + "import" gives dist/node/esm, "node" +
// "require" gives dist/node/cjs. For each build it rebuilds the oracle tree on
// both curves through both entry points and compares every root with
// tests/oracle.json, the vectors tests/bls12381.test.ts asserts. It exits
// non-zero on a mismatch. scripts/check-dist-types.mts, compiled in the same
// npm script, checks the emitted .d.ts the same way.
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

if (failures.length > 0) {
  stderr.write(`${failures.join('\n')}\n`);
  exit(1);
}
stdout.write('dist ok\n');
