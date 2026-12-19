import { describe, expect, test } from "bun:test";
import { landingModule } from "../src/modules/landing";
import { renderLandingHtml, resolveYouTubeEmbedUrl } from "../src/landing/page";
import { LANDING_LINKS } from "../src/landing/config";

describe("landing YouTube URL helper", () => {
  test("normalizes watch, short, and embed URLs to youtube-nocookie embed", () => {
    expect(resolveYouTubeEmbedUrl("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
    );
    expect(resolveYouTubeEmbedUrl("https://youtu.be/dQw4w9WgXcQ?si=abc")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
    );
    expect(resolveYouTubeEmbedUrl("https://www.youtube.com/embed/dQw4w9WgXcQ")).toBe(
      "https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ?rel=0",
    );
  });

  test("returns null for placeholder or invalid URLs", () => {
    expect(resolveYouTubeEmbedUrl("https://www.youtube.com/watch?v=YOUR_VIDEO_ID")).toBeNull();
    expect(resolveYouTubeEmbedUrl("not-a-url")).toBeNull();
  });
});

describe("landing routes", () => {
  test("GET / serves HTML matching Amber Minimal theme, logo, and configured links", async () => {
    const res = await landingModule.handle(new Request("http://localhost/"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("text/html");

    const html = await res.text();
    expect(html).toContain("Spare Setu");
    expect(html).toContain("What We Built");
    expect(html).toContain("Watch Video");
    expect(html).toContain("DataBridge");
    expect(html).toContain("#f59e0a");
    expect(html).toContain("/landing/logo.jpg");
    expect(html).toContain("/landing/images/hero-factory.jpg");
    expect(html).toContain("/landing/images/dealer-shelf.jpg");
    expect(html).toContain("/landing/images/mobile-snap-ai.jpg");
    expect(html).toContain("/landing/images/databridge-sync.jpg");
    expect(html).toContain("/landing/fonts/Geist-Regular.ttf");
    expect(html).toContain(LANDING_LINKS.appDownloadUrl);
    expect(html).toContain(LANDING_LINKS.dataBridgeDownloadUrl);
    // Downloads CTA appears in Section 2 right after the video card, before Problem and What We Built
    const videoIdx = html.indexOf('id="demo-video"');
    const downloadsIdx = html.indexOf('id="downloads"');
    const problemIdx = html.indexOf('id="problem"');
    const builtIdx = html.indexOf('id="what-we-built"');
    expect(videoIdx).toBeGreaterThan(-1);
    expect(downloadsIdx).toBeGreaterThan(videoIdx);
    expect(problemIdx).toBeGreaterThan(downloadsIdx);
    expect(builtIdx).toBeGreaterThan(problemIdx);
    expect(renderLandingHtml().length).toBe(html.length);
  });

  test("GET /landing/logo.jpg serves the logo image", async () => {
    const res = await landingModule.handle(new Request("http://localhost/landing/logo.jpg"));
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toContain("image/jpeg");
    const buf = await res.arrayBuffer();
    expect(buf.byteLength).toBeGreaterThan(10_000);
  });

  test("GET /landing/images/:file serves allow-listed photos and rejects unknown files", async () => {
    for (const img of ["hero-factory.jpg", "dealer-shelf.jpg", "mobile-snap-ai.jpg", "databridge-sync.jpg"]) {
      const ok = await landingModule.handle(new Request(`http://localhost/landing/images/${img}`));
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toContain("image/jpeg");
      expect((await ok.arrayBuffer()).byteLength).toBeGreaterThan(10_000);
    }

    const bad = await landingModule.handle(new Request("http://localhost/landing/images/secret.jpg"));
    expect(bad.status).toBe(404);
  });

  test("GET /landing/fonts/:file serves allow-listed Geist fonts and rejects unknown files", async () => {
    const ok = await landingModule.handle(new Request("http://localhost/landing/fonts/Geist-Regular.ttf"));
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-type")).toContain("font/ttf");
    expect((await ok.arrayBuffer()).byteLength).toBeGreaterThan(10_000);

    const bad = await landingModule.handle(new Request("http://localhost/landing/fonts/unknown.ttf"));
    expect(bad.status).toBe(404);
  });
});

const dE2e = process.env.E2E === "1" ? describe : describe.skip;

dE2e("landing security headers on full app", () => {
  test("GET / sets strict-origin-when-cross-origin referrer-policy while API keeps no-referrer", async () => {
    const { app } = await import("../src/index");

    const rootRes = await app.handle(new Request("http://localhost/"));
    expect(rootRes.status).toBe(200);
    expect(rootRes.headers.get("referrer-policy")).toBe("strict-origin-when-cross-origin");

    const healthRes = await app.handle(new Request("http://localhost/health"));
    expect(healthRes.headers.get("referrer-policy")).toBe("no-referrer");
  });
});
