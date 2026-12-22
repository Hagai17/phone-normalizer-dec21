// Fastest Phone Normalizer: one pass over the input bytes, no per-line strings.
//
// A line is read by the seven steps of the brief: an extension tail (the first
// letter or # starts it) is recognised and dropped, noise characters are
// removed, one international prefix (+, 00 or 011) is taken, ten bare digits
// beginning 2-9 are a North American number, then the calling code, its trunk
// 0 and the national number's length and first digit are checked against the
// table of 46 calling codes. Anything else is INVALID.
//
// The table is packed into a 1000-entry lookup indexed by the first three
// digits after the prefix (no calling code begins with another, so shorter
// codes fill every slot they prefix). Each entry packs the code length, a
// bitmask of allowed national lengths, and flags for a trunk 0, Italy (+39,
// whose national number may begin with 0) and the North American plan (+1,
// whose national number begins 2-9).
import { readFileSync, writeFileSync, readdirSync } from "node:fs";

// [calling code, has trunk 0, ...allowed national number lengths]
const ROWS = [
  [1, 0, 10], [20, 1, 8, 9, 10], [27, 1, 9], [30, 0, 10], [31, 1, 9],
  [32, 1, 8, 9], [33, 1, 9], [34, 0, 9], [39, 0, 6, 7, 8, 9, 10, 11],
  [40, 1, 9], [41, 1, 9], [44, 1, 9, 10], [45, 0, 8], [46, 1, 7, 8, 9],
  [47, 0, 8], [48, 0, 9], [49, 1, 6, 7, 8, 9, 10, 11], [51, 1, 8, 9],
  [52, 0, 10], [55, 1, 10, 11], [56, 0, 9], [60, 1, 8, 9, 10], [61, 1, 9],
  [64, 1, 8, 9, 10], [65, 0, 8], [66, 1, 8, 9], [81, 1, 9, 10],
  [82, 1, 8, 9, 10], [84, 1, 9, 10], [86, 1, 10, 11], [90, 1, 10],
  [91, 1, 10], [92, 1, 9, 10], [94, 1, 9], [212, 1, 9], [234, 1, 8, 10],
  [254, 1, 9], [351, 0, 9], [353, 1, 7, 8, 9], [380, 1, 9], [420, 0, 9],
  [852, 0, 8], [886, 1, 8, 9], [966, 1, 9], [971, 1, 8, 9], [972, 1, 8, 9],
];
const TABLE = new Int32Array(1000);
for (const row of ROWS) {
  const code = row[0];
  const codeLen = code < 10 ? 1 : code < 100 ? 2 : 3;
  let packed = codeLen | (row[1] << 16);
  if (code === 39) packed |= 1 << 17; // Italy keeps a leading 0
  if (code === 1) packed |= 1 << 18; // North America begins 2-9
  for (let k = 2; k < row.length; k++) packed |= 1 << (row[k] + 2);
  const span = codeLen === 1 ? 100 : codeLen === 2 ? 10 : 1;
  const base = code * span;
  for (let k = 0; k < span; k++) TABLE[base + k] = packed;
}

const inDir = process.env.MAKEFUN_INPUT_DIR || "/input";
const outDir = process.env.MAKEFUN_OUTPUT_DIR || "/output";
const name = readdirSync(inDir)[0];
const buf = readFileSync(inDir + "/" + name);
const n = buf.length;
// Answers are usually shorter than their lines; the buffer starts at twice
// the input and grows if many short lines answer INVALID (8 bytes out for as
// little as 1 byte in).
let out = Buffer.allocUnsafe(n * 2 + 64);
const dig = new Uint8Array(64); // the current line's digits, as ASCII bytes
let o = 0; // output cursor
let nd = 0; // digits collected on the current line
let plus = 0; // a + was seen before any digit

function room() {
  if (o + 32 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    bigger.set(out.subarray(0, o));
    out = bigger;
  }
}

function invalid() {
  room();
  out[o++] = 73; out[o++] = 78; out[o++] = 86; out[o++] = 65;
  out[o++] = 76; out[o++] = 73; out[o++] = 68; out[o++] = 10;
}

// Write the answer for the digits collected so far (steps 3 to 7).
function finish() {
  if (nd === 0) return invalid();
  let start = 0;
  if (!plus) {
    if (dig[0] === 48) {
      if (nd > 1 && dig[1] === 48) start = 2; // 00 prefix
      else if (nd > 2 && dig[1] === 49 && dig[2] === 49) start = 3; // 011 prefix
      else return invalid(); // trunk 0 with no country named
    } else if (nd === 10 && dig[0] >= 50) {
      // Ten bare digits are a North American national number.
      room();
      out[o++] = 43; out[o++] = 49;
      for (let j = 0; j < 10; j++) out[o++] = dig[j];
      out[o++] = 10;
      return;
    }
  }
  const rem = nd - start;
  // Every row's code plus shortest national number is at least 8 digits, and
  // code, trunk 0 and longest national number come to at most 14.
  if (rem < 8 || rem > 14) return invalid();
  const packed = TABLE[(dig[start] - 48) * 100 + (dig[start + 1] - 48) * 10 + dig[start + 2] - 48];
  if (packed === 0) return invalid(); // calling code outside the table
  const codeLen = packed & 3;
  let ns = start + codeLen; // where the national part begins
  if ((packed & 65536) !== 0 && dig[ns] === 48) ns++; // drop one trunk 0
  const natLen = nd - ns;
  if (natLen < 6 || natLen > 11 || ((packed >> (natLen + 2)) & 1) === 0) {
    return invalid();
  }
  const first = dig[ns] - 48;
  if (first === 0) {
    if ((packed & 131072) === 0) return invalid(); // only Italy keeps its 0
  } else if (first === 1 && (packed & 262144) !== 0) {
    return invalid(); // North America begins 2-9
  }
  room();
  out[o++] = 43; // +
  const codeEnd = start + codeLen;
  for (let j = start; j < codeEnd; j++) out[o++] = dig[j];
  for (let j = ns; j < nd; j++) out[o++] = dig[j];
  out[o++] = 10;
}

// Byte classes for the scan: 1 digit, 2 line feed, 3 noise (space, tab,
// hyphen, dot, slash, round brackets), 0 anything else.
const CLS = new Uint8Array(128);
for (let k = 48; k <= 57; k++) CLS[k] = 1;
CLS[10] = 2;
for (const k of [32, 9, 45, 46, 47, 40, 41]) CLS[k] = 3;
let i = 0;
let lineStart = 0;
while (i < n) {
  const c = buf[i++];
  const cls = CLS[c];
  if (cls === 1) { dig[nd++] = c; continue; }
  if (cls === 2) { finish(); nd = 0; plus = 0; lineStart = i; continue; }
  if (cls === 3) continue;
  if (c === 43) { // +
    if (plus === 0 && nd === 0) { plus = 1; continue; }
  } else if (c === 13 && buf[i] === 10) {
    continue; // the CR of a CR LF line end
  } else if (c === 35 || (c >= 65 && c <= 90) || (c >= 97 && c <= 122)) {
    // The first letter or # starts the tail: it must be an extension, a
    // marker (x, ext, ext., extension or #, any letter case), blanks, 1 to
    // 6 digits, blanks, and the end of the line.
    let p = i - 1;
    let good = 1;
    if (c === 35 || (c | 32) === 120) {
      p++; // # or x
    } else if ((c | 32) === 101 && (buf[p + 1] | 32) === 120 && (buf[p + 2] | 32) === 116) {
      p += 3; // ext
      if (buf[p] === 46) p++; // ext.
      else if ((buf[p] | 32) === 101 && (buf[p + 1] | 32) === 110 &&
               (buf[p + 2] | 32) === 115 && (buf[p + 3] | 32) === 105 &&
               (buf[p + 4] | 32) === 111 && (buf[p + 5] | 32) === 110) p += 6; // extension
    } else {
      good = 0;
    }
    if (good) {
      while (buf[p] === 32 || buf[p] === 9) p++;
      let extDigits = 0;
      while (buf[p] >= 48 && buf[p] <= 57) { p++; extDigits++; }
      while (buf[p] === 32 || buf[p] === 9) p++;
      if (buf[p] === 13 && buf[p + 1] === 10) p++;
      if (extDigits < 1 || extDigits > 6 || (p < n && buf[p] !== 10)) good = 0;
      else i = p; // leave i on the line feed (or at the end of the file)
    }
    if (good) {
      finish();
      if (i < n) i++; // consume the line feed
      nd = 0; plus = 0; lineStart = i;
      continue;
    }
  }
  // Any other character, a second +, a + after a digit, or a tail that is
  // no extension: the line is INVALID; skip to its end.
  while (i < n && buf[i] !== 10) i++;
  if (i < n) i++;
  invalid();
  nd = 0; plus = 0; lineStart = i;
}
if (lineStart < n) finish(); // a last line without its line feed

const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";
writeFileSync(outDir + "/" + outName, out.subarray(0, o));
