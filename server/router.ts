/** Minimal path router for the single /api/* Netlify Function. */
import { HttpError, json } from "./http.js";

export type Params = Record<string, string>;
export type Handler = (req: Request, params: Params, url: URL) => Promise<Response> | Response;
type Route = { method: string; parts: string[]; handler: Handler };

export class Router {
  private routes: Route[] = [];

  add(method: string, path: string, handler: Handler) {
    this.routes.push({ method, parts: path.split("/").filter(Boolean), handler });
    return this;
  }

  async handle(req: Request): Promise<Response> {
    const url = new URL(req.url);
    const segs = url.pathname.replace(/\/+$/, "").split("/").filter(Boolean);
    let pathMatched = false;
    try {
      for (const r of this.routes) {
        if (r.parts.length !== segs.length) continue;
        const params: Params = {};
        const ok = r.parts.every((p, i) => {
          if (p.startsWith(":")) {
            params[p.slice(1)] = decodeURIComponent(segs[i]);
            return true;
          }
          return p === segs[i];
        });
        if (!ok) continue;
        pathMatched = true;
        if (r.method !== req.method) continue;
        return await r.handler(req, params, url);
      }
      return json({ error: pathMatched ? "Method not allowed." : "Not found." }, pathMatched ? 405 : 404);
    } catch (err) {
      if (err instanceof HttpError) return json({ error: err.message }, err.status);
      console.error("API error", err);
      return json({ error: "Something went wrong on our side. Please try again." }, 500);
    }
  }
}
