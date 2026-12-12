/**
 * Ibrahim Connect API — single entry point for /api/*.
 * Route handlers live in /server/routes; this file only wires them together.
 */
import type { Config } from "@netlify/functions";
import { Router } from "../../server/router.js";
import { registerCustomerRoutes } from "../../server/routes/customer.js";
import { registerAdminRoutes } from "../../server/routes/admin.js";

let router: Router | null = null;

export default async (req: Request) => {
  if (!router) {
    router = new Router();
    registerCustomerRoutes(router);
    registerAdminRoutes(router);
  }
  return router.handle(req);
};

export const config: Config = {
  path: "/api/*",
};
