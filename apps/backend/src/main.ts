import "reflect-metadata";
import { NestFactory } from "@nestjs/core";
import { SwaggerModule } from "@nestjs/swagger";
import type { Request, Response } from "express";
import { ZodValidationPipe } from "nestjs-zod";
import { AppModule } from "./app.module";
import { defaultNoStore } from "./common/cache-control";
import { assertProductionSecrets } from "./common/production-secrets";
import { buildFullDocument, buildPublicDocument, PUBLIC_SPEC_PATH } from "./openapi/public-openapi";

async function bootstrap() {
  assertProductionSecrets();

  // `rawBody: true` makes `req.rawBody` available — required by the billing
  // webhook handlers (blueprint §5) to verify Stripe/GoPay signatures
  // against the exact bytes received, not the parsed-then-reserialized JSON
  // body (signature verification fails against a reserialized body).
  const app = await NestFactory.create(AppModule, { rawBody: true });

  // Feature controllers declare paths already prefixed with `v1/...`
  // (e.g. `v1/invoices`), so the effective route is `/api/v1/invoices`,
  // matching the exact paths `apps/ai-service` already calls
  // (`/api/v1/invoices/drafts`, `/api/v1/internal/channel-links/verify`).
  app.setGlobalPrefix("api");

  // Before every route, so `@Header("Cache-Control", …)` on a public route
  // can still replace it. See common/cache-control.ts.
  app.use(defaultNoStore);

  // Zod (not class-validator) is this project's request-validation choice
  // (see package.json deps) — `nestjs-zod`'s createZodDto keeps a single
  // Zod schema as the source of truth for both runtime validation and the
  // Swagger schema, rather than hand-duplicating class-validator decorators
  // alongside a separate Zod schema.
  app.useGlobalPipes(new ZodValidationPipe());

  // Swagger UI and its JSON describe only what an API key can call (see
  // public-openapi.ts for why the admin, webhook and internal routes are not
  // published). /api/docs stays as the try-it console; the site renders the
  // same spec at /<locale>/developers/api.
  const publicDoc = buildPublicDocument(app);
  SwaggerModule.setup("api/docs", app, publicDoc, { customSiteTitle: "Billanta API" });
  app.getHttpAdapter().get(PUBLIC_SPEC_PATH, (_req: Request, res: Response) => {
    // The same for everyone, and fetched cross-origin by API tools and the site.
    res.setHeader("Cache-Control", "public, max-age=300, s-maxage=3600");
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.json(publicDoc);
  });
  // Every route, for local development. Not mounted in production, and Caddy
  // would not route this path to the API anyway.
  if (process.env.NODE_ENV !== "production") {
    SwaggerModule.setup("api/internal-docs", app, buildFullDocument(app));
  }

  // Default 3000 matches what apps/ai-service's BACKEND_API_URL assumes
  // (see apps/ai-service/.env.example / app/config.py) — override via PORT.
  const port = process.env.PORT ? Number(process.env.PORT) : 3000;
  await app.listen(port);
}

bootstrap();
