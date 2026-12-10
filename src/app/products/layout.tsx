import type { Metadata } from "next";
import type { ReactNode } from "react";
export const metadata: Metadata = { title: "Shop — TeaRX", description: "Handcrafted goods upcycled from used tea leaves." };
export default function Layout({ children }: { children: ReactNode }) { return children; }
