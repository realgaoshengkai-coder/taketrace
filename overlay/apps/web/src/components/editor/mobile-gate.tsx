"use client";

import { useEffect, useState } from "react";
import { Button } from "../ui/button";
import { HugeiconsIcon } from "@hugeicons/react";
import { ArrowLeft01Icon } from "@hugeicons/core-free-icons";
import { useRouter } from "next/navigation";

const STORAGE_KEY = "taketrace-mobile-acknowledged";

interface MobileGateProps {
	children: React.ReactNode;
}

export function MobileGate({ children }: MobileGateProps) {
	const router = useRouter();
	const [show, setShow] = useState<boolean | null>(null);

	useEffect(() => {
		const frame = requestAnimationFrame(() => {
			const isMobile = window.innerWidth < 1024;
			const acknowledged = localStorage.getItem(STORAGE_KEY) === "true";
			setShow(isMobile && !acknowledged);
		});
		return () => cancelAnimationFrame(frame);
	}, []);

	if (show === null) return null;
	if (!show) return <>{children}</>;

	const handleContinue = () => {
		localStorage.setItem(STORAGE_KEY, "true");
		setShow(false);
	};

	return (
		<div className="bg-background relative flex h-screen w-screen flex-col overflow-hidden">
			<Button
				variant="text"
				className="absolute top-6 left-6 flex items-center gap-1 text-muted-foreground"
				onClick={() => router.back()}
			>
				<HugeiconsIcon icon={ArrowLeft01Icon} className="size-4" />
				<span className="text-sm">Go back</span>
			</Button>

			<div className="flex flex-1 flex-col justify-center gap-5 px-7">
				<div className="flex flex-col gap-3">
					<h1 className="text-foreground text-3xl font-bold tracking-tight">
						Desktop workspace
					</h1>
					<p className="text-muted-foreground text-sm leading-relaxed">
						TakeTrace currently needs a desktop-sized timeline. You can inspect
						it here, but editing is most reliable on a desktop browser.
					</p>
				</div>
				<Button onClick={handleContinue} className="w-fit">
					Take a look anyway
				</Button>
			</div>
		</div>
	);
}
