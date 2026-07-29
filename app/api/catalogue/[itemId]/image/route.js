import { getProductImage } from "@/lib/catalogue";

// Browsers can't attach the X-Api-Key header to an <img src>, so this
// route proxies the external image endpoint server-side and streams the
// bytes straight through.
export async function GET(request, { params }) {
  const { itemId } = await params;
  const upstream = await getProductImage(itemId);

  if (!upstream.ok) {
    return new Response(null, { status: upstream.status });
  }

  return new Response(upstream.body, {
    headers: {
      "Content-Type": upstream.headers.get("content-type") ?? "application/octet-stream",
      "Cache-Control": "public, max-age=86400, immutable",
    },
  });
}
