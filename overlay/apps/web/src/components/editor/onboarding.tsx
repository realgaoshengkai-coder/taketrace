"use client";

import { ArrowRightIcon } from "lucide-react";
import { useLocalStorage } from "@/services/storage/use-local-storage";
import { Button } from "../ui/button";
import {
	Dialog,
	DialogBody,
	DialogContent,
	DialogDescription,
	DialogTitle,
} from "../ui/dialog";

export function Onboarding() {
	const [hasSeenOnboarding, setHasSeenOnboarding] = useLocalStorage({
		key: "hasSeenTakeTraceOnboarding",
		defaultValue: false,
	});

	const handleClose = () => {
		setHasSeenOnboarding({ value: true });
	};

	return (
		<Dialog open={!hasSeenOnboarding} onOpenChange={handleClose}>
			<DialogContent className="sm:max-w-[440px]">
				<DialogTitle>Welcome to TakeTrace</DialogTitle>
				<DialogBody>
					<div className="space-y-5">
						<div className="space-y-3">
							<DialogDescription>
								Edit by intent. Your media stays local, timeline changes remain
								undoable, and finished exports are verified before delivery.
							</DialogDescription>
							<div className="grid gap-2 text-sm">
								<p>
									<span className="font-medium">Plan</span>{" "}
									<span className="text-muted-foreground">
										— agree on the cut before complex changes.
									</span>
								</p>
								<p>
									<span className="font-medium">Trace</span>{" "}
									<span className="text-muted-foreground">
										— every edit enters the real undo/redo history.
									</span>
								</p>
								<p>
									<span className="font-medium">Verify</span>{" "}
									<span className="text-muted-foreground">
										— reload, preview, export, then inspect the output.
									</span>
								</p>
							</div>
						</div>
						<Button onClick={handleClose} className="w-full">
							Start editing
							<ArrowRightIcon className="size-4" />
						</Button>
					</div>
				</DialogBody>
			</DialogContent>
		</Dialog>
	);
}
