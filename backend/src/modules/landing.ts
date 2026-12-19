/**
 * Public landing page and static assets (logo, photos, Geist fonts) served at `/`.
 */
import path from "node:path";
import { Elysia, t } from "elysia";
import { notFound } from "../lib/errors";
import { renderLandingHtml } from "../landing/page";

const ASSETS_DIR = path.resolve(import.meta.dir, "../landing/assets");
const ALLOWED_FONTS = new Set([
  "Geist-Regular.ttf",
  "Geist-Medium.ttf",
  "Geist-SemiBold.ttf",
  "Geist-Bold.ttf",
  "Geist-ExtraBold.ttf",
]);
const ALLOWED_IMAGES = new Set([
  "hero-factory.jpg",
  "dealer-shelf.jpg",
  "mobile-snap-ai.jpg",
  "databridge-sync.jpg",
]);

export const landingModule = new Elysia()
  .get("/", ({ set }) => {
    set.headers["content-type"] = "text/html; charset=utf-8";
    set.headers["cache-control"] = "public, max-age=300";
    return renderLandingHtml();
  })
  .get("/landing/logo.jpg", ({ set }) => {
    set.headers["content-type"] = "image/jpeg";
    set.headers["cache-control"] = "public, max-age=86400";
    return Bun.file(path.join(ASSETS_DIR, "logo.jpg"));
  })
  .get(
    "/landing/images/:file",
    ({ params, set }) => {
      if (!ALLOWED_IMAGES.has(params.file)) throw notFound("Image");
      set.headers["content-type"] = "image/jpeg";
      set.headers["cache-control"] = "public, max-age=86400";
      return Bun.file(path.join(ASSETS_DIR, "images", params.file));
    },
    { params: t.Object({ file: t.String({ minLength: 1, maxLength: 64 }) }) },
  )
  .get(
    "/landing/fonts/:file",
    ({ params, set }) => {
      if (!ALLOWED_FONTS.has(params.file)) throw notFound("Font");
      set.headers["content-type"] = "font/ttf";
      set.headers["cache-control"] = "public, max-age=31536000, immutable";
      return Bun.file(path.join(ASSETS_DIR, "fonts", params.file));
    },
    { params: t.Object({ file: t.String({ minLength: 1, maxLength: 64 }) }) },
  );
