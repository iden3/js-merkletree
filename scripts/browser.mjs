import commonJS from '@rollup/plugin-commonjs';
import { nodeResolve } from '@rollup/plugin-node-resolve';
import typescript from '@rollup/plugin-typescript';
import packageJson from '../package.json' with { type: 'json' };
import tsConfig from '../tsconfig.json' with { type: 'json' };

// Rollup matches a string exactly, so '@iden3/js-crypto' alone would not cover
// '@iden3/js-crypto/bls12381'. Match the package and every subpath.
const external = Object.keys(packageJson.peerDependencies)
  .filter((key) => key.startsWith('@iden3/'))
  .map((key) => new RegExp(`^${key}(/|$)`));

const compilerOptions = {
  ...tsConfig.compilerOptions,
  outDir: undefined,
  declarationDir: undefined,
  declaration: undefined,
  sourceMap: undefined,
  declarationMap: undefined
};

const entries = [
  { input: 'src/index.ts', name: 'index', globalName: 'Iden3Merkletree' },
  { input: 'src/lib/curve/bls12381.ts', name: 'bls12381', globalName: 'Iden3MerkletreeBls12381' }
];

const configs = entries.flatMap(({ input, name, globalName }) => {
  const config = {
    input,
    external,
    output: [
      {
        format: 'es',
        file: `dist/browser/esm/${name}.js`,
        sourcemap: true
      }
    ],
    plugins: [
      typescript({
        compilerOptions
      }),
      commonJS(),
      nodeResolve({
        browser: true
      })
    ],
    treeshake: {
      preset: 'smallest'
    }
  };

  return [
    config,
    {
      ...config,
      external: [],
      output: [
        {
          format: 'iife',
          file: `dist/browser/umd/${name}.js`,
          name: globalName,
          sourcemap: true
        }
      ]
    }
  ];
});

export default configs;
