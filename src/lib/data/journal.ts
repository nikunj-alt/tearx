export interface JournalPost {
  tag: string;
  title: string;
  excerpt: string;
  body: string[];
}

export const JOURNAL_POSTS: JournalPost[] = [
  {
    tag: "Process",
    title: "Where the leaves come from",
    excerpt: "Every piece starts in the same place — the bottom of a chai glass.",
    body: [
      "The used tea leaves behind our products are collected the way you'd expect: from cups of chai. Across chai stalls and homes, the leaves left after a brew are usually thrown away.",
      "TeaRX takes those leaves and gives them a second life. It begins with collecting chai patti from local tea vendors, restaurants and school canteens.",
    ],
  },
  {
    tag: "Materials",
    title: "A note on the binder",
    excerpt: "Rice flour binds the mixture. Gond finishes it.",
    body: [
      "Tea leaves on their own don't hold a shape. In our mixture, rice flour is the binding component, with neem leaves incorporated into the material.",
      "After moulding and drying, gond is applied as a finishing layer for surface finish, firmness and a slight shine. Composting at end of use is a possibility we are exploring, subject to testing the full formulation, including gond.",
    ],
  },
  {
    tag: "Process",
    title: "Pressing the first shapes",
    excerpt: "Chai patti, rice flour and neem, moulded and dried — the step where waste becomes a shape.",
    body: [
      "We prepare a mixture of chai patti, rice flour and neem leaves, then mould and dry it in batches. This is the turning point: after this step, what was tea waste is now a solid, usable object, finished with gond.",
      "The shapes start small — pen stands, coasters, stationery — and build up to decor.",
    ],
  },
  {
    tag: "Event",
    title: "From chai glass to desk piece",
    excerpt: "How a familiar waste becomes something useful.",
    body: [
      "Every TeaRX piece begins as used tea leaves collected from chai stalls and homes across the city. A familiar waste, transformed into something useful.",
      "It all answers one question: what happens to the tea leaves after the cup is emptied?",
    ],
  },
];
