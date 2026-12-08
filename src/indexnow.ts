// IndexNow: tell Bing (and the other IndexNow engines) the moment a post goes
// live or changes, instead of waiting for the next sitemap crawl.
//
// The key file is served by the main site at
// https://nicecatalogs.com/e3af5e65159644b99519db8f38baa263.txt (it lives in
// the nice-cat repo's public/ folder). The blog is on the same host, so the
// same key covers /blog/* URLs. The main site submits its own pages after each
// deploy with scripts/indexnow-submit.mjs in that repo.

const SITE_ORIGIN = "https://nicecatalogs.com";
const INDEXNOW_KEY = "e3af5e65159644b99519db8f38baa263";
const INDEXNOW_ENDPOINT = "https://api.indexnow.org/indexnow";

// Where each collection's entries are served. Must match src/pages/ and
// src/pages/sitemap.xml.ts.
const COLLECTION_PATHS: Record<string, string> = {
	posts: "/blog/posts/",
	pages: "/blog/pages/",
};

// POST /blog/_emdash/api/content/{collection}/{id}/publish
//
// Posts and pages keep revisions, so editing a live post only saves a draft
// and the reader sees nothing new until Publish. That makes Publish the one
// moment a page is created or updated, for first publishes and edits alike.
// EmDash runs no plugin hook on publish (content:afterSave fires on draft
// saves, not here), which is why this is watched from middleware.
export const PUBLISH_RE = /^(?:\/blog)?\/_emdash\/api\/content\/([^/]+)\/[^/]+\/publish\/?$/;

/**
 * Reads the publish response and returns the public URLs that just changed:
 * the entry itself, plus the blog home and post list when a post is published,
 * since both list the newest posts.
 */
export async function urlsForPublish(response: Response, collection: string): Promise<string[]> {
	const basePath = COLLECTION_PATHS[collection];
	if (!basePath) return [];

	let item: { slug?: unknown; status?: unknown } | undefined;
	try {
		const body = (await response.json()) as { data?: { item?: typeof item } };
		item = body?.data?.item;
	} catch {
		return [];
	}
	if (!item || item.status !== "published" || typeof item.slug !== "string" || !item.slug) return [];

	const urls = [`${SITE_ORIGIN}${basePath}${encodeURIComponent(item.slug)}`];
	if (collection === "posts") urls.push(`${SITE_ORIGIN}/blog`, `${SITE_ORIGIN}/blog/posts`);
	return urls;
}

/** Submits URLs to IndexNow. Never throws: a failed ping must not fail a publish. */
export async function submitToIndexNow(urls: string[]): Promise<void> {
	if (urls.length === 0) return;
	try {
		const res = await fetch(INDEXNOW_ENDPOINT, {
			method: "POST",
			headers: { "content-type": "application/json; charset=utf-8" },
			body: JSON.stringify({
				host: new URL(SITE_ORIGIN).host,
				key: INDEXNOW_KEY,
				keyLocation: `${SITE_ORIGIN}/${INDEXNOW_KEY}.txt`,
				urlList: urls,
			}),
			signal: AbortSignal.timeout(10_000),
		});
		// 200 and 202 both mean accepted (202: key not yet verified).
		if (res.ok) console.log(`IndexNow: submitted ${urls.length} URL(s), HTTP ${res.status}`, urls);
		else console.error(`IndexNow: HTTP ${res.status}`, await res.text().catch(() => ""), urls);
	} catch (err) {
		console.error("IndexNow: request failed", err, urls);
	}
}
