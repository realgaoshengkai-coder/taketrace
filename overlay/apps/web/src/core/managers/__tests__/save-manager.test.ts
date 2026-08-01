import { describe, expect, test } from "bun:test";
import { SaveManager } from "../save-manager";

/* eslint-disable @typescript-eslint/no-unsafe-type-assertion -- the manager only needs this narrow EditorCore test double */

function deferred() {
	let resolve!: () => void;
	let reject!: (error: unknown) => void;
	const promise = new Promise<void>((resolvePromise, rejectPromise) => {
		resolve = resolvePromise;
		reject = rejectPromise;
	});
	return { promise, resolve, reject };
}

function createEditor({
	saveCurrentProject,
}: {
	saveCurrentProject: () => Promise<void>;
}) {
	return {
		scenes: { subscribe: () => () => undefined },
		timeline: { subscribe: () => () => undefined },
		project: {
			getActiveOrNull: () => ({ metadata: { id: "project" } }),
			getIsLoading: () => false,
			getMigrationState: () => ({ isMigrating: false }),
			saveCurrentProject,
		},
	};
}

describe("SaveManager", () => {
	test("flush waits for an in-flight save and persists the pending state", async () => {
		const firstSave = deferred();
		let calls = 0;
		const editor = createEditor({
			saveCurrentProject: async () => {
				calls += 1;
				if (calls === 1) await firstSave.promise;
			},
		});
		const manager = new SaveManager({
			editor: editor as never,
			debounceMs: 60_000,
		});

		const firstFlush = manager.flush();
		expect(calls).toBe(1);

		let secondResolved = false;
		const secondFlush = manager.flush().then(() => {
			secondResolved = true;
		});
		await Promise.resolve();
		expect(secondResolved).toBe(false);
		expect(calls).toBe(1);

		firstSave.resolve();
		await Promise.all([firstFlush, secondFlush]);

		expect(calls).toBe(2);
		expect(secondResolved).toBe(true);
		expect(manager.getIsDirty()).toBe(false);
	});

	test("flush rejects and remains dirty when storage fails", async () => {
		const failure = new Error("storage unavailable");
		const editor = createEditor({
			saveCurrentProject: async () => {
				throw failure;
			},
		});
		const manager = new SaveManager({ editor: editor as never });

		await expect(manager.flush()).rejects.toThrow("storage unavailable");
		expect(manager.getIsDirty()).toBe(true);

		manager.reset();
		expect(manager.getIsDirty()).toBe(false);
	});
});
