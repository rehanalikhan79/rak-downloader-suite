// Cloudflare Pages advanced-mode worker: serves the static site and proxies
// same-origin /api/* requests to the deployed backend, so every visitor's
// browser reaches the backend without any per-browser settings.
//
// Set the BACKEND_ORIGIN environment variable in the Pages project, or
// replace FALLBACK_BACKEND_ORIGIN below with the deployed backend origin.
const FALLBACK_BACKEND_ORIGIN = "";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname.startsWith("/api/")) {
      const origin = String(env.BACKEND_ORIGIN || FALLBACK_BACKEND_ORIGIN || "").replace(/\/+$/, "");
      if (!origin) {
        return Response.json(
          { detail: "Backend is not connected yet. Please try again later." },
          { status: 503 }
        );
      }
      const target = `${origin}${url.pathname}${url.search}`;
      const proxied = new Request(target, request);
      proxied.headers.set("x-forwarded-host", url.host);
      return fetch(proxied);
    }

    return env.ASSETS.fetch(request);
  },
};
