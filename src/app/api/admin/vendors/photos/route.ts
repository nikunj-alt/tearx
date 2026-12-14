import { randomUUID } from "node:crypto";
import { NextResponse } from "next/server";
import { proofStoragePath, proofUploadProblem } from "@/lib/next-pack";
import { getAdminIdentity } from "@/lib/server/admin-role";
import { adminGuard } from "@/lib/server/guards";
import { getSupabaseServer } from "@/lib/services/supabase-server";
import { sniffImageType, UUID_RE } from "@/lib/validation";

/**
 * Collection proof photos: private evidence an admin uploads, in the private
 * tearx-collection-proofs bucket. The type comes from magic bytes (JPEG,
 * PNG or WebP, 5 MiB), the object name is minted here
 * ({collection_id}/{photo_id}.ext), and viewing mints a signed URL that
 * lives five minutes. Nothing is public and no client writes storage.
 */
const noStore = { headers: { "Cache-Control": "no-store" } };
const bad = (error: string, status = 400) =>
  NextResponse.json({ ok: false, error }, { status, ...noStore });
const SIGNED_SECONDS = 300;

export async function GET(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const collectionId = new URL(req.url).searchParams.get("collectionId") ?? "";
  if (!UUID_RE.test(collectionId)) return bad("Invalid collection request.");
  try {
    const db = getSupabaseServer();
    const { data, error } = await db.from("tearx_collection_photos")
      .select("id, collection_id, storage_path, content_type, size_bytes, caption, uploaded_by, created_at")
      .eq("collection_id", collectionId).order("created_at", { ascending: false });
    if (error) { console.error("proof list error:", error.message); return bad("Could not load proof photos.", 500); }
    const photos = await Promise.all((data || []).map(async (p) => {
      const { data: signed } = await db.storage
        .from("tearx-collection-proofs").createSignedUrl(p.storage_path, SIGNED_SECONDS);
      return {
        id: p.id, collectionId: p.collection_id, contentType: p.content_type,
        sizeBytes: Number(p.size_bytes), caption: p.caption,
        uploadedBy: p.uploaded_by, createdAt: p.created_at,
        url: signed?.signedUrl ?? null,
      };
    }));
    return NextResponse.json({ ok: true, photos, signedSeconds: SIGNED_SECONDS }, noStore);
  } catch {
    return bad("Server error.", 500);
  }
}

export async function POST(req: Request) {
  const guard = await adminGuard();
  if (guard) return guard;
  const identity = await getAdminIdentity();
  if (!identity.adminUserId) return bad("Forbidden.", 403);
  try {
    const form = await req.formData();
    const collectionId = String(form.get("collectionId") ?? "");
    const captionRaw = String(form.get("caption") ?? "").trim();
    const caption = captionRaw || null;
    const file = form.get("file");
    if (!UUID_RE.test(collectionId)) return bad("Invalid collection request.");
    if (!(file instanceof File)) return bad("Choose a photo first.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const sniffed = sniffImageType(bytes);
    const problem = proofUploadProblem(bytes.length, sniffed, caption);
    if (problem || !sniffed) return bad(problem ?? "Only JPEG, PNG or WebP photos are allowed.");
    const db = getSupabaseServer();
    const { data: collection } = await db.from("tearx_collection_requests")
      .select("id, reference").eq("id", collectionId).maybeSingle();
    if (!collection) return bad("Collection request not found.", 404);
    const photoId = randomUUID();
    const path = proofStoragePath(collectionId, photoId, sniffed.extension);
    const { error: uploadError } = await db.storage
      .from("tearx-collection-proofs")
      .upload(path, bytes, { upsert: false, contentType: sniffed.contentType });
    if (uploadError) {
      console.error("proof upload error:", uploadError.message);
      return bad("Could not upload the proof photo.", 500);
    }
    const { error } = await db.from("tearx_collection_photos").insert({
      id: photoId, collection_id: collectionId, storage_path: path,
      content_type: sniffed.contentType, size_bytes: bytes.length,
      caption, uploaded_by: identity.adminUserId.slice(0, 120),
    });
    if (error) {
      // No orphan object without metadata.
      await db.storage.from("tearx-collection-proofs").remove([path]).catch(() => null);
      console.error("proof metadata error:", error.message);
      return bad("Could not save the proof photo.", 500);
    }
    await db.from("tearx_vendor_audit_log").insert({
      admin_user_id: identity.adminUserId.slice(0, 120), action: "collection:proof",
      entity_type: "collection", entity_id: collectionId,
      summary: `Proof photo added to collection ${collection.reference}.`,
    });
    return NextResponse.json({ ok: true, photoId }, noStore);
  } catch (e) {
    console.error("proof photo error", e);
    return bad("Server error.", 500);
  }
}
