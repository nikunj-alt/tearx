import assert from "node:assert/strict";
import test from "node:test";
import { getAvatarBackground, getUserInitials } from "../src/lib/avatar.ts";

test("first letter of first name and surname create initials", () => {
  assert.equal(getUserInitials("Aarav Sharma"), "AS");
  assert.equal(getUserInitials("  nikunj   kumar  "), "NK");
  assert.equal(getUserInitials("Priya Devi Verma"), "PV");
});

test("single name or missing name falls back cleanly", () => {
  assert.equal(getUserInitials("Madhav"), "MA");
  assert.equal(getUserInitials("", "aarav@tearx.in"), "AA");
  assert.equal(getUserInitials("", "g_12345"), "12");
  assert.equal(getUserInitials(""), "TX");
});

test("avatar background is deterministic for a user seed", () => {
  const a = getAvatarBackground("Aarav Sharma");
  const b = getAvatarBackground("Aarav Sharma");
  assert.equal(a, b);
  assert.ok(a.startsWith("linear-gradient("));
});
