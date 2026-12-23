import * as dnsPromises from "node:dns/promises";
import { isIP } from "node:net";

export const URL_NOT_ALLOWED = "这个网址不能放";

export type UrlLookup = (hostname: string) => Promise<string[]>;

export const defaultLookup: UrlLookup = async (hostname) => {
  const results = await dnsPromises.lookup(hostname, { all: true, verbatim: true });
  return results.map((entry) => entry.address);
};

function ipv4Parts(address: string): number[] | null {
  const parts = address.split(".");
  if (parts.length !== 4) return null;
  const numbers = parts.map((part) => Number(part));
  if (numbers.some((part) => !Number.isInteger(part) || part < 0 || part > 255)) return null;
  return numbers;
}

function privateIPv4(parts: number[]): boolean {
  const [a = 0, b = 0] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true;
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  return false;
}

function ipv6Bytes(address: string): number[] | null {
  let text = address.toLowerCase();
  const zone = text.indexOf("%");
  if (zone !== -1) text = text.slice(0, zone);
  let ipv4: number[] | null = null;
  const lastColon = text.lastIndexOf(":");
  if (lastColon !== -1 && text.slice(lastColon + 1).includes(".")) {
    const parts = ipv4Parts(text.slice(lastColon + 1));
    if (parts === null) return null;
    ipv4 = parts;
    text = `${text.slice(0, lastColon + 1)}0:0`;
  }
  const sides = text.split("::");
  if (sides.length > 2) return null;
  const head = sides[0] === "" ? [] : (sides[0] ?? "").split(":");
  const tail = sides.length === 2 && sides[1] !== "" ? (sides[1] ?? "").split(":") : [];
  if (sides.length === 1 && head.length !== 8) return null;
  if (sides.length === 2 && head.length + tail.length > 7) return null;
  const groups =
    sides.length === 2
      ? [...head, ...Array.from({ length: 8 - head.length - tail.length }, () => "0"), ...tail]
      : head;
  if (groups.length !== 8) return null;
  const bytes: number[] = [];
  for (const group of groups) {
    if (!/^[0-9a-f]{1,4}$/.test(group)) return null;
    const value = Number.parseInt(group, 16);
    bytes.push((value >> 8) & 255, value & 255);
  }
  if (ipv4 !== null) {
    bytes[12] = ipv4[0] ?? 0;
    bytes[13] = ipv4[1] ?? 0;
    bytes[14] = ipv4[2] ?? 0;
    bytes[15] = ipv4[3] ?? 0;
  }
  return bytes;
}

function privateIPv6(bytes: number[]): boolean {
  const zeroUntil = (count: number): boolean => bytes.slice(0, count).every((byte) => byte === 0);
  if (zeroUntil(15) && bytes[15] === 1) return true;
  if (zeroUntil(16)) return true;
  if ((bytes[0]! & 0xfe) === 0xfc) return true;
  if (bytes[0] === 0xfe && (bytes[1]! & 0xc0) === 0x80) return true;
  const mapped =
    zeroUntil(10) && bytes[10] === 0xff && bytes[11] === 0xff;
  if (mapped) return privateIPv4(bytes.slice(12));
  return false;
}

export function isPrivateAddress(raw: string): boolean {
  const address = raw.trim().replace(/^\[|\]$/g, "");
  const kind = isIP(address);
  if (kind === 4) {
    const parts = ipv4Parts(address);
    return parts !== null && privateIPv4(parts);
  }
  if (kind === 6) {
    const bytes = ipv6Bytes(address);
    return bytes !== null && privateIPv6(bytes);
  }
  return false;
}

export function normalizeArxivUrl(raw: string): string {
  try {
    const url = new URL(raw.trim());
    const host = url.hostname.toLowerCase();
    if (host === "arxiv.org" || host.endsWith(".arxiv.org")) {
      if (url.pathname.startsWith("/abs/")) {
        url.pathname = `/pdf/${url.pathname.slice(5)}`;
      } else if (url.pathname.startsWith("/html/")) {
        url.pathname = `/pdf/${url.pathname.slice(6)}`;
      }
    }
    return url.toString();
  } catch {
    return raw.trim();
  }
}

export function urlKeyCandidates(raw: string): string[] {
  const trimmed = raw.trim();
  const normalized = normalizeArxivUrl(trimmed);
  return trimmed === normalized ? [trimmed] : [trimmed, normalized];
}

function hostOf(url: URL): string {
  return url.hostname.replace(/^\[|\]$/g, "").toLowerCase().replace(/\.$/, "");
}

export async function assertUrlAllowed(raw: string, lookup: UrlLookup = defaultLookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error(URL_NOT_ALLOWED);
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") throw new Error(URL_NOT_ALLOWED);
  url.username = "";
  url.password = "";
  const host = hostOf(url);
  if (host === "" || host === "localhost" || host.endsWith(".localhost")) {
    throw new Error(URL_NOT_ALLOWED);
  }
  if (isIP(host) !== 0) {
    if (isPrivateAddress(host)) throw new Error(URL_NOT_ALLOWED);
    return url;
  }
  let addresses: string[];
  try {
    addresses = await lookup(host);
  } catch {
    throw new Error(`${URL_NOT_ALLOWED}：域名解析失败`);
  }
  if (addresses.length === 0) throw new Error(`${URL_NOT_ALLOWED}：域名解析失败`);
  if (addresses.some((address) => isPrivateAddress(address))) throw new Error(URL_NOT_ALLOWED);
  return url;
}
