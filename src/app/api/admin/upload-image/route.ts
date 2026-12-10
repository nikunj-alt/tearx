import { NextRequest, NextResponse } from "next/server";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { sniffImageType, SLUG_RE } from "@/lib/validation";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
// SVG is deliberately excluded: it can embed scripts, and we serve uploaded
// images from a public bucket, making it a stored-XSS vector. The type is
// verified by magic bytes, never by the client-supplied MIME type or
// filename, and the stored extension/content-type come from the sniffed type.

export async function POST(req: NextRequest) {
  const guard = await adminGuard();
  if (guard) return guard;
  try {
    const form = await req.formData();
    const file = form.get("file");
    const slug = (form.get("slug") as string | null)?.trim().toLowerCase().replace(/\s+/g, "-");

    if (!slug || !SLUG_RE.test(slug)) {
      return NextResponse.json({ ok: false, error: "A valid slug is required." }, { status: 400 });
    }
    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "No file provided." }, { status: 400 });
    }
    if (file.size > MAX_IMAGE_BYTES) {
      return NextResponse.json({ ok: false, error: "Image must be 5 MB or smaller." }, { status: 400 });
    }

    const bytes = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffImageType(bytes);
    if (!sniffed) {
      return NextResponse.json(
        { ok: false, error: "Only PNG, JPEG, WebP or GIF images are allowed." },
        { status: 400 },
      );
    }

    const path = `${slug}/${Date.now()}.${sniffed.extension}`;
    const { error } = await getSupabaseServer()
      .storage.from("product-images")
      .upload(path, bytes, { upsert: true, contentType: sniffed.contentType });

    if (error) {
      console.error("admin image upload error:", error.message);
      return NextResponse.json({ ok: false, error: "Could not upload image." }, { status: 500 });
    }
    const { data } = getSupabaseServer().storage.from("product-images").getPublicUrl(path);
    return NextResponse.json({ ok: true, url: data?.publicUrl });
  } catch (e) {
    console.error("admin image upload error", e);
    return NextResponse.json({ ok: false, error: "Server error." }, { status: 500 });
  }
}
