import { readdirSync, readFileSync, writeFileSync } from "node:fs";

// Fastest Phone Normalizer: one pass over the input bytes, no strings per line.
// main.ts is a one-line import of this file so Node's type stripping stays tiny.
//
// Calling-code table from the brief: [code, trunk(1 = drop one leading 0), length mask]
// Length mask has bit L set when a national number of L digits is allowed.
const DATA = [
  1,0,1024, 20,1,1792, 27,1,512, 30,0,1024, 31,1,512, 32,1,768, 33,1,512,
  34,0,512, 39,0,4032, 40,1,512, 41,1,512, 44,1,1536, 45,0,256, 46,1,896,
  47,0,256, 48,0,512, 49,1,4032, 51,1,768, 52,0,1024, 55,1,3072, 56,0,512,
  60,1,1792, 61,1,512, 64,1,1792, 65,0,256, 66,1,768, 81,1,1536, 82,1,1792,
  84,1,1536, 86,1,3072, 90,1,1024, 91,1,1024, 92,1,1536, 94,1,512,
  212,1,512, 234,1,1280, 254,1,512, 351,0,512, 353,1,896, 380,1,512,
  420,0,512, 852,0,256, 886,1,768, 966,1,512, 971,1,768, 972,1,768,
];
const TABLE = new Uint16Array(1000);
for (let i = 0; i < DATA.length; i += 3) {
  TABLE[DATA[i]] = DATA[i + 2] | (DATA[i + 1] << 12);
}

const inDir = process.argv[2] || "/input";
const outDir = process.argv[3] || "/output";
const name = readdirSync(inDir)[0];
const b = readFileSync(inDir + "/" + name);
const n = b.length;

let out = Buffer.allocUnsafe(n + 262144);
let op = 0;
const d = new Uint8Array(256); // digit bytes of the current line

for (let s = 0; s < n; ) {
  let e = b.indexOf(10, s);
  let next;
  if (e < 0) { e = n; next = n; } else { next = e + 1; }
  if (e > s && b[e - 1] === 13) e--; // CR of a CR LF ending is not part of the line

  if (op + 16 > out.length) {
    const bigger = Buffer.allocUnsafe(out.length * 2);
    out.copy(bigger, 0, 0, op);
    out = bigger;
  }

  // Steps 1+2 in one scan: collect digits and the optional +, stop at the
  // first letter or # (the extension tail), reject any other character.
  // Any failure makes the whole line INVALID, so failing fast is equivalent.
  let nd = 0;
  let plus = 0;
  let bad = 0;
  let i = s;
  for (; i < e; i++) {
    const c = b[i];
    if (c >= 48 && c <= 57) { d[nd++] = c; continue; }
    if (c === 32 || c === 9 || c === 45 || c === 46 || c === 47 || c === 40 || c === 41) continue;
    if (c === 43) { // +
      if (plus || nd > 0) { bad = 1; break; }
      plus = 1;
      continue;
    }
    break; // letter, #, or an invalid character: handled below
  }

  if (!bad && i < e) {
    // Step 1: the tail from i must be a well-formed extension.
    let p;
    const c0 = b[i];
    if (c0 === 35) { // #
      p = i + 1;
    } else if ((c0 | 32) === 120) { // x
      p = i + 1;
    } else if (
      (c0 | 32) === 101 && i + 2 < e &&
      (b[i + 1] | 32) === 120 && (b[i + 2] | 32) === 116 // ext
    ) {
      if (
        i + 9 <= e &&
        (b[i + 3] | 32) === 101 && (b[i + 4] | 32) === 110 &&
        (b[i + 5] | 32) === 115 && (b[i + 6] | 32) === 105 &&
        (b[i + 7] | 32) === 111 && (b[i + 8] | 32) === 110
      ) {
        p = i + 9; // extension
      } else if (i + 3 < e && b[i + 3] === 46) {
        p = i + 4; // ext.
      } else {
        p = i + 3; // ext
      }
    } else {
      bad = 1;
      p = e;
    }
    if (!bad) {
      while (p < e && (b[p] === 32 || b[p] === 9)) p++;
      let extDigits = 0;
      while (p < e && b[p] >= 48 && b[p] <= 57) { p++; extDigits++; }
      while (p < e && (b[p] === 32 || b[p] === 9)) p++;
      if (extDigits < 1 || extDigits > 6 || p !== e) bad = 1;
    }
  }

  if (bad || nd === 0) {
    out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
    out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
    s = next;
    continue;
  }

  // Step 3: the international prefix, first matching case wins.
  let off = 0;
  if (!plus) {
    if (d[0] === 48) { // 0...
      if (nd >= 2 && d[1] === 48) off = 2; // 00
      else if (nd >= 3 && d[1] === 49 && d[2] === 49) off = 3; // 011
      else {
        out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
        out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
        s = next;
        continue;
      }
    } else if (nd === 10 && d[0] >= 50) {
      // Ten digits, first 2-9: a North American national number.
      out[op++] = 43; out[op++] = 49;
      for (let k = 0; k < 10; k++) out[op++] = d[k];
      out[op++] = 10;
      s = next;
      continue;
    }
  }

  // Step 4: the calling code (the table is prefix-free).
  const m = nd - off;
  let code = 0;
  let codeLen = 0;
  let info = 0;
  if (m >= 1 && d[off] === 49) { // 1
    code = 1; codeLen = 1; info = TABLE[1];
  } else if (m >= 2 && d[off] !== 48) { // no calling code begins with 0
    const two = (d[off] - 48) * 10 + (d[off + 1] - 48);
    info = TABLE[two];
    if (info) {
      code = two; codeLen = 2;
    } else if (m >= 3) {
      const three = two * 10 + (d[off + 2] - 48);
      info = TABLE[three];
      if (info) { code = three; codeLen = 3; }
    }
  }

  let nat = off + codeLen;
  let natLen = m - codeLen;
  // Step 5: drop one trunk 0 where the table gives one.
  if (info & 4096 && natLen > 0 && d[nat] === 48) { nat++; natLen--; }

  // Step 6: length, leading-zero and +1 rules.
  if (
    !info || natLen < 6 || natLen > 11 || !(info & (1 << natLen)) ||
    (d[nat] === 48 && code !== 39) ||
    (code === 1 && d[nat] < 50)
  ) {
    out[op++] = 73; out[op++] = 78; out[op++] = 86; out[op++] = 65;
    out[op++] = 76; out[op++] = 73; out[op++] = 68; out[op++] = 10;
    s = next;
    continue;
  }

  // Step 7: + calling code national number.
  out[op++] = 43;
  for (let k = off; k < off + codeLen; k++) out[op++] = d[k];
  for (let k = nat; k < nd; k++) out[op++] = d[k];
  out[op++] = 10;
  s = next;
}

const outName = name.endsWith(".in") ? name.slice(0, -3) + ".out" : name + ".out";
writeFileSync(outDir + "/" + outName, out.subarray(0, op));
