/**
 * CIP-30 wallet connection.
 *
 * Keys never leave the wallet: Bonko asks for a used address, builds a
 * transaction on the backend, hands the CBOR to `signTx`, and submits the
 * witness set. The same module works with any injected CIP-30 wallet (Eternl,
 * Lace, Nami, Typhon, …) because it only uses the standard API.
 */

// --------------------------------------------------------------- bech32
// CIP-30 returns addresses as hex bytes. The chain and Mesh use bech32, so a
// tiny encoder (BIP-173) keeps the frontend free of a full Cardano library.

const CHARSET = "qpzry9x8gf2tvdw0s3jn54khce6mua7l";
const GENERATOR = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];

function polymod(values: number[]): number {
  let checksum = 1;
  for (const value of values) {
    const top = checksum >>> 25;
    checksum = ((checksum & 0x1ffffff) << 5) ^ value;
    for (let bit = 0; bit < 5; bit += 1) {
      if ((top >>> bit) & 1) checksum ^= GENERATOR[bit]!;
    }
  }
  return checksum >>> 0;
}

function checksum(hrp: string, data: number[]): number[] {
  const high = [...hrp].map((char) => char.charCodeAt(0) >> 5);
  const low = [...hrp].map((char) => char.charCodeAt(0) & 31);
  const mod = polymod([...high, 0, ...low, ...data, 0, 0, 0, 0, 0, 0]) ^ 1;
  return Array.from({ length: 6 }, (_, index) => (mod >>> (5 * (5 - index))) & 31);
}

function bech32(hrp: string, bytes: Uint8Array): string {
  const words: number[] = [];
  let accumulator = 0;
  let bits = 0;
  for (const byte of bytes) {
    accumulator = (accumulator << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      bits -= 5;
      words.push((accumulator >>> bits) & 31);
    }
  }
  if (bits > 0) words.push((accumulator << (5 - bits)) & 31);
  return `${hrp}1${[...words, ...checksum(hrp, words)]
    .map((word) => CHARSET[word])
    .join("")}`;
}

function decodeHex(hex: string, message: string): Uint8Array {
  const clean = hex.trim().replace(/^0x/i, "");
  if (!clean || clean.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(clean)) {
    throw new Error(message);
  }
  const bytes = new Uint8Array(clean.length / 2);
  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = Number.parseInt(clean.slice(index * 2, index * 2 + 2), 16);
  }
  return bytes;
}

function hexBytes(hex: string): Uint8Array {
  return decodeHex(hex, "The wallet returned an address Bonko could not decode.");
}

/** Hex address bytes (CIP-30) → bech32, with `addr`/`stake` by header type. */
function addressToBech32(address: string): string {
  const bytes = hexBytes(address);
  if (bytes.length < 2) {
    throw new Error("The wallet returned an address Bonko could not decode.");
  }
  const header = bytes[0]!;
  const type = header >> 4;
  const network = header & 0x0f;
  const reward = type >= 14;
  const hrp = reward ? (network === 1 ? "stake" : "stake_test") : network === 1 ? "addr" : "addr_test";
  return bech32(hrp, bytes);
}

export type DataSignature = {
  /** CBOR-encoded COSE signature over the payload. */
  signature: string;
  /** CBOR-encoded COSE key that produced the signature. */
  key: string;
};

export type Cip30Api = {
  getNetworkId(): Promise<number>;
  getUsedAddresses(): Promise<string[]>;
  getUnusedAddresses(): Promise<string[]>;
  getChangeAddress(): Promise<string>;
  getBalance(): Promise<string>;
  signTx(tx: string, partialSign?: boolean): Promise<string>;
  signData?(address: string, payload: string): Promise<DataSignature>;
  submitTx?(tx: string): Promise<string>;
  getCollateral?(): Promise<string[]>;
};

export type InjectedWallet = {
  id: string;
  name: string;
  icon: string;
  apiVersion?: string;
  enable(): Promise<Cip30Api>;
};

declare global {
  interface Window {
    cardano?: Record<string, InjectedWallet | undefined>;
  }
}

/** Every CIP-30 wallet the browser has injected, in a stable order. */
export function browserWallets(): InjectedWallet[] {
  const injected = typeof window === "undefined" ? undefined : window.cardano;
  if (!injected) return [];
  return Object.entries(injected)
    .filter((entry): entry is [string, InjectedWallet] => {
      const value = entry[1];
      return Boolean(value) && typeof value?.enable === "function";
    })
    .map(([id, wallet]) => ({ ...wallet, id }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function hasBrowserWallet(): boolean {
  return browserWallets().length > 0;
}

/** The user gesture must call this: wallets reject `enable()` otherwise. */
export async function enableWallet(id: string): Promise<{ wallet: InjectedWallet; api: Cip30Api }> {
  const wallet = browserWallets().find((candidate) => candidate.id === id);
  if (!wallet) {
    throw new Error(
      "That wallet is not installed in this browser. Install a CIP-30 wallet such as Eternl or Lace.",
    );
  }
  const api = await wallet.enable();
  return { wallet, api };
}

/**
 * CIP-30 returns addresses as CBOR hex. The backend and Mesh want bech32, so
 * decode the first available address here, where CSL is already loaded.
 */
function toBech32(address: string): string {
  const trimmed = address.trim();
  if (/^(addr|stake)_/.test(trimmed)) return trimmed;
  return addressToBech32(trimmed);
}

/** The address the wallet offered: a used one when there is one, else change. */
async function rawWalletAddress(api: Cip30Api): Promise<string> {
  const used = await api.getUsedAddresses().catch(() => []);
  const candidate = used[0] ?? (await api.getUnusedAddresses().catch(() => []))[0];
  const address = candidate ?? (await api.getChangeAddress());
  if (!address) throw new Error("The wallet did not return an address.");
  return address.trim();
}

/**
 * Both forms the app needs: bech32 for the backend and Mesh, plus the raw string
 * CIP-30 returned, which `signData` requires and some wallets are strict about.
 */
export async function walletAddresses(
  api: Cip30Api,
): Promise<{ address: string; rawAddress: string }> {
  const rawAddress = await rawWalletAddress(api);
  return { address: toBech32(rawAddress), rawAddress };
}

/**
 * Every address that can hold funds, de-duplicated.
 *
 * `walletAddresses` returns one address because that is what signing and the
 * payer check need. For a balance that is not enough: a wallet spreads funds
 * across several derived addresses, and the first used address is often empty
 * because change moved to a newer one.
 *
 * Only used addresses (plus the change address) are listed: an unused address
 * has no funds by definition, and reading them would mean dozens of needless
 * chain calls. The list is capped so a wallet that reports a whole batch of
 * addresses cannot flood the backend.
 */
export async function walletAddressList(api: Cip30Api, limit = 20): Promise<string[]> {
  const used = await api.getUsedAddresses().catch(() => []);
  const change = await api.getChangeAddress().catch(() => "");
  const raw = [...used];
  if (change) raw.push(change);
  if (raw.length === 0) raw.push(...(await api.getUnusedAddresses().catch(() => [])));
  const seen = new Set<string>();
  for (const entry of raw) {
    if (seen.size >= limit) break;
    seen.add(toBech32(entry.trim()));
  }
  return [...seen];
}

// ---------------------------------------------------------- wallet balance
// CIP-30 `getBalance()` returns a CBOR-encoded Value, not a number:
//
//   lovelace only:   1a 59 68 2f 00            (uint32: 1_500_000_000)
//   with assets:     82 1a 59 68 2f 00 a1 ...  ([coin, multiasset])
//
// Only the coin has to be read, so a 20-line decoder is enough.

function readCborUint(bytes: Uint8Array, offset: number): { value: bigint; next: number } {
  const initial = bytes[offset];
  if (initial === undefined) throw new Error("balance ended early");
  if (initial >> 5 !== 0) throw new Error("balance coin is not a number");
  const info = initial & 0x1f;
  if (info < 24) return { value: BigInt(info), next: offset + 1 };
  const length = info === 24 ? 1 : info === 25 ? 2 : info === 26 ? 4 : info === 27 ? 8 : 0;
  if (length === 0) throw new Error("balance coin has an unsupported length");
  let value = 0n;
  for (let index = 0; index < length; index += 1) {
    const byte = bytes[offset + 1 + index];
    if (byte === undefined) throw new Error("balance ended early");
    value = (value << 8n) | BigInt(byte);
  }
  return { value, next: offset + 1 + length };
}

/** Lovelace from a CIP-30 `getBalance()` CBOR Value (hex). */
export function lovelaceFromValue(value: string): bigint {
  const clean = String(value ?? "").trim();
  if (!clean || clean === "0") return 0n;
  const bytes = decodeHex(clean, "The wallet returned a balance Bonko could not read.");
  if (bytes.length === 0) return 0n;
  const major = bytes[0]! >> 5;
  // A bare uint, or the coin that is the first item of the [coin, assets] array.
  if (major === 0) return readCborUint(bytes, 0).value;
  if (major === 4) return readCborUint(bytes, 1).value;
  throw new Error("The wallet returned a balance Bonko could not read.");
}


export async function walletNetworkId(api: Cip30Api): Promise<0 | 1> {
  const id = await api.getNetworkId();
  return id === 1 ? 1 : 0;
}

/** A witness set (CBOR hex) that the backend merges into the built body. */
export async function signTx(api: Cip30Api, tx: string): Promise<string> {
  const witnessSet = await api.signTx(tx, true);
  if (!witnessSet || !/^[0-9a-f]+$/i.test(witnessSet.trim())) {
    throw new Error("The wallet returned an empty signature.");
  }
  return witnessSet.trim();
}

/** UTF-8 text → the hex payload CIP-30 `signData` expects. */
export function textToHex(text: string): string {
  return Array.from(new TextEncoder().encode(text))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/**
 * Ask the wallet to sign a plain message. This opens the wallet's own confirm
 * popup and returns a COSE signature plus the key that signed it — no
 * transaction, no fee, no ADA moved.
 */
export async function signDataProof(
  api: Cip30Api,
  address: string,
  payload: string,
): Promise<DataSignature> {
  if (typeof api.signData !== "function") {
    throw new Error(
      "This wallet cannot sign messages (no CIP-30 signData). Use Eternl, Lace, Nami or Typhon.",
    );
  }
  const result = await api.signData(address, textToHex(payload));
  const signature = result?.signature?.trim();
  const key = result?.key?.trim();
  if (!signature || !key) throw new Error("The wallet returned an empty approval signature.");
  return { signature, key };
}

export const networkName = (id: 0 | 1) => (id === 1 ? "Mainnet" : "Testnet");

/** A short address for buttons and cards. */
export function shortAddress(address: string, head = 12, tail = 6): string {
  if (address.length <= head + tail + 1) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}
