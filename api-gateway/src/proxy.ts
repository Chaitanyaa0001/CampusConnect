import type { IncomingMessage, ServerResponse } from "node:http";
import type { Socket } from "node:net";
import { createProxyMiddleware } from "http-proxy-middleware";
import { matches, routes } from "./routes.js";
import type { Route } from "./routes.js";
import { sendJson } from "./respond.js";

const isHttpResponse = (res: ServerResponse | Socket): res is ServerResponse =>
  typeof (res as ServerResponse).writeHead === "function";

const createProxy = (route: Route) =>
  createProxyMiddleware<IncomingMessage, ServerResponse>({
    target: route.target,
    changeOrigin: true,
    xfwd: true, // X-Forwarded-For/-Proto/-Host: the services run with "trust proxy" and rate-limit by client IP
    pathFilter: (pathname) => matches(route, pathname),
    // `ws` is NOT set here: upgrades are routed by hand in server.ts, so a socket can only ever
    // reach a route that has ws: true.
    on: {
      // The service is down or still starting: answer with JSON instead of hanging or crashing.
      error: (err, req, res) => {
        if (!isHttpResponse(res)) {
          // a WebSocket: the usual cause is simply one side closing the connection
          console.warn(`[gateway] ${route.name} socket closed: ${err.message}`);
          res.destroy();
          return;
        }
        console.error(`[gateway] ${route.name} (${route.target}) unreachable: ${err.message}`);
        if (res.headersSent) {
          res.destroy();
          return;
        }
        sendJson(req, res, 502, { success: false, message: `${route.name} service is unavailable` });
      },
    },
  });

export const proxies = routes.map((route) => ({ route, proxy: createProxy(route) }));
