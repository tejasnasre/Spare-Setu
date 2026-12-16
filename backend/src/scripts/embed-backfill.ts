/**
 * Embed every active listing and listing photo now, instead of waiting for the jobs tick.
 * Safe to re-run: unchanged listings are skipped. Usage: bun run db:embed (prod: bun run prod:embed)
 */
import { pool } from "../db";
import { semanticEnabled } from "../lib/embeddings";
import { indexListingImages, indexListingText } from "../jobs/embeddings";

if (!semanticEnabled()) {
  console.error("Set GEMINI_API_KEY and/or MISTRAL_API_KEY in .env first.");
  process.exit(1);
}

const total = { text: 0, images: 0, failedText: 0, failedImages: 0 };
for (let round = 1; ; round++) {
  const text = await indexListingText(50);
  const images = await indexListingImages(18);
  total.text += text.embedded;
  total.images += images.embedded;
  total.failedText += text.failed;
  total.failedImages += images.failed;
  console.log(`round ${round}: text ${text.embedded} embedded / ${text.failed} failed, photos ${images.embedded} embedded / ${images.failed} failed`);
  if (!text.embedded && !images.embedded) break;
  await Bun.sleep(1000); // stay gentle with free-tier rate limits
}
console.log("done", total);
await pool.end();
