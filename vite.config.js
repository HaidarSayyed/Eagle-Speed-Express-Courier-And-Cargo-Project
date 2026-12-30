import { handle } from "./worker.js";
import { fixture } from "./fixture.js";
export default {
  resolve: {
    conditions: [
      "onnxruntime-web-use-extern-wasm",
      "module",
      "browser",
      "development|production",
    ],
  },
  plugins: [
    {
      name: "local-operations",
      configureServer(server) {
        server.middlewares.use(async (req, res, next) => {
          if (!req.url.startsWith("/api/")) return next();
          let body = "";
          for await (const part of req) body += part;
          const response = await handle(
            new Request("http://localhost" + req.url, {
              headers: req.headers,
              method: req.method,
              body: body || undefined,
            }),
            fixture,
            true,
          );
          res.writeHead(response.status, Object.fromEntries(response.headers));
          res.end(await response.text());
        });
      },
    },
  ],
};
