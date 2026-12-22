import { Hash } from '../hash/hash';
import { BN254 } from './bn254';
import type { Curve } from './curve';

export const hashElems = (e: Array<bigint>, curve: Curve = BN254): Hash => {
  const hashBigInt = curve.hash(e);
  return Hash.fromBigInt(hashBigInt, curve);
};

export const hashElemsKey = (k: bigint, e: Array<bigint>, curve: Curve = BN254): Hash => {
  const hashBigInt = curve.hash([...e, k]);
  return Hash.fromBigInt(hashBigInt, curve);
};
