import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";

const script = new URL("./receipt.mjs", import.meta.url).pathname;
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const write = (path, value) => writeFileSync(path, `${JSON.stringify(value, null, 2)}\n`);

test("builds a portable receipt and detects tampering", () => {
  const root = mkdtempSync(join(tmpdir(), "taketrace-receipt-"));
  const plan = join(root, "plan.json");
  const before = join(root, "before.json");
  const after = join(root, "after.json");
  const operations = join(root, "operations.json");
  const video = join(root, "input.mp4");
  const out = join(root, "run");
  const operationInput = { elements: [{ trackId: "track-1", elementId: "clip-1" }], atSeconds: 0.05 };
  write(before, { project: { id: "project-1" }, scene: { tracks: {} } });
  write(after, { project: { id: "project-1" }, scene: { tracks: {} } });
  const stateHashes = { beforeStateSha256: createHash("sha256").update(readFileSync(before)).digest("hex"), afterStateSha256: createHash("sha256").update(readFileSync(after)).digest("hex") };
  const ffmpeg = spawnSync("ffmpeg", ["-hide_banner", "-loglevel", "error", "-f", "lavfi", "-i", "color=c=black:s=64x64:d=0.1", "-pix_fmt", "yuv420p", "-y", video], { encoding: "utf8" });
  assert.equal(ffmpeg.status, 0, ffmpeg.stderr);
  const inputHash = createHash("sha256").update(readFileSync(video)).digest("hex");
  const planValue = { schemaVersion: "1.0", runId: "test-run", status: "approved", intent: "remove one pause", projectId: "project-1", inputs: [{ mediaId: "media-1", sha256: inputHash }], operations: [{ name: "split", input: operationInput }], approval: { approvedAt: "2026-07-18T00:00:00Z" }, limitations: ["test fixture"] };
  write(plan, { ...planValue, inputs: [{ mediaId: "media-1", sha256: "0".repeat(64) }] });
  write(operations, { schemaVersion: "1.0", runId: "test-run", reloadVerified: true, ...stateHashes, steps: [{ name: "split", input: operationInput, status: "ok" }] });
  const wrongSource = run("build", "--plan", plan, "--before", before, "--after", after, "--operations", operations, "--export", video, "--input", video, "--out", out);
  assert.equal(wrongSource.status, 1);
  assert.match(wrongSource.stderr, /input 0 hash does not match/);
  write(plan, planValue);
  write(operations, { schemaVersion: "1.0", runId: "test-run", reloadVerified: true, ...stateHashes, steps: [{ name: "split", input: { ...operationInput, atSeconds: 0.08 }, status: "ok" }] });
  const wrongOperation = run("build", "--plan", plan, "--before", before, "--after", after, "--operations", operations, "--export", video, "--input", video, "--out", out);
  assert.equal(wrongOperation.status, 1);
  assert.match(wrongOperation.stderr, /step 0 input does not match/);
  write(operations, { schemaVersion: "1.0", runId: "test-run", reloadVerified: true, ...stateHashes, steps: [{ name: "split", input: operationInput, status: "ok" }] });
  const built = run("build", "--plan", plan, "--before", before, "--after", after, "--operations", operations, "--export", video, "--input", video, "--out", out);
  assert.equal(built.status, 0, built.stderr);
  assert.match(readFileSync(join(out, "edit-receipt.html"), "utf8"), /remove one pause/);
  const verified = run("verify", join(out, "edit-receipt.json"));
  assert.equal(verified.status, 0, verified.stderr);
  writeFileSync(join(out, "after-state.json"), "{}\n");
  const tampered = run("verify", join(out, "edit-receipt.json"));
  assert.equal(tampered.status, 1);
  assert.match(tampered.stderr, /hash mismatch/);
  writeFileSync(join(out, "after-state.json"), readFileSync(after));
  const receiptPath = join(out, "edit-receipt.json");
  const forgedReceipt = JSON.parse(readFileSync(receiptPath, "utf8"));
  forgedReceipt.runId = "forged-run";
  write(receiptPath, forgedReceipt);
  const forged = run("verify", receiptPath);
  assert.equal(forged.status, 1);
  assert.match(forged.stderr, /receipt field does not match/);
});

test("rejects receipt artifacts outside the receipt directory", () => {
  const root = mkdtempSync(join(tmpdir(), "taketrace-receipt-path-"));
  const runRoot = join(root, "run");
  const receipt = join(runRoot, "edit-receipt.json");
  mkdirSync(runRoot);
  writeFileSync(join(root, "outside.json"), "{}\n");
  write(receipt, {
    schemaVersion: "1.0",
    artifacts: {
      plan: { path: "../outside.json", sha256: "a".repeat(64) },
      before: { path: "before.json", sha256: "a".repeat(64) },
      after: { path: "after.json", sha256: "a".repeat(64) },
      operations: { path: "operations.json", sha256: "a".repeat(64) },
      export: { path: "export.mp4", sha256: "a".repeat(64) },
    },
  });
  const checked = run("verify", receipt);
  assert.equal(checked.status, 1);
  assert.match(checked.stderr, /escapes the receipt directory/);
});
