/* Cross-Origin Isolation Service Worker for hosts that strip COOP/COEP headers */

self.addEventListener("install", () => {
    self.skipWaiting();
});

self.addEventListener("activate", (event) => {
    event.waitUntil(self.clients.claim());
});

self.addEventListener("fetch", (event) => {
    const req = event.request;
    if (req.method !== "GET") return;
    if (req.cache === "only-if-cached" && req.mode !== "same-origin") return;

    const url = new URL(req.url);
    if (url.origin !== self.location.origin) return;
    if (url.pathname.includes("/api/")) return;

    event.respondWith(
        fetch(req).then((response) => {
            if (response.status === 0 || response.type === "opaqueredirect") {
                return response;
            }
            const headers = new Headers(response.headers);
            headers.set("Cross-Origin-Opener-Policy", "same-origin");
            headers.set("Cross-Origin-Embedder-Policy", "credentialless");
            return new Response(response.body, {
                status: response.status,
                statusText: response.statusText,
                headers
            });
        })
    );
});
