#!/usr/bin/env node
import { createHash } from "node:crypto";
import { copyFileSync, mkdirSync, readFileSync, realpathSync, renameSync, writeFileSync } from "node:fs";
import { basename, dirname, extname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { spawnSync } from "node:child_process";
import { isDeepStrictEqual, parseArgs } from "node:util";

const ALLOWED = new Set(["addMediaToTimeline", "split", "remove", "undo", "redo", "save"]);
const fail = (message) => { throw new Error(message); };
const readJson = (path) => {
  try { return JSON.parse(readFileSync(path, "utf8")); }
  catch (error) { fail(`cannot read JSON ${path}: ${error.message}`); }
};
const sha256 = (path) => createHash("sha256").update(readFileSync(path)).digest("hex");
const finiteSeconds = (value, name) => {
  if (!Number.isFinite(value) || value < 0) fail(`${name} must be a non-negative finite number`);
};
const refs = (value, name) => {
  if (!Array.isArray(value) || value.length === 0) fail(`${name} must be a non-empty array`);
  for (const ref of value) {
    if (!ref || typeof ref.trackId !== "string" || typeof ref.elementId !== "string") fail(`${name} contains an invalid element reference`);
  }
};

function validateOperation(operation, index) {
  if (!operation || !ALLOWED.has(operation.name)) fail(`operation ${index} is not allowed`);
  const input = operation.input ?? {};
  if (operation.name === "addMediaToTimeline") {
    if (typeof input.mediaId !== "string" || !input.mediaId) fail(`operation ${index} needs mediaId`);
    finiteSeconds(input.startSeconds ?? 0, `operation ${index} startSeconds`);
  }
  if (operation.name === "split") {
    refs(input.elements, `operation ${index} elements`);
    finiteSeconds(input.atSeconds, `operation ${index} atSeconds`);
  }
  if (operation.name === "remove") refs(input.elements, `operation ${index} elements`);
  if (["undo", "redo", "save"].includes(operation.name) && Object.keys(input).length) fail(`operation ${index} does not accept input`);
}

function validatePlan(plan) {
  if (plan.schemaVersion !== "1.0") fail("plan schemaVersion must be 1.0");
  if (plan.status !== "approved") fail("plan status must be approved");
  if (!/^[A-Za-z0-9._-]+$/.test(plan.runId ?? "")) fail("runId is invalid");
  if (typeof plan.intent !== "string" || !plan.intent.trim()) fail("intent is required");
  if (typeof plan.projectId !== "string" || !plan.projectId) fail("projectId is required");
  if (!Array.isArray(plan.inputs) || plan.inputs.length === 0) fail("inputs are required");
  for (const input of plan.inputs) {
    if (typeof input.mediaId !== "string" || !/^[a-f0-9]{64}$/.test(input.sha256 ?? "")) fail("each input needs mediaId and lowercase sha256");
  }
  if (!Array.isArray(plan.operations) || plan.operations.length === 0) fail("operations are required");
  plan.operations.forEach(validateOperation);
  if (!plan.approval || typeof plan.approval.approvedAt !== "string") fail("approval.approvedAt is required");
  return plan;
}

function validateRun(run, plan) {
  if (run.schemaVersion !== "1.0" || run.runId !== plan.runId) fail("operations file does not match the plan");
  if (run.reloadVerified !== true) fail("reloadVerified must be true");
  for (const field of ["beforeStateSha256", "afterStateSha256"]) if (!/^[a-f0-9]{64}$/.test(run[field] ?? "")) fail(`${field} is required`);
  if (!Array.isArray(run.steps) || run.steps.length !== plan.operations.length) fail("recorded steps do not match planned operations");
  run.steps.forEach((step, index) => {
    if (step.name !== plan.operations[index].name) fail(`step ${index} does not match the plan`);
    if (!isDeepStrictEqual(step.input ?? {}, plan.operations[index].input ?? {})) fail(`step ${index} input does not match the plan`);
    if (!new Set(["ok", "error"]).has(step.status)) fail(`step ${index} has invalid status`);
    if (step.status === "error" && typeof step.error !== "string") fail(`step ${index} needs an error message`);
  });
  return run;
}

function atomic(path, text) {
  mkdirSync(dirname(path), { recursive: true });
  const temporary = `${path}.${process.pid}.tmp`;
  writeFileSync(temporary, text);
  renameSync(temporary, path);
}

function copyArtifact(source, output, name) {
  const target = join(output, name);
  if (resolve(source) !== resolve(target)) copyFileSync(source, target);
  return { path: name, sha256: sha256(target) };
}

function receiptArtifact(root, name, artifact) {
  if (!artifact || typeof artifact.path !== "string" || !artifact.path || isAbsolute(artifact.path)) fail(`${name} has an invalid artifact path`);
  if (!/^[a-f0-9]{64}$/.test(artifact.sha256 ?? "")) fail(`${name} has an invalid artifact hash`);
  const lexical = resolve(root, artifact.path);
  const lexicalRelative = relative(root, lexical);
  if (!lexicalRelative || lexicalRelative === ".." || lexicalRelative.startsWith(`..${sep}`) || isAbsolute(lexicalRelative)) fail(`${name} artifact escapes the receipt directory`);
  let realRoot;
  let target;
  try {
    realRoot = realpathSync(root);
    target = realpathSync(lexical);
  } catch (error) {
    fail(`${name} artifact cannot be resolved: ${error.message}`);
  }
  const realRelative = relative(realRoot, target);
  if (!realRelative || realRelative === ".." || realRelative.startsWith(`..${sep}`) || isAbsolute(realRelative)) fail(`${name} artifact escapes the receipt directory`);
  return target;
}

function probe(path) {
  const result = spawnSync("ffprobe", ["-v", "error", "-show_streams", "-show_format", "-of", "json", path], { encoding: "utf8" });
  if (result.status !== 0) fail(`ffprobe failed: ${(result.stderr || result.stdout).trim()}`);
  return JSON.parse(result.stdout);
}

const esc = (value) => String(value).replace(/[&<>"']/g, (character) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[character]);
function render(receipt) {
  const steps = receipt.steps.map((step, index) => `<tr><td>${index + 1}</td><td>${esc(step.name)}</td><td>${esc(step.status)}</td><td>${esc(step.error ?? "—")}</td></tr>`).join("");
  const artifacts = Object.entries(receipt.artifacts).map(([name, item]) => `<li><strong>${esc(name)}</strong> · <code>${esc(item.sha256)}</code></li>`).join("");
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>TakeTrace · ${esc(receipt.runId)}</title><link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 64 64'%3E%3Crect width='64' height='64' rx='18' fill='%237c3aed'/%3E%3Cpath d='M18 20h28v8H36v20h-8V28H18z' fill='white'/%3E%3C/svg%3E"><style>
:root{color-scheme:light dark;--ink:#1d1d1f;--muted:#6e6e73;--paper:#f5f5f7;--surface:rgba(255,255,255,.72);--line:rgba(0,0,0,.09);--accent:#7c3aed;--ok:#08783f;--fail:#b42318;font:100%/1.55 system-ui,-apple-system,BlinkMacSystemFont,"SF Pro Text","PingFang SC",sans-serif;font-optical-sizing:auto}*{box-sizing:border-box}body{margin:0;min-width:320px;padding:clamp(1rem,4vw,3rem);color:var(--ink);background:radial-gradient(circle at 80% 0%,rgba(124,58,237,.13),transparent 30rem),var(--paper);-webkit-font-smoothing:antialiased}main{width:min(100%,58rem);margin:auto}header,section{padding:clamp(1.4rem,4vw,2.4rem);margin-bottom:1rem;background:var(--surface);border:1px solid var(--line);border-radius:1.5rem;box-shadow:0 24px 80px rgba(0,0,0,.09);backdrop-filter:blur(24px) saturate(160%);animation:materialize 420ms cubic-bezier(.16,1,.3,1) both}section{animation-delay:55ms}small{color:var(--muted);font-size:.75rem;font-weight:650;letter-spacing:.06em;text-transform:uppercase}h1{margin:.25em 0;font-size:clamp(2.35rem,7vw,4.75rem);line-height:1.02;letter-spacing:-.04em;text-wrap:balance}h2{margin:0 0 .65rem;font-size:clamp(1.35rem,3vw,2rem);line-height:1.1;letter-spacing:-.025em}.status{display:inline-flex;min-height:2rem;align-items:center;padding:.35rem .7rem;border-radius:999px;font-size:.8rem;font-weight:650}.ok{color:var(--ok);background:rgba(8,120,63,.1)}.failed{color:var(--fail);background:rgba(180,35,24,.1)}.table{overflow-x:auto}table{width:100%;border-collapse:collapse;font-size:.92rem}td,th{padding:.8rem .7rem .8rem 0;border-bottom:1px solid var(--line);text-align:left;vertical-align:top}th{color:var(--muted);font-size:.75rem;letter-spacing:.03em;text-transform:uppercase}code{font: .76rem ui-monospace,"SFMono-Regular",Menlo,monospace;word-break:break-all}@keyframes materialize{from{opacity:0;transform:translateY(10px) scale(.995)}to{opacity:1;transform:none}}@media(prefers-color-scheme:dark){:root{--ink:#f5f5f7;--muted:#a1a1a6;--paper:#000;--surface:rgba(34,34,36,.76);--line:rgba(255,255,255,.12);--ok:#5dd58c;--fail:#ff8a80}header,section{box-shadow:0 24px 80px rgba(0,0,0,.5)}}@media(prefers-reduced-motion:reduce){*{animation:none!important;transition-duration:.01ms!important}}@media(prefers-reduced-transparency:reduce){header,section{background:var(--paper);backdrop-filter:none}}@media(prefers-contrast:more){header,section{background:var(--paper);border-color:var(--ink);box-shadow:none}}@media(max-width:620px){body{padding:.75rem}header,section{border-radius:1.1rem}}
</style><body><main><header><small>TakeTrace · Edit receipt</small><h1>${esc(receipt.intent)}</h1><p><span class="status ${receipt.status === "completed" ? "ok" : "failed"}">${esc(receipt.status)} · ${esc(receipt.runId)}</span></p></header><section><h2>执行记录</h2><div class="table"><table><thead><tr><th>#</th><th>操作</th><th>状态</th><th>错误</th></tr></thead><tbody>${steps}</tbody></table></div></section><section><h2>验证</h2><p>重载验证：${receipt.reloadVerified ? "通过" : "未通过"}</p><p>导出：${esc(receipt.exportSummary)}</p><ul>${artifacts}</ul></section><section><h2>限制</h2><p>${esc(receipt.limitations.join("；") || "无额外声明")}</p></section></main></body></html>`;
}

function createReceipt(plan, run, artifacts, media) {
  const video = media.streams?.find(({ codec_type }) => codec_type === "video");
  if (!video) fail("export has no video stream");
  const exportProbe = { ...media, format: media.format ? { ...media.format } : media.format };
  if (exportProbe.format) delete exportProbe.format.filename;
  return {
    schemaVersion: "1.0", runId: plan.runId, intent: plan.intent, projectId: plan.projectId,
    status: run.steps.some(({ status }) => status === "error") ? "failed" : "completed",
    planSha256: artifacts.plan.sha256, reloadVerified: run.reloadVerified, steps: run.steps,
    reloadEvidence: { beforeStateSha256: run.beforeStateSha256, afterStateSha256: run.afterStateSha256 },
    inputs: plan.inputs.map((input, index) => ({ mediaId: input.mediaId, artifact: `input${index + 1}`, sha256: input.sha256 })),
    artifacts, exportSummary: `${video.codec_name}, ${video.width}×${video.height}, ${media.format?.duration ?? "unknown"}s`,
    exportProbe, limitations: Array.isArray(plan.limitations) ? plan.limitations : [],
  };
}

function build(values) {
  for (const key of ["plan", "before", "after", "operations", "export", "out"]) if (!values[key]) fail(`--${key} is required`);
  const plan = validatePlan(readJson(values.plan));
  const run = validateRun(readJson(values.operations), plan);
  const before = readJson(values.before);
  const after = readJson(values.after);
  if (before?.project?.id !== plan.projectId || after?.project?.id !== plan.projectId) fail("state projectId does not match the plan");
  const output = resolve(values.out);
  mkdirSync(output, { recursive: true });
  const sources = values.input ?? [];
  if (sources.length !== plan.inputs.length) fail(`--input must be supplied once for each of the ${plan.inputs.length} plan inputs`);
  const inputArtifacts = {};
  sources.forEach((source, index) => {
    if (sha256(source) !== plan.inputs[index].sha256) fail(`input ${index} hash does not match the plan`);
    inputArtifacts[`input${index + 1}`] = copyArtifact(source, output, `input-${String(index + 1).padStart(2, "0")}${extname(source) || ".bin"}`);
  });
  const exportName = `export${basename(values.export).includes(".") ? basename(values.export).slice(basename(values.export).lastIndexOf(".")) : ".mp4"}`;
  const artifacts = {
    plan: copyArtifact(values.plan, output, "edit-plan.json"),
    before: copyArtifact(values.before, output, "before-state.json"),
    after: copyArtifact(values.after, output, "after-state.json"),
    operations: copyArtifact(values.operations, output, "operations.json"),
    export: copyArtifact(values.export, output, exportName),
    ...inputArtifacts,
  };
  if (run.beforeStateSha256 !== artifacts.before.sha256 || run.afterStateSha256 !== artifacts.after.sha256) fail("reload state hashes do not match the recorded artifacts");
  const media = probe(join(output, exportName));
  const receipt = createReceipt(plan, run, artifacts, media);
  atomic(join(output, "edit-receipt.json"), `${JSON.stringify(receipt, null, 2)}\n`);
  atomic(join(output, "edit-receipt.html"), render(receipt));
  console.log(`RECEIPT ${receipt.status}: ${join(output, "edit-receipt.html")}`);
}

function verify(path) {
  const receipt = readJson(path);
  const root = dirname(resolve(path));
  if (receipt.schemaVersion !== "1.0" || typeof receipt.artifacts !== "object" || receipt.artifacts === null) fail("receipt schema is invalid");
  for (const required of ["plan", "before", "after", "operations", "export"]) if (!receipt.artifacts[required]) fail(`receipt is missing ${required}`);
  for (const [name, artifact] of Object.entries(receipt.artifacts ?? {})) {
    const actual = sha256(receiptArtifact(root, name, artifact));
    if (actual !== artifact.sha256) fail(`${name} hash mismatch`);
  }
  const plan = validatePlan(readJson(receiptArtifact(root, "plan", receipt.artifacts.plan)));
  const run = validateRun(readJson(receiptArtifact(root, "operations", receipt.artifacts.operations)), plan);
  const before = readJson(receiptArtifact(root, "before", receipt.artifacts.before));
  const after = readJson(receiptArtifact(root, "after", receipt.artifacts.after));
  if (before?.project?.id !== plan.projectId || after?.project?.id !== plan.projectId) fail("state projectId does not match the plan");
  if (run.beforeStateSha256 !== receipt.artifacts.before.sha256 || run.afterStateSha256 !== receipt.artifacts.after.sha256) fail("reload state hashes do not match the recorded artifacts");
  const expectedKeys = new Set(["plan", "before", "after", "operations", "export", ...plan.inputs.map((_, index) => `input${index + 1}`)]);
  if (Object.keys(receipt.artifacts).length !== expectedKeys.size || Object.keys(receipt.artifacts).some((key) => !expectedKeys.has(key))) fail("receipt artifact set is invalid");
  plan.inputs.forEach((input, index) => {
    const artifact = receipt.artifacts[`input${index + 1}`];
    if (!artifact || artifact.sha256 !== input.sha256) fail(`input ${index} is not bound to the plan`);
  });
  const media = probe(receiptArtifact(root, "export", receipt.artifacts.export));
  const expected = createReceipt(plan, run, receipt.artifacts, media);
  for (const key of new Set([...Object.keys(receipt), ...Object.keys(expected)])) {
    if (!isDeepStrictEqual(receipt[key], expected[key])) fail(`receipt field does not match the verified artifacts: ${key}`);
  }
  const htmlPath = join(root, "edit-receipt.html");
  if (readFileSync(htmlPath, "utf8") !== render(expected)) fail("receipt HTML does not match the verified receipt");
  console.log(`VERIFIED ${receipt.runId}: ${receipt.status}`);
}

try {
  const command = process.argv[2];
  if (command === "validate") {
    const path = process.argv[3];
    if (!path) fail("usage: receipt.mjs validate edit-plan.json");
    const plan = validatePlan(readJson(path));
    console.log(`APPROVED ${plan.runId}: ${plan.operations.length} operations`);
  } else if (command === "build") {
    const { values } = parseArgs({ args: process.argv.slice(3), options: { ...Object.fromEntries(["plan", "before", "after", "operations", "export", "out"].map((name) => [name, { type: "string" }])), input: { type: "string", multiple: true } } });
    build(values);
  } else if (command === "verify") {
    if (!process.argv[3]) fail("usage: receipt.mjs verify edit-receipt.json");
    verify(process.argv[3]);
  } else fail("usage: receipt.mjs {validate|build|verify}");
} catch (error) {
  console.error(`ERROR ${error.message}`);
  process.exitCode = 1;
}
