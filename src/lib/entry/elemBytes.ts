import { ELEM_BYTES_LEN } from '../../constants';
import type { Bytes } from '../../types';
import { BN254 } from '../curve/bn254';
import type { Curve } from '../curve/curve';
import { bytes2Hex, newBigIntFromBytes, swapEndianness } from '../utils';

export class ElemBytes {
  // Little Endian
  private _bytes: Bytes;

  constructor() {
    this._bytes = new Uint8Array(ELEM_BYTES_LEN);
  }

  get value(): Bytes {
    return this._bytes;
  }

  set value(b: Bytes) {
    this._bytes = b;
  }

  bigInt(curve: Curve = BN254): bigint {
    return newBigIntFromBytes(swapEndianness(this._bytes), curve);
  }

  string(): string {
    const hexStr = bytes2Hex(this._bytes.slice(0, 4));
    return `${hexStr}...`;
  }
}
