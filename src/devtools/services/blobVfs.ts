import type { Sqlite3Static } from "@sqlite.org/sqlite-wasm";

// Each preview owns one disposable worker, one VFS and one immutable Blob.
export function openBlob(sqlite: Sqlite3Static, file: Blob) {
  const { capi, wasm, oo1 } = sqlite;
  const vfs = new capi.sqlite3_vfs();
  const io = new capi.sqlite3_io_methods();
  const base = new capi.sqlite3_vfs(capi.sqlite3_vfs_find(null));
  const name = "snapshot";
  vfs.$iVersion = 1;
  vfs.$mxPathname = 256;
  // The binding exposes structInfo on the constructor at runtime.
  vfs.$szOsFile = Reflect.get(capi.sqlite3_file, "structInfo").sizeof;
  vfs.$zName = wasm.allocCString(name, false);
  for (const method of ["$xRandomness", "$xSleep", "$xCurrentTime"]) {
    Reflect.set(vfs, method, Reflect.get(base, method));
  }
  base.dispose();
  Reflect.set(io, "$iVersion", 1);
  // These two callbacks return a size and flags, not SQLite result codes.
  io.installMethods({
    xSectorSize: () => 4096,
    xDeviceCharacteristics: () => capi.SQLITE_IOCAP_IMMUTABLE,
  });
  const reader = new FileReaderSync();
  let start = -1;
  let block = new Uint8Array();
  const ok = () => capi.SQLITE_OK;
  sqlite.vfs.installVfs({
    vfs: {
      struct: vfs,
      methods: {
        xOpen(_vfs, _name, handle, flags, out) {
          if (
            !(flags & capi.SQLITE_OPEN_MAIN_DB)
            || !(flags & capi.SQLITE_OPEN_READONLY)
          ) {
            return capi.SQLITE_CANTOPEN;
          }
          wasm.pokePtr(handle, io.pointer!);
          if (out) {
            wasm.poke32(out, capi.SQLITE_OPEN_READONLY);
          }
          return capi.SQLITE_OK;
        },
        xAccess(_vfs, _name, _flags, out) {
          wasm.poke32(out, 0);
          return capi.SQLITE_OK;
        },
        xFullPathname(_vfs, path, n, out) {
          wasm.cstrncpy(out, path, n);
          return capi.SQLITE_OK;
        },
        xDelete: () => capi.SQLITE_READONLY,
      },
    },
    io: {
      struct: io,
      methods: {
        xClose: ok,
        xLock: ok,
        xUnlock: ok,
        xSync: ok,
        xWrite: () => capi.SQLITE_READONLY,
        xTruncate: () => capi.SQLITE_READONLY,
        xFileControl: () => capi.SQLITE_NOTFOUND,
        xCheckReservedLock(_file, out) {
          wasm.poke32(out, 0);
          return capi.SQLITE_OK;
        },
        xFileSize(_file, out) {
          wasm.poke64(out, BigInt(file.size));
          return capi.SQLITE_OK;
        },
        xRead(_file, out, length, offset) {
          try {
            const pos = Number(offset);
            if (pos < start || pos + length > start + block.length) {
              const size = Math.max(length, 256 * 1024);
              block = new Uint8Array(
                reader.readAsArrayBuffer(file.slice(pos, pos + size)),
              );
              start = pos;
            }
            const bytes = block.subarray(pos - start, pos - start + length);
            const heap = wasm.heap8u();
            heap.set(bytes, out);
            if (bytes.length === length) {
              return capi.SQLITE_OK;
            }
            heap.fill(0, out + bytes.length, out + length);
            return capi.SQLITE_IOERR_SHORT_READ;
          } catch {
            return capi.SQLITE_IOERR_READ;
          }
        },
      },
    },
  });
  return new oo1.DB("snapshot.sqlite3", "r", name);
}
