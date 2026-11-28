export type DemoProductImageReference = {
  listingId: number;
  title: string;
  sourceImageUrl: string;
  assetUrl: string;
};

export type DemoProductImageListing = {
  id: number;
  seller_id: string | null;
  title: string | null;
  image_url: string | null;
};

export const DEMO_SELLER_ID = "fda02317-01fe-4ca2-b0a0-aa73f72ad321";

export const DEMO_PRODUCT_IMAGE_REFERENCES: readonly DemoProductImageReference[] = [
  {
    listingId: 11,
    title: "Compost Bin (Lid + Base)",
    sourceImageUrl:
      "https://www.seriouseats.com/thmb/ATIn0TCUpT2KtRvAHDytOpu3tp8=/1500x0/filters:no_upscale():max_bytes(150000):strip_icc()/sea-group-countertop-compost-bin-madeline-muzzi-02-01011966f171457d8899b6f02f9f6709.jpeg",
    assetUrl: "/assets/demo-product-images/compost-bin.webp",
  },
  {
    listingId: 12,
    title: "Worm Bin (Vermicompost)",
    sourceImageUrl: "https://m.media-amazon.com/images/I/815haQcOppL._AC_UF350,350_QL50_.jpg",
    assetUrl: "/assets/demo-product-images/worm-bin.webp",
  },
  {
    listingId: 13,
    title: "Bokashi Bran Starter Kit",
    sourceImageUrl:
      "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcQIxKUD76vIYY3pe5gtTcd73kmIqLTwvmiSBg&s",
    assetUrl: "/assets/demo-product-images/bokashi-starter-kit.webp",
  },
  {
    listingId: 14,
    title: "Bio Waste Collection Bags",
    sourceImageUrl:
      "https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcS3awnObjRHiSnGz6cMMpZij_vJmR7IEWfYiw&s",
    assetUrl: "/assets/demo-product-images/compostable-collection-bags.webp",
  },
  {
    listingId: 15,
    title: "Finished Compost (Bulk)",
    sourceImageUrl:
      "https://images.squarespace-cdn.com/content/v1/61b926f51fa38966dfe5a4b4/66efb35c-1ba6-4139-8eaf-0a883cc5c45a/230920_Compost+in+Garden-24.jpg",
    assetUrl: "/assets/demo-product-images/finished-compost.webp",
  },
  {
    listingId: 36,
    title: "Sugarcane Bagasse",
    sourceImageUrl: "/assets/inspiration-rice-husk.jpg",
    assetUrl: "/assets/demo-product-images/sugarcane-bagasse.webp",
  },
  {
    listingId: 37,
    title: "Chopped Banana Stems",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/chopped-banana-stems.webp",
  },
  {
    listingId: 38,
    title: "Mixed Fruit Peel Waste",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/mixed-fruit-peels.webp",
  },
  {
    listingId: 39,
    title: "Banana Peel Feedstock",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/banana-peels.webp",
  },
  {
    listingId: 40,
    title: "Dried Corn Husks",
    sourceImageUrl:
      "https://lzcrnrjwiitsnoerouov.supabase.co/storage/v1/object/public/listings/0cb94182-a283-423a-9ab5-3dd122404d95/1779331501836-46273.jpg",
    assetUrl: "/assets/demo-product-images/dried-corn-husks.webp",
  },
  {
    listingId: 42,
    title: "Coconut Coir Fiber",
    sourceImageUrl: "/assets/inspiration-coconut-coir.jpg",
    assetUrl: "/assets/demo-product-images/coconut-coir-fiber.webp",
  },
  {
    listingId: 43,
    title: "Rice Straw Bundles",
    sourceImageUrl: "/assets/inspiration-rice-husk.jpg",
    assetUrl: "/assets/demo-product-images/rice-straw-bundles.webp",
  },
  {
    listingId: 44,
    title: "Vermicast Soil Amendment",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/vermicast.webp",
  },
  {
    listingId: 45,
    title: "Used Mushroom Substrate",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/spent-mushroom-substrate.webp",
  },
  {
    listingId: 46,
    title: "Peanut Shells",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/peanut-shells.webp",
  },
  {
    listingId: 47,
    title: "Coco Peat Growing Medium",
    sourceImageUrl: "/assets/inspiration-coconut-coir.jpg",
    assetUrl: "/assets/demo-product-images/coco-peat.webp",
  },
  {
    listingId: 48,
    title: "Rice Bran By-product",
    sourceImageUrl: "/assets/inspiration-rice-husk.jpg",
    assetUrl: "/assets/demo-product-images/rice-bran.webp",
  },
  {
    listingId: 49,
    title: "Dried Leaf Compost Browns",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/dried-leaves.webp",
  },
  {
    listingId: 50,
    title: "Sorted Vegetable Scraps",
    sourceImageUrl: "/assets/inspiration-compost.jpg",
    assetUrl: "/assets/demo-product-images/vegetable-scraps.webp",
  },
];

const imageReferenceByListingId = new Map(
  DEMO_PRODUCT_IMAGE_REFERENCES.map((reference) => [reference.listingId, reference]),
);

export const resolveDemoProductImageUrl = (
  listing: DemoProductImageListing,
): string | null => {
  const reference = imageReferenceByListingId.get(listing.id);
  if (
    !reference ||
    listing.seller_id !== DEMO_SELLER_ID ||
    listing.title !== reference.title
  ) {
    return listing.image_url;
  }

  return listing.image_url === reference.sourceImageUrl ||
    listing.image_url === reference.assetUrl
    ? reference.assetUrl
    : listing.image_url;
};

export const isRepresentativeDemoImage = (imageUrl?: string | null): boolean =>
  imageUrl?.startsWith("/assets/demo-product-images/") ?? false;
