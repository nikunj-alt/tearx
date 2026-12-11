import type { ReactNode } from "react";
import { contentMetadata } from "@/lib/server/seo";
export const generateMetadata = () => contentMetadata("seo_shop_title", "seo_shop_description");
export default function Layout({ children }: { children: ReactNode }) { return children; }
