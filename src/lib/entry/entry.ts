import { BN254 } from '../curve/bn254';
import type { Curve } from '../curve/curve';
import { hashElems } from '../curve/hashElems';
import { Data } from '../entry/data';
import { type Hash, ZERO_HASH } from '../hash/hash';
import { checkBigIntInField } from '../utils';

import type { ElemBytes } from './elemBytes';

export class Entry {
  private _data: Data;
  private _hIndex: Hash;
  private _hValue: Hash;

  constructor(_data?: Data) {
    this._data = _data ? _data : new Data();
    this._hIndex = ZERO_HASH;
    this._hValue = ZERO_HASH;
  }

  get data(): Data {
    return this._data;
  }

  get index(): Array<ElemBytes> {
    return this._data.value.slice(0, 4);
  }

  get value(): Array<ElemBytes> {
    return this._data.value.slice(4, 8);
  }

  async hIndex(curve: Curve = BN254): Promise<Hash> {
    if (this._hIndex === ZERO_HASH) {
      return hashElems(elemBytesToBigInts(this.index, curve), curve);
    }
    return this._hIndex;
  }

  async hValue(curve: Curve = BN254): Promise<Hash> {
    if (this._hValue === ZERO_HASH) {
      return hashElems(elemBytesToBigInts(this.value, curve), curve);
    }
    return this._hValue;
  }

  hiHv(curve: Curve = BN254): Promise<{ hi: Hash; hv: Hash }> {
    return (async () => {
      const hi = await this.hIndex(curve);
      const hv = await this.hValue(curve);
      return { hi, hv };
    })();
  }

  bytes(): Array<ElemBytes> {
    return this._data.value;
  }

  equal(e2: Entry): boolean {
    return this._data.equal(e2.data);
  }

  clone(): Entry {
    return new Entry(this._data);
  }
}

export const elemBytesToBigInts = (es: Array<ElemBytes>, curve: Curve = BN254): Array<bigint> => {
  const bigInts = es.map((e) => {
    return e.bigInt(curve);
  });

  return bigInts;
};

export const checkEntryInField = (e: Entry, curve: Curve = BN254): boolean => {
  const bigInts = elemBytesToBigInts(e.data.value, curve);
  let flag = true;

  bigInts.forEach((b) => {
    if (!checkBigIntInField(b, curve)) {
      flag = false;
    }
  });

  return flag;
};
