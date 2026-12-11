import type { Category, Product } from "../types";

export const categories: Category[] = [
  "pen-stands",
  "stationery",
  "decor",
];

export const categoryLabels: Record<Category, string> = {
  "pen-stands": "Pen stands",
  stationery: "Stationery",
  furniture: "Furniture",
  decor: "Decor",
};

export const products: Product[] = [
  {
    slug: "leaf-pen-stand",
    name: "Leaf Pen Stand",
    category: "pen-stands",
    price: 40,
    shortDescription: "A desk pen stand turned from pressed tea-leaf composite.",
    description:
      "Every pen stand starts its life in a chai glass. Used chai patti is mixed with rice flour and neem leaves, moulded and dried in a small batch, then finished with gond. Each one is hand-shaped, so no two are quite alike.",
    image: "/products/leaf-pen-stand.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    featured: true,
    related: ["tea-cup-organiser", "leaf-coaster-set"],
  },
  {
    slug: "tea-cup-organiser",
    name: "Tea Cup Organiser",
    category: "pen-stands",
    price: 40,
    shortDescription: "A two-tier organiser for a tidy, leaf-made desk.",
    description:
      "A compact two-tier organiser for stationery, phone, and small odds and ends, moulded from chai patti, rice flour and neem and finished with gond.",
    image: "/products/tea-cup-organiser.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    related: ["leaf-pen-stand", "spoon-bookmark"],
  },
  {
    slug: "leaf-coaster-set",
    name: "Leaf Coaster Set",
    category: "stationery",
    price: 25,
    shortDescription: "A set of four coasters, each one a single pressed leaf.",
    description:
      "Four coasters moulded from a batch of used chai patti, rice flour and neem leaves, dried and finished with gond — a quiet reminder of what the cup once held.",
    image: "/products/leaf-coaster-set.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    featured: true,
    related: ["spoon-bookmark", "leaf-notebook"],
  },
  {
    slug: "spoon-bookmark",
    name: "Spoon Bookmark",
    category: "stationery",
    price: 25,
    shortDescription: "A slim bookmark with a tea-leaf edge.",
    description:
      "A thin, flexible bookmark made from the same hardened leaf composite as our other pieces. The edge is shaped like a spoon — a nod to the chai spoon it once stirred with.",
    image: "/products/spoon-bookmark.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    related: ["leaf-coaster-set", "leaf-notebook"],
  },
  {
    slug: "leaf-notebook",
    name: "Leaf Notebook",
    category: "stationery",
    price: 35,
    shortDescription: "A notebook bound in tea-leaf composite covers.",
    description:
      "A lined notebook with hard covers made from our chai-patti material — chai patti, rice flour and neem, finished with gond. The paper inside is recycled.",
    image: "/products/leaf-notebook.jpg",
    impact: "Chai-patti covers • recycled paper inside",
    inStock: true,
    stockCount: null,
    related: ["spoon-bookmark", "leaf-coaster-set"],
  },
  {
    slug: "wall-leaf-tile",
    name: "Wall Leaf Tile",
    category: "decor",
    price: 35,
    shortDescription: "A decorative tile pressed with a real leaf imprint.",
    description:
      "A wall tile with the imprint of a single tea leaf pressed into its face. Each tile is cast from a different leaf, making every one unique. Comes with a simple hanging loop.",
    image: "/products/wall-leaf-tile.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    related: ["leaf-coaster-set", "leaf-pen-stand"],
  },
  {
    slug: "tea-soil-pots",
    name: "Tea-Soil Pots",
    category: "decor",
    price: 50,
    shortDescription: "Tiny planters from used chai patti.",
    description:
      "Small planters made from the same chai-patti material — chai patti, rice flour and neem, finished with gond. Composting at end of use is a possibility we are exploring, subject to testing the full formulation.",
    image: "/products/tea-soil-pots.jpg",
    impact: "Used chai patti • 4-ingredient material",
    inStock: true,
    stockCount: null,
    related: ["wall-leaf-tile", "leaf-coaster-set"],
  },
];
