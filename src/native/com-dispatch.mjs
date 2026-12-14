/**
 * OneStage (壹舞台) — 純原生 64-bit Windows COM IDispatch 自動化橋接器 (koffi)
 * 直接對接 ole32.dll 與 oleaut32.dll，無須 PowerShell、無須 node-gyp 編譯、無須外部 .exe。
 */

import koffi from 'koffi';

const ole32 = koffi.load('ole32.dll');
const oleaut32 = koffi.load('oleaut32.dll');

export const GUID = koffi.struct('COM_GUID', {
  Data1: 'uint32',
  Data2: 'uint16',
  Data3: 'uint16',
  Data4: koffi.array('uint8', 8)
});

const DISPPARAMS = koffi.struct('COM_DISPPARAMS', {
  rgvarg: 'void *',
  rgdispidNamedArgs: 'int32 *',
  cArgs: 'uint32',
  cNamedArgs: 'uint32'
});

const EXCEPINFO = koffi.struct('COM_EXCEPINFO', {
  wCode: 'uint16',
  wReserved: 'uint16',
  bstrSource: 'void *',
  bstrDescription: 'void *',
  bstrHelpFile: 'void *',
  dwHelpContext: 'uint32',
  pvReserved: 'void *',
  pfnDeferredFillIn: 'void *',
  scode: 'int32'
});

const QueryInterfaceProto = koffi.proto(
  'int32 __stdcall ComQueryInterface(void *self, const COM_GUID *riid, _Out_ void **ppvObject)'
);
const ReleaseProto = koffi.proto('uint32 __stdcall ComRelease(void *self)');
const GetIDsOfNamesProto = koffi.proto(
  'int32 __stdcall ComGetIDsOfNames(void *self, const COM_GUID *riid, str16 *rgszNames, uint32 cNames, uint32 lcid, _Out_ int32 *rgDispId)'
);
const InvokeProto = koffi.proto(
  'int32 __stdcall ComInvoke(void *self, int32 dispIdMember, const COM_GUID *riid, uint32 lcid, uint16 wFlags, COM_DISPPARAMS *pDispParams, void *pVarResult, _Out_ COM_EXCEPINFO *pExcepInfo, _Out_ uint32 *puArgErr)'
);

const fnCoInitializeEx = ole32.func('int32 __stdcall CoInitializeEx(void *pvReserved, uint32 dwCoInit)');
const fnCLSIDFromProgID = ole32.func('int32 __stdcall CLSIDFromProgID(str16 lpszProgID, _Out_ COM_GUID *lpclsid)');
const fnCoCreateInstance = ole32.func(
  'int32 __stdcall CoCreateInstance(const COM_GUID *rclsid, void *pUnkOuter, uint32 dwClsContext, const COM_GUID *riid, _Out_ void **ppv)'
);

const fnSysAllocString = oleaut32.func('void * __stdcall SysAllocString(str16 psz)');
const fnSysFreeString = oleaut32.func('void __stdcall SysFreeString(void *bstrString)');
const fnSysStringLen = oleaut32.func('uint32 __stdcall SysStringLen(void *bstrString)');
const fnVariantInit = oleaut32.func('void __stdcall VariantInit(void *pvarg)');
const fnVariantClear = oleaut32.func('int32 __stdcall VariantClear(void *pvarg)');

const IID_NULL = { Data1: 0, Data2: 0, Data3: 0, Data4: [0, 0, 0, 0, 0, 0, 0, 0] };
const IID_IUnknown = {
  Data1: 0x00000000,
  Data2: 0x0000,
  Data3: 0x0000,
  Data4: [0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46]
};
const IID_IDispatch = {
  Data1: 0x00020400,
  Data2: 0x0000,
  Data3: 0x0000,
  Data4: [0xc0, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x46]
};

const CLSCTX_INPROC_SERVER = 0x1;
const CLSCTX_LOCAL_SERVER = 0x4;
const LOCALE_USER_DEFAULT = 0x0400;

const DISPATCH_METHOD = 0x1;
const DISPATCH_PROPERTYGET = 0x2;
const DISPATCH_PROPERTYPUT = 0x4;
const DISPID_PROPERTYPUT = -3;

const VT_EMPTY = 0;
const VT_NULL = 1;
const VT_I2 = 2;
const VT_I4 = 3;
const VT_R4 = 4;
const VT_R8 = 5;
const VT_BSTR = 8;
const VT_DISPATCH = 9;
const VT_ERROR = 10;
const VT_BOOL = 11;
const VT_I8 = 20;
const VT_UI4 = 19;
const VARIANT_SIZE = 24;
const DISP_E_PARAMNOTFOUND = -2147352572; // 0x80020004

export const COM_MISSING = Symbol('COM_MISSING');

let comInitialized = false;

export function ensureComInit() {
  if (!comInitialized) {
    const hr = fnCoInitializeEx(null, 0x2); // COINIT_APARTMENTTHREADED
    // S_OK (0), S_FALSE (1), or RPC_E_CHANGED_MODE (0x80010106 — Electron main thread already STA!)
    if (hr >= 0 || (hr >>> 0) === 0x80010106) {
      comInitialized = true;
    } else {
      throw new Error(`CoInitializeEx failed: 0x${(hr >>> 0).toString(16)}`);
    }
  }
}

function decodeBstr(bstrPtr) {
  if (!bstrPtr) return '';
  const addr = koffi.address(bstrPtr);
  if (!addr) return '';
  const len = fnSysStringLen(bstrPtr);
  if (len === 0) return '';
  const codes = koffi.decode(bstrPtr, koffi.array('uint16', len));
  return Buffer.from(Uint16Array.from(codes).buffer).toString('utf16le');
}

function writeVariant(buf, offset, val) {
  if (val === COM_MISSING) {
    buf.writeUInt16LE(VT_ERROR, offset);
    buf.writeInt32LE(DISP_E_PARAMNOTFOUND, offset + 8);
    return null;
  }
  if (val === undefined || val === null) {
    buf.writeUInt16LE(VT_EMPTY, offset);
    return null;
  }
  if (typeof val === 'boolean') {
    buf.writeUInt16LE(VT_BOOL, offset);
    buf.writeInt16LE(val ? -1 : 0, offset + 8);
    return null;
  }
  if (typeof val === 'number') {
    if (Number.isInteger(val) && val >= -2147483648 && val <= 2147483647) {
      buf.writeUInt16LE(VT_I4, offset);
      buf.writeInt32LE(val, offset + 8);
    } else {
      buf.writeUInt16LE(VT_R8, offset);
      buf.writeDoubleLE(val, offset + 8);
    }
    return null;
  }
  if (typeof val === 'string') {
    const bstr = fnSysAllocString(val);
    buf.writeUInt16LE(VT_BSTR, offset);
    buf.writeBigUInt64LE(koffi.address(bstr), offset + 8);
    return bstr;
  }
  if (val instanceof ComObject) {
    buf.writeUInt16LE(VT_DISPATCH, offset);
    buf.writeBigUInt64LE(koffi.address(val.ptr), offset + 8);
    return null;
  }
  throw new Error(`Unsupported COM argument type: ${typeof val}`);
}

function readVariant(buf) {
  const vt = buf.readUInt16LE(0);
  switch (vt) {
    case VT_EMPTY:
    case VT_NULL:
      return null;
    case VT_I2:
      return buf.readInt16LE(8);
    case VT_I4:
      return buf.readInt32LE(8);
    case VT_UI4:
      return buf.readUInt32LE(8);
    case VT_I8:
      return Number(buf.readBigInt64LE(8));
    case VT_R4:
      return buf.readFloatLE(8);
    case VT_R8:
      return buf.readDoubleLE(8);
    case VT_BOOL:
      return buf.readInt16LE(8) !== 0;
    case VT_BSTR: {
      const addr = buf.readBigUInt64LE(8);
      if (addr === 0n) return '';
      return decodeBstr(addr);
    }
    case VT_DISPATCH: {
      const addr = buf.readBigUInt64LE(8);
      if (addr === 0n) return null;
      // Clear variant WITHOUT releasing the returned IDispatch pointer by zeroing buf before VariantClear
      buf.writeUInt16LE(VT_EMPTY, 0);
      buf.writeBigUInt64LE(0n, 8);
      return new ComObject(addr);
    }
    default:
      return null;
  }
}

export class ComObject {
  constructor(ptr) {
    this.ptr = ptr;
    this.released = false;
    const vtblPtr = koffi.decode(ptr, 'void *');
    this._vtbl = koffi.decode(vtblPtr, koffi.array('void *', 7));
    this._dispIdCache = new Map();
  }

  getDispId(name) {
    if (this._dispIdCache.has(name)) return this._dispIdCache.get(name);
    const outId = [0];
    const hr = koffi.call(this._vtbl[5], GetIDsOfNamesProto, this.ptr, IID_NULL, [name], 1, LOCALE_USER_DEFAULT, outId);
    if (hr < 0) {
      throw new Error(`COM GetIDsOfNames("${name}") failed: 0x${(hr >>> 0).toString(16)}`);
    }
    this._dispIdCache.set(name, outId[0]);
    return outId[0];
  }

  _invokeRaw(name, flags, args) {
    if (this.released) throw new Error(`Attempted to invoke "${name}" on released ComObject`);
    const dispId = this.getDispId(name);
    const cArgs = args.length;
    const argsBuf = cArgs > 0 ? Buffer.alloc(VARIANT_SIZE * cArgs) : null;
    const allocatedBstrs = [];

    // COM IDispatch 規範：參數陣列必須反序排列 (Right-to-Left)
    for (let i = 0; i < cArgs; i++) {
      const revIdx = cArgs - 1 - i;
      const bstr = writeVariant(argsBuf, revIdx * VARIANT_SIZE, args[i]);
      if (bstr) allocatedBstrs.push(bstr);
    }

    const isPut = (flags & DISPATCH_PROPERTYPUT) !== 0;
    const namedArgs = isPut ? [DISPID_PROPERTYPUT] : null;
    const dispParams = {
      rgvarg: argsBuf,
      rgdispidNamedArgs: namedArgs,
      cArgs,
      cNamedArgs: isPut ? 1 : 0
    };

    const resBuf = Buffer.alloc(VARIANT_SIZE);
    fnVariantInit(resBuf);
    const excep = {};
    const argErr = [0];

    try {
      const hr = koffi.call(
        this._vtbl[6],
        InvokeProto,
        this.ptr,
        dispId,
        IID_NULL,
        LOCALE_USER_DEFAULT,
        flags,
        dispParams,
        resBuf,
        excep,
        argErr
      );
      if (hr < 0) {
        const desc = excep.bstrDescription ? decodeBstr(excep.bstrDescription) : '';
        if (excep.bstrSource) fnSysFreeString(excep.bstrSource);
        if (excep.bstrDescription) fnSysFreeString(excep.bstrDescription);
        if (excep.bstrHelpFile) fnSysFreeString(excep.bstrHelpFile);
        throw new Error(`COM Invoke("${name}") failed [0x${(hr >>> 0).toString(16)}] ${desc}`.trim());
      }
      return readVariant(resBuf);
    } finally {
      fnVariantClear(resBuf);
      for (const bstr of allocatedBstrs) {
        fnSysFreeString(bstr);
      }
    }
  }

  get(name, ...args) {
    return this._invokeRaw(name, DISPATCH_PROPERTYGET, args);
  }

  call(name, ...args) {
    return this._invokeRaw(name, DISPATCH_METHOD, args);
  }

  set(name, value) {
    this._invokeRaw(name, DISPATCH_PROPERTYPUT, [value]);
  }

  release() {
    if (!this.released && this.ptr) {
      this.released = true;
      try {
        koffi.call(this._vtbl[2], ReleaseProto, this.ptr);
      } catch {
        // Ignore shutdown release errors
      }
      this.ptr = null;
    }
  }
}

export function createComObject(progId) {
  ensureComInit();
  const clsid = {};
  const hr1 = fnCLSIDFromProgID(progId, clsid);
  if (hr1 < 0) {
    throw new Error(`CLSIDFromProgID("${progId}") failed: 0x${(hr1 >>> 0).toString(16)}`);
  }
  // 優先嘗試 CLSCTX_LOCAL_SERVER (0x4)：避開 Office .NET PIA InprocServer32 (mscoree.dll) 劫持導致 0x80004002 E_NOINTERFACE
  // 若為純 In-Proc COM 元件 (如 Scripting.Dictionary) 則自動降級為 CLSCTX_INPROC_SERVER (0x1)
  const unkOut = [null];
  let hr2 = fnCoCreateInstance(clsid, null, CLSCTX_LOCAL_SERVER, IID_IUnknown, unkOut);
  if (hr2 < 0 || !unkOut[0]) {
    hr2 = fnCoCreateInstance(clsid, null, CLSCTX_INPROC_SERVER, IID_IUnknown, unkOut);
  }
  if (hr2 < 0 || !unkOut[0]) {
    throw new Error(`CoCreateInstance("${progId}") failed: 0x${(hr2 >>> 0).toString(16)}`);
  }
  const pUnk = unkOut[0];
  const unkVtblPtr = koffi.decode(pUnk, 'void *');
  const unkVtbl = koffi.decode(unkVtblPtr, koffi.array('void *', 3));
  const dispOut = [null];
  const hrQi = koffi.call(unkVtbl[0], QueryInterfaceProto, pUnk, IID_IDispatch, dispOut);
  koffi.call(unkVtbl[2], ReleaseProto, pUnk);
  if (hrQi < 0 || !dispOut[0]) {
    throw new Error(`QueryInterface(IID_IDispatch) for "${progId}" failed: 0x${(hrQi >>> 0).toString(16)}`);
  }
  return new ComObject(dispOut[0]);
}
