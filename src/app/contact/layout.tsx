import type { ReactNode } from "react";
import { contentMetadata } from "@/lib/server/seo";
// This page had no metadata of its own, so the editable defaults are the
// site title/description it used to inherit — unchanged until edited.
export const generateMetadata = () => contentMetadata("seo_contact_title", "seo_contact_description");
export default function Layout({ children }: { children: ReactNode }) { return children; }
