"use client";

import { useEffect } from "react";
import { useEditor } from "@/editor/use-editor";
import { buildElementFromMedia } from "@/timeline/element-utils";
import type { TimelineElement, TimelineTrack } from "@/timeline";
import { mediaTimeFromSeconds, mediaTimeToSeconds } from "@/wasm";

type ElementRef = { trackId: string; elementId: string };

function serializeElement(element: TimelineElement) {
	const serializable = { ...element } as Record<string, unknown>;
	delete serializable.buffer;
	return {
		...serializable,
		id: element.id,
		startSeconds: mediaTimeToSeconds({ time: element.startTime }),
		durationSeconds: mediaTimeToSeconds({ time: element.duration }),
		trimStartSeconds: mediaTimeToSeconds({ time: element.trimStart }),
		trimEndSeconds: mediaTimeToSeconds({ time: element.trimEnd }),
	};
}

function serializeTrack(track: TimelineTrack) {
	return {
		...track,
		elements: (track.elements as TimelineElement[]).map(serializeElement),
	};
}

function getAllTracks({
	overlay,
	main,
	audio,
}: {
	overlay: TimelineTrack[];
	main: TimelineTrack;
	audio: TimelineTrack[];
}) {
	return [...overlay, main, ...audio];
}

function requireNonNegativeSeconds({
	value,
	name,
}: {
	value: number;
	name: string;
}) {
	if (!Number.isFinite(value) || value < 0) {
		throw new RangeError(
			`${name} must be a finite number greater than or equal to 0`,
		);
	}
}

export function TakeTraceBridge() {
	const editor = useEditor();

	useEffect(() => {
		if (!["127.0.0.1", "localhost"].includes(window.location.hostname)) return;

		const getState = () => {
			const project = editor.project.getActiveOrNull();
			const scene = editor.scenes.getActiveSceneOrNull();
			return {
				project: project
					? {
							id: project.metadata.id,
							name: project.metadata.name,
							version: project.version,
							settings: project.settings,
						}
					: null,
				media: editor.media
					.getAssets()
					.map(
						({ file, url: _url, thumbnailUrl: _thumbnailUrl, ...asset }) => ({
							...asset,
							fileSize: file.size,
							fileType: file.type,
						}),
					),
				scene: scene
					? {
							id: scene.id,
							name: scene.name,
							tracks: {
								overlay: scene.tracks.overlay.map(serializeTrack),
								main: serializeTrack(scene.tracks.main),
								audio: scene.tracks.audio.map(serializeTrack),
							},
						}
					: null,
				canUndo: editor.command.canUndo(),
				canRedo: editor.command.canRedo(),
			};
		};

		const api = {
			version: 2,
			getState,
			async addMediaToTimeline({
				mediaId,
				startSeconds = 0,
			}: {
				mediaId: string;
				startSeconds?: number;
			}) {
				requireNonNegativeSeconds({
					value: startSeconds,
					name: "startSeconds",
				});
				const asset = editor.media.getAssets().find(({ id }) => id === mediaId);
				if (!asset) throw new Error(`Media not found: ${mediaId}`);

				const startTime = mediaTimeFromSeconds({ seconds: startSeconds });
				const duration = mediaTimeFromSeconds({ seconds: asset.duration ?? 5 });
				const beforeIds = new Set(
					getAllTracks(editor.scenes.getActiveScene().tracks).flatMap((track) =>
						track.elements.map(({ id }) => id),
					),
				);
				const element = buildElementFromMedia({
					mediaId: asset.id,
					mediaType: asset.type,
					name: asset.name,
					duration,
					startTime,
				});
				editor.timeline.insertElement({ element, placement: { mode: "auto" } });

				for (const track of getAllTracks(
					editor.scenes.getActiveScene().tracks,
				)) {
					const inserted = track.elements.find(
						({ id }) => !beforeIds.has(id as string),
					);
					if (!inserted) continue;
					const result = {
						trackId: track.id,
						element: serializeElement(inserted),
					};
					await editor.save.flush();
					return result;
				}
				throw new Error("The media element was not inserted");
			},
			async split({
				elements,
				atSeconds,
			}: {
				elements: ElementRef[];
				atSeconds: number;
			}) {
				requireNonNegativeSeconds({ value: atSeconds, name: "atSeconds" });
				const result = editor.timeline.splitElements({
					elements,
					splitTime: mediaTimeFromSeconds({ seconds: atSeconds }),
				});
				await editor.save.flush();
				return { rightSideElements: result, state: getState() };
			},
			async remove({ elements }: { elements: ElementRef[] }) {
				editor.timeline.deleteElements({ elements });
				await editor.save.flush();
				return getState();
			},
			async undo() {
				editor.command.undo();
				await editor.save.flush();
				return getState();
			},
			async redo() {
				editor.command.redo();
				await editor.save.flush();
				return getState();
			},
			async save() {
				await editor.save.flush();
				return getState();
			},
		};

		Object.assign(window, {
			__TAKETRACE__: api,
			__TAKETRACE_EDITOR__: editor,
		});

		return () => {
			delete window.__TAKETRACE__;
			delete window.__TAKETRACE_EDITOR__;
		};
	}, [editor]);

	return null;
}

declare global {
	interface Window {
		__TAKETRACE__?: {
			version: number;
			getState: () => unknown;
			addMediaToTimeline: (input: {
				mediaId: string;
				startSeconds?: number;
			}) => Promise<unknown>;
			split: (input: {
				elements: ElementRef[];
				atSeconds: number;
			}) => Promise<unknown>;
			remove: (input: { elements: ElementRef[] }) => Promise<unknown>;
			undo: () => Promise<unknown>;
			redo: () => Promise<unknown>;
			save: () => Promise<unknown>;
		};
		__TAKETRACE_EDITOR__?: unknown;
	}
}
