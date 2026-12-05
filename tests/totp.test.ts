import assert from "node:assert/strict";
import { test } from "node:test";
import {
  base32Decode,
  base32Encode,
  generateRecoveryCodes,
  generateSecret,
  hashRecoveryCode,
  openSecret,
  sealSecret,
  totpAt,
  verifyTotp,
} from "../lib/totp";

const RFC_SECRET = base32Encode(Buffer.from("12345678901234567890")); // RFC 6238 test key

test("TOTP matches the RFC 6238 test vectors (last 6 digits)", () => {
  assert.equal(RFC_SECRET, "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ");
  assert.equal(totpAt(RFC_SECRET, Math.floor(59 / 30)), "287082");
  assert.equal(totpAt(RFC_SECRET, Math.floor(1111111109 / 30)), "081804");
  assert.equal(totpAt(RFC_SECRET, Math.floor(1234567890 / 30)), "005924");
  assert.deepEqual(base32Decode(RFC_SECRET), Buffer.from("12345678901234567890"));
});

test("TOTP accepts ±1 step and refuses reuse", () => {
  const secret = generateSecret();
  const now = 1_800_000_000_000;
  const step = Math.floor(now / 30_000);
  assert.equal(verifyTotp(secret, totpAt(secret, step), null, now), step);
  assert.equal(verifyTotp(secret, totpAt(secret, step - 1), null, now), step - 1);
  assert.equal(verifyTotp(secret, totpAt(secret, step - 2), null, now), null);
  assert.equal(verifyTotp(secret, totpAt(secret, step), step, now), null); // already used
  assert.equal(verifyTotp(secret, "12345", null, now), null);
});

test("recovery codes and secret encryption", () => {
  const codes = generateRecoveryCodes();
  assert.equal(new Set(codes).size, 10);
  assert.match(codes[0], /^[a-z0-9]{4}-[a-z0-9]{4}-[a-z0-9]{4}$/);
  assert.equal(hashRecoveryCode(codes[0].toUpperCase().replace(/-/g, " ")), hashRecoveryCode(codes[0]));
  process.env.APP_SECRET = "test-secret";
  const sealed = sealSecret("ABCDEF");
  assert.match(sealed, /^enc:/);
  assert.equal(openSecret(sealed), "ABCDEF");
  assert.equal(openSecret("PLAIN"), "PLAIN");
  delete process.env.APP_SECRET;
});
