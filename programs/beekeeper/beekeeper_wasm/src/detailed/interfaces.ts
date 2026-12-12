// @ts-expect-error ts(6133) Type BeekeeperError is used in JSDoc
import type { BeekeeperError } from "./errors";

export type TPublicKey = string;
export type TSignature = string;

export interface IWallet {
  /**
   * Ensures that this wallet is locked, then closes it
   *
   * @returns {IBeekeeperSession} Beekeeper session owning the closed wallet
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  close(): IBeekeeperSession;

  /**
   * Name of this wallet
   *
   * @type {string}
   * @readonly
   */
  readonly name: string;

  /**
   * Indicates if wallet exists only in memory or is saved into persistent storage.
   *
   * When the beekeeper is created with `inMemory: true`, all wallets are temporary.
   * Otherwise defaults to `false` (persistent), overridable per wallet via {@link IBeekeeperSession.createWallet}.
   *
   * @type {boolean}
   * @readonly
   */
  readonly isTemporary: boolean;
};

export interface IBeekeeperInfo {
  /**
   * Current server's time
   *
   * @type {Date}
   */
  now: Date;

  /**
   * Time when wallets will be automatically closed
   *
   * @type {Date}
   */
  timeoutTime: Date;
}

export interface IBeekeeperOptions {
  /**
   * The path of the wallet files (absolute path or relative to application data dir). Parent of the `.beekeeper` directory
   *
   * Defaults to "/storage_root" for web and "./storage_root-node" for Node.js
   *
   * @type {string}
   */
  storageRoot: string;

  /**
   * The path to the WASM file. It can be a relative path or an absolute URL
   * If not specified, the default path is used: "./build/beekeeper_wasm.common.wasm" (may change if bundled)
   *
   * This option also accepts an inlined base64 encoded string of the WASM file as a value (`data:application/wasm;base64,...`)
   *
   * @type {string}
   */
  wasmLocation: string;

  /**
   * Timeout for unlocked wallet in seconds (default 900 - 15 minutes).
   * Wallets will automatically lock after specified number of seconds of inactivity.
   * Activity is defined as any wallet command e.g. list-wallets
   *
   * @type {number}
   * @default 900
   */
  unlockTimeout: number;

  /**
   * Uses in-memory storage regardless of the `storage` option.
   * Useful for short-lived operations like a single key import + sign.
   *
   * When `true`, any provided `storage` callbacks are ignored and
   * a fresh Map-backed in-memory store is used.
   *
   * @type {boolean}
   * @default false
   */
  inMemory: boolean;
}

export interface IBeekeeperUnlockedWallet extends IWallet {
  /**
   * Locks the current wallet
   *
   * @returns {IBeekeeperWallet} Locked beekeeper wallet
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  lock(): IBeekeeperWallet;

  /**
   * Changes the password of this wallet and saves it encrypted with the new password. The wallet stays unlocked
   *
   * @param {string} password current password of the wallet
   * @param {string} newPassword new password of the wallet: not empty and at most 128 characters long
   *
   * @throws {BeekeeperError} if the current password is invalid, the new one is refused or on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  changePassword(password: string, newPassword: string): Promise<void>;

  /**
   * Imports given private key to this wallet and returns the associated public key for further use
   *
   * @param {string} wifKey private key in WIF format to import
   *
   * @returns {TPublicKey} Public key associated with the imported private key in WIF format with 'STM' prefix
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  importKey(wifKey: string): Promise<TPublicKey>;

  /**
   * Removes given key from this wallet
   *
   * @param {TPublicKey} publicKey public key in WIF format to match the private key in the wallet to remove
   *
   * @throws {BeekeeperError} if key not found or on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  removeKey(publicKey: TPublicKey): Promise<void>;

  /**
   * Checks if this wallet has a private key matching the given public key
   *
   * @param {TPublicKey} publicKey public key in WIF format to match the private key in the wallet
   *
   * @returns {boolean} `true` if a matching private key is found otherwise `false`
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  hasMatchingPrivateKey(publicKey: TPublicKey): boolean;

  /**
   * Signs a transaction by signing a digest of the transaction
   *
   * @param {TPublicKey} publicKey public key in WIF format to match the private key in the wallet. It will be used to sign the provided data
   * @param {string | Uint8Array} sigDigest digest of a transaction in hex format or as an array of bytes to be signed
   *
   * @returns {Promise<TSignature>} signed data in hex format
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  signDigest(publicKey: TPublicKey, sigDigest: string | Uint8Array): Promise<TSignature>;

  /**
   * Lists all of the public keys inside this wallet
   *
   * @returns {TPublicKey[]} a set of all keys for this wallet
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  getPublicKeys(): TPublicKey[];

  /**
   * Encrypts given data for a specific entity and returns the encrypted message
   *
   * @param {string} content Content to be encrypted. Does not have to be in any specific format. Can contain any characters encodable by JS string (UTF-16 characters)
   * @param {TPublicKey} key public key in WIF format to find the private key in the wallet and encrypt the data
   * @param {?TPublicKey} anotherKey other public key in WIF format to find the private key in the wallet and encrypt the data (optional - use if the message is to encrypt for somebody else)
   * @param {?number} nonce optional nonce to be explicitly specified for encryption. Used for reproducible results. If not provided, random nonce is generated internally
   * @returns {string} base58 encrypted buffer
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error, fs sync error etc.)
   */
  encryptData(content: string, key: TPublicKey, anotherKey?: TPublicKey, nonce?: number): Promise<string>;

  /**
   * Decrypts given data from a specific entity and returns the decrypted message
   *
   * @param {string} content Base58 content to be decrypted
   * @param {TPublicKey} key public key to find the private key in the wallet and decrypt the data
   * @param {?TPublicKey} anotherKey other public key to find the private key in the wallet and decrypt the data (optional - use if the message was encrypted for somebody else)
   *
   * @returns {string} decrypted buffer as a JS string
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error, fs sync error etc.)
   */
  decryptData(content: string, key: TPublicKey, anotherKey?: TPublicKey): Promise<string>;
}

export interface IBeekeeperWallet extends IWallet {
  /**
   * Unlocks this wallet
   *
   * @param {string} password password to the wallet
   *
   * @returns {IBeekeeperUnlockedWallet} Unlocked Beekeeper wallet
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input etc.)
   */
  unlock(password: string): Promise<IBeekeeperUnlockedWallet>;

  /**
   * Indicates if the wallet is unlocked. If the wallet is locked, this property will be undefined. IBeekeeperUnlockedWallet type otherwise
   *
   * @type {?IBeekeeperUnlockedWallet}
   * @readonly
   */
  readonly unlocked?: IBeekeeperUnlockedWallet;
};

export interface IWalletCreated {
  /**
   * Unlocked, ready to use wallet
   *
   * @type {IBeekeeperUnlockedWallet}
   */
  wallet: IBeekeeperUnlockedWallet;

  /**
   * Password used for unlocking your wallet
   *
   * @type {string}
   */
  password: string;
}

export interface IBeekeeperSession {
  /**
   * Retrieves the current session info
   *
   * @returns {IBeekeeperInfo} Current session information
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  getInfo(): IBeekeeperInfo;

  /**
   * Checks if wallet with given name exists, i.e. is opened in this instance or stored.
   * In the browser, a wallet that another tab or instance stored after this instance started is not seen.
   *
   * @param {string} name name of the wallet
   *
   * @returns {boolean} `true` if a wallet exists otherwise `false` (also for a name that cannot be stored, see {@link createWallet})
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input etc.), also when the
   *                          storage cannot tell whether the wallet is stored (e.g. the Node.js storage gets EACCES)
   */
  hasWallet(name: string): boolean;

  /**
   * Lists all of the opened wallets
   *
   * @returns {Array<IBeekeeperWallet>} array of opened Beekeeper wallets (either unlocked or locked)
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  listWallets(): Array<IBeekeeperWallet>;

  /**
   * Lists all wallets present in the storage, whether or not they are currently opened.
   * Returned wallet objects support unlock() which will lazily open the wallet if needed.
   *
   * @returns {Array<IBeekeeperWallet>} array of Beekeeper wallets found in persistent storage
   */
  listCreatedWallets(): Array<IBeekeeperWallet>;

  /**
   * Creates a new Beekeeper wallet object owned by this session.
   * When used in {@link IBeekeeperOptions inMemory} mode, the wallet will be implicitly created as temporary.
   * The wallet will be created as persistent otherwise.
   * Fails if a wallet with this name exists (see {@link hasWallet}), also when creating a temporary wallet.
   * In the browser, a wallet that another tab or instance stored after this instance started is not seen and is replaced.
   *
   * @param {string} name name of wallet (refused: a lone UTF-16 surrogate or a leading U+FEFF, and in the Node.js storage `/` or `\`)
   * @param {?string} password password used for creation of a wallet. Should be strong enough to protect your keys.
   *                           If not provided, safe password is automatically generated and returned.
   *
   * @returns {Promise<IWalletCreated>} the created unlocked Beekeeper wallet object
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  createWallet(name: string, password?: string): Promise<IWalletCreated>;

  /**
   * Creates a new Beekeeper wallet object owned by this session.
   * Fails if a wallet with this name exists (see {@link hasWallet}), also when creating a temporary wallet.
   * In the browser, a wallet that another tab or instance stored after this instance started is not seen and is replaced.
   *
   * @param {string} name name of wallet (refused: a lone UTF-16 surrogate or a leading U+FEFF, and in the Node.js storage `/` or `\`)
   * @param {string | undefined} password password used for creation of a wallet. Should be strong enough to protect your keys. Provide undefined to auto-generate a safe password.
   * @param {?boolean} isTemporary If `true` the wallet exists only in memory otherwise is saved into persistent storage. (defaults to `true` when {@link IBeekeeperOptions inMemory} is enabled, and `false` otherwise)
   *
   * @returns {Promise<IWalletCreated>} the created unlocked Beekeeper wallet object
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  createWallet(name: string, password: string | undefined, isTemporary?: boolean): Promise<IWalletCreated>;

  /**
   * Opens Beekeeper wallet object owned by this session
   *
   * @param {string} name name of wallet (refused: a lone UTF-16 surrogate or a leading U+FEFF, and in the Node.js storage `/` or `\`)
   *
   * @returns {IBeekeeperWallet} the opened Beekeeper wallet object (may be unlocked if it has been previously unlocked)
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  openWallet(name: string): IBeekeeperWallet;

  /**
   * Locks all of the unlocked wallets owned by this session
   *
   * @returns {Array<IBeekeeperWallet>} array of the locked Beekeeper wallets
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input etc.)
   */
  lockAll(): Array<IBeekeeperWallet>;

  /**
   * Locks all of the unlocked wallets, closes them, closes this session and makes it unusable
   *
   * @returns {IBeekeeperInstance} Beekeeper instance owning the closed session
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input, timeout error etc.)
   */
  close(): IBeekeeperInstance;
}

export interface IBeekeeperInstance {
  /**
   * Creation of a session
   *
   * @param {string} salt a salt used for creation of a token. It can be any string but should be random and unique per session
   *                      (for example: crypto.randomUUID() or Math.random())
   *
   * @returns {IBeekeeperSession} a beekeeper session created explicitly. It can be used for further work for example: creating/closing wallets, importing keys, signing transactions etc.
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input etc.)
   */
  createSession(salt: string): IBeekeeperSession;

  /**
   * Retrieves the app build version of the Beekeeper API in SemVer format
   *
   * @returns {string} the version of the Beekeeper API
   */
  getVersion(): string;

  /**
   * Locks all of the unlocked wallets, closes them, closes opened sessions and deletes the current Beekeeper API instance making it unusable
   *
   * @throws {BeekeeperError} on any beekeeper API-related error (error parsing response, invalid input etc.)
   */
  delete(): Promise<void>;
}
