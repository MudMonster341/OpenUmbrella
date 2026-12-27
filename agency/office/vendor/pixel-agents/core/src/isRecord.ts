// Copied from pixel-agents 4dd14d61: core/src/isRecord.ts
// MIT License, Copyright (c) 2026 Pablo De Lucca. See LICENSE in this folder.
// Unmodified except lines marked "agency:".
/** A JSON object: not null, not an array. The one guard for "an object off the wire or a file". */
export const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
