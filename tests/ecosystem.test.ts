import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isEcosystemRole, maskWorkItem, validateAddress } from "../src/lib/ecosystem.ts";

test("roles are the TeaRX set only", () => {
  assert.equal(isEcosystemRole("vendor"), true);
  assert.equal(isEcosystemRole("farmer"), false);
});

test("unassigned vendor work is masked, assigned is not", () => {
  const item = { vendor_account_id: "v1", area: "MG Road", phone: "999", email: "a@b.c" };
  assert.equal(maskWorkItem(item, "v2").area, null);
  assert.equal(maskWorkItem(item, "v1").area, "MG Road");
});

test("address validation requires line and city", () => {
  assert.equal(validateAddress({ city: "Indore" }), null);
  assert.equal(validateAddress({ line: "1 Street", city: "Indore", is_default: true })?.is_default, true);
});

test("migration has no crop/mandi/disease tables", () => {
  const sql = readFileSync(new URL("../supabase/migrations/20261217000000_tearx_unified_ecosystem.sql", import.meta.url), "utf8");
  assert.doesNotMatch(sql, /crop_|mandi|disease|farm_/i);
  assert.match(sql, /tearx_notifications/);
  assert.match(sql, /tearx_my_roles/);
});
