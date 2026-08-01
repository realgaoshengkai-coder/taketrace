import type { EditorCore } from "@/core";

type SaveManagerOptions = {
	debounceMs?: number;
};

export class SaveManager {
	private debounceMs: number;
	private isPaused = false;
	private isSaving = false;
	private hasPendingSave = false;
	private activeSave: Promise<void> | null = null;
	private saveTimer: ReturnType<typeof setTimeout> | null = null;
	private unsubscribeHandlers: Array<() => void> = [];

	constructor({
		editor,
		debounceMs = 800,
	}: {
		editor: EditorCore;
	} & SaveManagerOptions) {
		this.editor = editor;
		this.debounceMs = debounceMs;
	}

	private editor: EditorCore;

	start(): void {
		if (this.unsubscribeHandlers.length > 0) return;

		this.unsubscribeHandlers = [
			this.editor.scenes.subscribe(() => {
				this.markDirty();
			}),
			this.editor.timeline.subscribe(() => {
				this.markDirty();
			}),
		];
	}

	stop(): void {
		for (const unsubscribe of this.unsubscribeHandlers) {
			unsubscribe();
		}
		this.unsubscribeHandlers = [];
		this.clearTimer();
	}

	pause(): void {
		this.isPaused = true;
	}

	resume(): void {
		this.isPaused = false;
		if (this.hasPendingSave) {
			this.queueSave();
		}
	}

	reset(): void {
		this.hasPendingSave = false;
		this.clearTimer();
	}

	markDirty({ force = false }: { force?: boolean } = {}): void {
		if (this.isPaused && !force) return;
		this.hasPendingSave = true;
		this.queueSave();
	}

	async flush(): Promise<void> {
		if (!this.editor.project.getActiveOrNull()) return;
		if (this.editor.project.getIsLoading()) {
			throw new Error("Cannot save while the project is loading");
		}
		if (this.editor.project.getMigrationState().isMigrating) {
			throw new Error("Cannot save while the project is migrating");
		}

		this.hasPendingSave = true;
		while (this.hasPendingSave || this.activeSave) {
			const madeProgress = await this.saveNow();
			if (!madeProgress && !this.activeSave) {
				throw new Error("The project could not be saved in its current state");
			}
		}
	}

	getIsDirty(): boolean {
		return this.hasPendingSave || this.isSaving;
	}

	private queueSave(): void {
		if (this.isSaving) return;
		if (this.saveTimer) {
			clearTimeout(this.saveTimer);
		}
		this.saveTimer = setTimeout(() => {
			void this.saveNow().catch((error) => {
				console.error("Background project save failed:", error);
			});
		}, this.debounceMs);
	}

	private async saveNow(): Promise<boolean> {
		if (this.activeSave) {
			await this.activeSave;
			return true;
		}
		if (!this.hasPendingSave) return false;

		const activeProject = this.editor.project.getActiveOrNull();
		if (!activeProject) return false;
		if (this.editor.project.getIsLoading()) return false;
		if (this.editor.project.getMigrationState().isMigrating) return false;

		this.isSaving = true;
		this.hasPendingSave = false;
		this.clearTimer();
		this.activeSave = this.editor.project.saveCurrentProject();
		let didSave = false;

		try {
			await this.activeSave;
			didSave = true;
			return true;
		} catch (error) {
			this.hasPendingSave = true;
			throw error;
		} finally {
			this.activeSave = null;
			this.isSaving = false;
			if (didSave && this.hasPendingSave) {
				this.queueSave();
			}
		}
	}

	private clearTimer(): void {
		if (!this.saveTimer) return;
		clearTimeout(this.saveTimer);
		this.saveTimer = null;
	}
}
