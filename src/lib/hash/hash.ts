import { Hex } from '@iden3/js-crypto';
import { HASH_BYTES_LENGTH } from '../../constants';
import type { Bytes, IHash, Siblings } from '../../types';
import { BN254 } from '../curve/bn254';
import type { Curve } from '../curve/curve';
import {
  bigIntToUINT8Array,
  bytes2BinaryString,
  bytes2Hex,
  bytesEqual,
  checkBigIntInField,
  swapEndianness
} from '../utils';

export class Hash implements IHash {
  // little endian
  bytes: Bytes;

  constructor(_bytes?: Bytes) {
    if (_bytes?.length) {
      if (_bytes.length !== HASH_BYTES_LENGTH) {
        throw new Error(`Expected ${HASH_BYTES_LENGTH} bytes, found ${_bytes.length} bytes`);
      }
      this.bytes = _bytes;
    } else {
      this.bytes = new Uint8Array(HASH_BYTES_LENGTH);
    }
  }

  // returns a new copy, in little endian
  get value(): Bytes {
    return this.bytes;
  }

  // bytes should be in big-endian
  set value(bytes: Bytes) {
    if (bytes.length !== HASH_BYTES_LENGTH) {
      throw `Expected 32 bytes, found ${bytes.length} bytes`;
    }
    this.bytes = swapEndianness(bytes);
  }

  string(): string {
    return this.bigInt().toString(10);
  }

  hex(): string {
    return bytes2Hex(this.bytes);
  }

  equals(hash: Hash): boolean {
    return bytesEqual(this.value, hash.value);
  }

  bigInt(): bigint {
    const bytes = swapEndianness(this.value);
    return BigInt(bytes2BinaryString(bytes));
  }

  /**
   * Parses a decimal (or 0x-prefixed hex) string into a Hash, range-checked
   * against curve. A value outside the field throws and the message names the curve.
   *
   * A string that is not an integer is read as the legacy serialization of a Hash,
   * a JSON object holding its raw bytes. That form is taken as is, with no field
   * check, so curve does not constrain it. This matches the Hash constructor,
   * which does not range-check bytes either.
   */
  static fromString(s: string, curve: Curve = BN254): Hash {
    let i: bigint;
    try {
      i = BigInt(s);
    } catch {
      const deserializedHash = JSON.parse(s);
      const bytes = Uint8Array.from(Object.values(deserializedHash.bytes));
      return new Hash(bytes);
    }
    return Hash.fromBigInt(i, curve);
  }

  static fromBigInt(i: bigint, curve: Curve = BN254): Hash {
    if (!checkBigIntInField(i, curve)) {
      throw new Error(
        `NewBigIntFromHashBytes: Value not inside the ${curve.name} finite field (got ${i})`
      );
    }

    const bytes = bigIntToUINT8Array(i);

    return new Hash(swapEndianness(bytes));
  }

  static fromHex(h: string | undefined): Hash {
    if (!h) {
      return ZERO_HASH;
    }
    return new Hash(Hex.decodeString(h));
  }

  toJSON() {
    return this.string();
  }
}

export const ZERO_HASH = new Hash();

/**
 * @deprecated The method should not be used and will be removed in the next major version,
 * please use Hash.fromBigInt instead
 */
export const newHashFromBigInt = (bigNum: bigint): Hash => {
  return Hash.fromBigInt(bigNum);
};

/**
 * @deprecated The method should not be used and will be removed in the next major version,
 * please use Hash.fromBigInt instead
 */
export const newHashFromHex = (h: string): Hash => {
  return Hash.fromHex(h);
};

/**
 * @deprecated The method should not be used and will be removed in the next major version,
 * please use Hash.fromBigString instead
 */
export const newHashFromString = (decimalString: string): Hash => {
  return Hash.fromString(decimalString);
};

export const circomSiblingsFromSiblings = (siblings: Siblings, levels: number): Siblings => {
  for (let i = siblings.length; i < levels; i += 1) {
    siblings.push(ZERO_HASH);
  }
  return siblings;
};
