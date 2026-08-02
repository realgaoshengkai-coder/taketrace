# TakeTrace portfolio notes

## 60 seconds

AI video editors make execution cheap, but they also make changes harder to inspect. I built TakeTrace so Codex can translate one editing request into an allowlisted plan, ask for approval, drive a real local timeline, and leave a portable receipt that binds the source, operations, before/after state and exported video. I reused a pinned OpenCut Classic editor rather than building another timeline, removed external model and telemetry paths from the local profile, and kept Codex as the only Agent. The current proof is local and deterministic; it does not claim production users or editing-quality gains.

## 3 minutes

1. **Problem:** a natural-language edit can change media without giving the operator a trustworthy preview or replay trail.
2. **Insight:** the durable product is not another chat box; it is an approval boundary and a receipt around the real editor state.
3. **Solution:** Codex produces an allowlisted `edit-plan.json`, operates the localhost bridge, then TakeTrace binds input hashes, operations, state snapshots, export metadata and a browser-readable receipt.
4. **Implementation:** the repository preserves a pinned upstream editor snapshot and applies a narrow local overlay instead of forking the timeline model or renderer.
5. **Validation:** plan and receipt validators reject changed source files, operations, outputs or receipt artifacts; the real local editor screenshot uses generated test media.
6. **Iteration:** the next meaningful proof is one rights-cleared source video run reviewed by another person, not more synthetic edit templates.

## Deep-dive questions

### Why not build the editor from scratch?
The existing editor already owns timeline state, storage and export. Replacing it would create two sources of truth and spend effort on infrastructure rather than the approval and traceability problem.

### What does Codex decide?
Codex interprets the request and proposes operations. The user approves the plan; the editor executes only supported commands; the receipt records what actually happened.

### What is currently proven?
The local deployment, command bridge, plan/receipt validation, product screenshot and production build are reproducible from the repository. Real-user value and editing-quality uplift remain unclaimed.

### What failed or changed?
A second LLM director and a second timeline abstraction were removed because they duplicated Codex and introduced lossy state mapping. The product became smaller and more inspectable.

### What would you build next?
A bounded rights-cleared edit run, a reviewer task, and one usability iteration on plan approval and receipt replay.
