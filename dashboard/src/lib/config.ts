// The dashboard itself stays a static site (public/data/*.json) — this is
// only used for live queries: the API reference, the marketplace playground
// and the copilot dock.
//
// In dev, astro.config.mjs proxies /api/* to the FastAPI service on
// localhost:8000, so the browser only ever talks to one origin
// (localhost:4321) — no second port to remember, no CORS.
//
// In production there is no dev proxy. Set PUBLIC_API_BASE_URL at build time
// (e.g. "https://opendataviz-api.onrender.com"); otherwise we fall back to the
// deployed API instead of a dead "/api" path.
const PRODUCTION_API_ORIGIN = "https://opendataviz-api.onrender.com";

export const API_BASE_URL =
  import.meta.env.PUBLIC_API_BASE_URL ||
  (import.meta.env.DEV ? "/api" : PRODUCTION_API_ORIGIN);

// Documentation ships with the static site so the contract stays reachable
// even when the free API instance is asleep (Render suspends it after 15 min).
// `/openapi.json` is the OpenAPI 3.1 document served by this site.
export const API_REFERENCE_URL = "/api-reference/";
export const API_DOCS_URL = "/api-docs/";
export const API_SCHEMA_URL = "/openapi.json";
