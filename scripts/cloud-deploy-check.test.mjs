import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import test from "node:test";

const marker = JSON.parse(readFileSync(new URL("../public/cloud-deploy-check.json", import.meta.url), "utf8"));

test("public marker contains only the four approved public fields", () => {
  assert.deepEqual(Object.keys(marker).sort(), ["baseCommit", "nonce", "project", "source"]);
});

test("marker identifies the intended repository and Cloud source", () => {
  assert.equal(marker.project, "guidewan888-dev/vsalemart");
  assert.equal(marker.source, "Codex Cloud");
});

test("marker records a full base commit and a UUID v4 nonce", () => {
  assert.match(marker.baseCommit, /^[0-9a-f]{40}$/);
  assert.match(marker.nonce, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
});

test("public marker has no conflicting App Router route", () => {
  for (const directory of ["app", "src/app"]) {
    assert.equal(existsSync(new URL(`../${directory}/cloud-deploy-check.json`, import.meta.url)), false);
  }
});
