import type { ReactNode } from "react";
import { contentMetadata } from "@/lib/server/seo";
export const generateMetadata = () => contentMetadata("seo_guides_title", "seo_guides_description");
export default function Layout({ children }: { children: ReactNode }) { return children; }
