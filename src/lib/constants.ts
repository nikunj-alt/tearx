export const SITE_NAME = "TeaRX";
export const SITE_TAGLINE = "Used tea leaves make useful things.";
export const CONTACT_EMAIL = "tearx.hello@gmail.com";
export const INSTAGRAM_URL = "https://www.instagram.com/tearx.hello/";
export const INSTAGRAM_HANDLE = "@tearx.hello";

export interface NavLink {
  href: string;
  label: string;
}

export const NAV_LINKS: NavLink[] = [
  { href: "/", label: "Home" },
  { href: "/products", label: "Market" },
  { href: "/guides", label: "Guides" },
  { href: "/journal", label: "Journal" },
  { href: "/find-us", label: "Find Us" },
  { href: "/about", label: "Our Story" },
  { href: "/contact", label: "Help" },
];

export const HOME_STATS = [
  { value: "4", label: "Ingredients in our material" },
  { value: "10–15", label: "Initial products per week" },
  { value: "₹25–₹199", label: "Planned selling prices" },
  { value: "~1 week", label: "Per production cycle" },
];
