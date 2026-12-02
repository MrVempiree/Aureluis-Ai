import express, { type Express } from "express";
import pinoHttp from "pino-http";
import router from "./routes";
import { logger } from "./lib/logger";

const app: Express = express();

// NOTE: no CORS middleware is mounted on purpose. The bot talks to Telegram
// via long polling (no webhooks), and the only HTTP route is GET /api/healthz,
// which is consumed same-origin (the generated client uses base URL "/api")
// or by uptime monitors — no browser on another origin needs access. An
// open cors() here would let any website read the API from a visitor's
// browser for no benefit. If a cross-origin client is ever needed, add an
// explicit allowlist (origin + methods) instead of the default.

app.use(
  pinoHttp({
    logger,
    serializers: {
      req(req) {
        return {
          id: req.id,
          method: req.method,
          url: req.url?.split("?")[0],
        };
      },
      res(res) {
        return {
          statusCode: res.statusCode,
        };
      },
    },
  }),
);
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

app.use("/api", router);

export default app;
