// Copied from pixel-agents 4dd14d61: core/src/localId.ts
// MIT License, Copyright (c) 2026 Pablo De Lucca. See LICENSE in this folder.
// Unmodified except lines marked "agency:".
/**
 * A fresh id minted on this machine: `prefix`, the time in base 36, `separator`, then
 * `randomChars` random base-36 characters (all of Math.random's when omitted). Not
 * crypto.randomUUID(): undefined on plain-http LAN origins (no secure context).
 */
export const newLocalId = (prefix: string, randomChars?: number, separator = ''): string =>
  `${prefix}${Date.now().toString(36)}${separator}${Math.random()
    .toString(36)
    .slice(2, randomChars === undefined ? undefined : 2 + randomChars)}`;
