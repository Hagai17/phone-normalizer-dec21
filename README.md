# Fastest Phone Normalizer

[![make.fun](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Hagai17/phone-normalizer-dec21/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984/Hagai17/phone-normalizer-dec21/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-fastest-phone-normalizer-bf083984)

A Node 22 program that normalizes messy international phone numbers to
E.164 form, or `INVALID`, following the bounty's seven steps and its table
of 46 calling codes exactly: extension tails (`x`, `ext`, `ext.`,
`extension`, `#`) are validated and dropped, spacing/dash/dot/slash/bracket
noise is stripped, `+`, `00` and `011` international prefixes are taken
(only one), ten bare digits starting 2-9 are a North American number, one
trunk `0` is dropped where the table gives one (Italy keeps its `0`), and
the national number must have an allowed length for its calling code.

Speed: `main.ts` is a one-line import of `solver.mjs`, so Node's type
stripping stays tiny. The solver makes a single pass over the input bytes
with no per-line strings, collects digits into a reused typed array, looks
the calling code up in a packed table, and writes answers into a
preallocated output buffer. It reads the one file in `/input` and writes
the matching file in `/output`, one answer line per input line.
