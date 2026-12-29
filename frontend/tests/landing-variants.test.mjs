import test from "node:test";
import assert from "node:assert/strict";

import { LANDING_VARIANTS, variantByCode, variantFromSearch } from "../lib/landing-variants.ts";

// The ads' versions of the landing page (Utkarsh, 29 Dec 2026).
test("utm_content picks the version; anything else is the usual page", () => {
  assert.equal(variantFromSearch("?utm_source=meta&utm_content=a1_curled_toes_396")?.code, "v_a1");
  assert.equal(variantFromSearch("?utm_content=B1_Clenched_Jaw_417")?.code, "v_b1");
  assert.equal(variantFromSearch("?utm_content=something_else"), null);
  assert.equal(variantFromSearch(""), null);
});

test("A1 plays 396 Hz (Reset, root), B1 417 Hz (Release, sacral)", () => {
  assert.equal(variantByCode("v_a1")?.cardId, "reset");
  assert.equal(variantByCode("v_b1")?.cardId, "release");
  assert.equal(variantByCode("v_zz"), null);
});

test("the copy is exactly as briefed", () => {
  const [a1, b1] = LANDING_VARIANTS;
  assert.equal(a1.headline, "In bed, toes still curled?");
  assert.equal(a1.subcopy, "Your day ended. Your body is still holding on. Hear 396 Hz, linked to the root centre and feeling steady, then check your toes again.");
  assert.equal(a1.cta, "Play 396 Hz free");
  assert.equal(b1.headline, "Jaw still clenched after work?");
  assert.equal(b1.subcopy, "Your day ended. Your jaw did not get the message. Hear 417 Hz, linked to the sacral centre and letting go, then check your jaw again.");
  assert.equal(b1.cta, "Play 417 Hz free");
});
