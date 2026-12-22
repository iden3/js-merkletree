import { poseidon } from '@iden3/js-crypto';
import { FIELD_SIZE } from '../../constants/field';
import { Curve } from './curve';

/**
 * The scalar field of the BN254 (alt_bn128) curve. It is the default of every
 * function that takes a trailing `curve` argument.
 */
export const BN254 = new Curve('bn254', FIELD_SIZE, (inputs) => poseidon.hash(inputs));
