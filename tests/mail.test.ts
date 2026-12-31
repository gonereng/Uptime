import assert from "node:assert/strict";
import { test } from "node:test";
import { describeMailError, logAddress, smtpTarget } from "../lib/mail";

test("email addresses are masked in logs unless asked otherwise", () => {
  assert.equal(logAddress("kunde@example.de"), "k***@example.de");
  assert.equal(logAddress("broken"), "***");
  process.env.MAIL_LOG_FULL_ADDRESSES = "true";
  assert.equal(logAddress("kunde@example.de"), "kunde@example.de");
  delete process.env.MAIL_LOG_FULL_ADDRESSES;
});

test("SMTP target is logged without credentials", () => {
  assert.equal(smtpTarget("smtp://user:secret@smtp.example.com:587"), "smtp.example.com:587 (STARTTLS if offered)");
  assert.equal(smtpTarget("smtps://user:secret@smtp.example.com"), "smtp.example.com:465 (TLS)");
  assert.equal(smtpTarget("not a url"), "invalid SMTP_URL");
});

test("mail errors are summarized with the SMTP reply", () => {
  const err = Object.assign(new Error("Invalid login"), { code: "EAUTH", responseCode: 535, command: "AUTH PLAIN", response: "535 5.7.8 Bad\n credentials" });
  assert.equal(describeMailError(err), "code=EAUTH smtp=535 command=AUTH PLAIN 535 5.7.8 Bad credentials");
});
