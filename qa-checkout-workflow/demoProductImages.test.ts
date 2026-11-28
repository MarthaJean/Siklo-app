import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEMO_PRODUCT_IMAGE_REFERENCES,
  DEMO_SELLER_ID,
  isRepresentativeDemoImage,
  resolveDemoProductImageUrl,
} from "../src/utils/demoProductImages.ts";

const publicDirectory = resolve(fileURLToPath(new URL(".", import.meta.url)), "../public");

for (const reference of DEMO_PRODUCT_IMAGE_REFERENCES) {
  test(`resolves listing ${reference.listingId} to its prepared representative image`, () => {
    const resolvedUrl = resolveDemoProductImageUrl({
      id: reference.listingId,
      seller_id: DEMO_SELLER_ID,
      title: reference.title,
      image_url: reference.sourceImageUrl,
    });

    assert.equal(resolvedUrl, reference.assetUrl);
    assert.equal(isRepresentativeDemoImage(resolvedUrl), true);
    assert.equal(
      existsSync(resolve(publicDirectory, reference.assetUrl.slice(1))),
      true,
    );
  });
}

test("does not replace changed image references, other sellers, or unlisted products", () => {
  const reference = DEMO_PRODUCT_IMAGE_REFERENCES.find(
    (entry) => entry.listingId === 50,
  );
  assert.ok(reference);

  assert.equal(
    resolveDemoProductImageUrl({
      id: reference.listingId,
      seller_id: "another-seller",
      title: reference.title,
      image_url: reference.sourceImageUrl,
    }),
    reference.sourceImageUrl,
  );
  assert.equal(
    resolveDemoProductImageUrl({
      id: reference.listingId,
      seller_id: DEMO_SELLER_ID,
      title: reference.title,
      image_url: "https://example.test/new-seller-upload.jpg",
    }),
    "https://example.test/new-seller-upload.jpg",
  );
  assert.equal(
    resolveDemoProductImageUrl({
      id: 41,
      seller_id: DEMO_SELLER_ID,
      title: "Untreated Wood Sawdust",
      image_url: "https://example.test/accurate-seller-upload.jpg",
    }),
    "https://example.test/accurate-seller-upload.jpg",
  );
});
