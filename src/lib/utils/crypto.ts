import { BN254 } from '../curve/bn254';
import type { Curve } from '../curve/curve';

export const checkBigIntInField = (bigNum: bigint, curve: Curve = BN254): boolean => {
  return curve.inField(bigNum);
};
