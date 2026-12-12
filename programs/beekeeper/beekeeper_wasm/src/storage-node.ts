/// <reference types="node" />

import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, rmSync, writeSync } from 'node:fs';
import { join } from 'node:path';
import { type IStorageCallbacks, type TStorageCreator, LEGACY_WALLET_DIR, LEGACY_WALLET_EXT } from './detailed/fs.js';

const nodeStorageCreator: TStorageCreator = async (storageRoot: string): Promise<IStorageCallbacks> => {
  const walletDir = join(storageRoot, LEGACY_WALLET_DIR);
  mkdirSync(walletDir, { recursive: true });

  // Wallet names are file names in walletDir. A name with '/' or '\' (a separator on Windows)
  // would make save and load use another directory, e.g. '../x', so it is refused.
  const walletFile = (name: string): string => {
    if (name.includes('/') || name.includes('\\'))
      throw new Error("Invalid wallet name: " + name);

    return join(walletDir, name + LEGACY_WALLET_EXT);
  };

  return {
    save_fn: (name: string, data: Uint8Array): void => {
      // Write a new owner-only temp file, flush it and rename it over the wallet, so an
      // interrupted save cannot truncate the only copy of the keys (unlocking a legacy
      // wallet rewrites it). 'wx' never follows a file or symlink left at the temp path.
      const target = walletFile(name);
      const tmp = target + '.tmp';
      rmSync(tmp, { force: true });

      const fd = openSync(tmp, 'wx', 0o600);
      try {
        for (let written = 0; written < data.length; )
          written += writeSync(fd, data, written, data.length - written);
        fsyncSync(fd);
      } catch (error) {
        closeSync(fd);
        rmSync(tmp, { force: true });
        throw error;
      }
      closeSync(fd);

      renameSync(tmp, target);
    },

    load_fn: (name: string): Uint8Array => {
      const file = walletFile(name);
      try {
        const buf = readFileSync(file);
        return new Uint8Array(buf);
      } catch {
        throw new Error("Wallet not found: " + name);
      }
    },

    // The file system answers, not the listing: on a case-insensitive one 'W0' finds w0.wallet,
    // which saving 'W0' would replace, and an error is not taken for a missing wallet.
    exists_fn: (name: string): boolean => {
      let file: string;
      try {
        file = walletFile(name);
      } catch {
        return false; // save_fn refuses the name, so nothing can be stored under it
      }
      try {
        lstatSync(file);
        return true;
      } catch (error) {
        // Missing, or a name no file can have (a NUL character, too long); other errors fail the caller
        const code = (error as NodeJS.ErrnoException).code;
        if (code === 'ENOENT' || code === 'ENAMETOOLONG' || code === 'ERR_INVALID_ARG_VALUE')
          return false;
        throw error;
      }
    },

    list_dir_fn: (): string[] => {
      try {
        return readdirSync(walletDir)
          .filter(f => f.endsWith(LEGACY_WALLET_EXT))
          .map(f => f.slice(0, -LEGACY_WALLET_EXT.length));
      } catch {
        return [];
      }
    }
  };
};

export default nodeStorageCreator;
