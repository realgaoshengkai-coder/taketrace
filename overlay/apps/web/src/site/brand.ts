export const SITE_URL =
	process.env.NEXT_PUBLIC_SITE_URL ?? "http://127.0.0.1:3000";

export const SITE_INFO = {
	title: "TakeTrace",
	description:
		"Edit by intent. Keep every cut reversible, local, and verifiable.",
	url: SITE_URL,
	openGraphImage: "/open-graph/default.jpg",
	twitterImage: "/open-graph/default.jpg",
	favicon: "/favicon.ico",
};

export const DEFAULT_LOGO_URL = "/logos/taketrace.svg";
