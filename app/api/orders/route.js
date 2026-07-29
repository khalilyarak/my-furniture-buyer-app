import { randomUUID } from "crypto";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getOrderHistory, placeOrder, CatalogueApiError } from "@/lib/catalogue";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const user = await prisma.user.findUnique({ where: { id: Number(session.user.id) } });
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orders = await getOrderHistory(user.externalUserId);
  return Response.json(orders);
}

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const itemId = String(body?.itemId ?? "");
  const quantity = Number(body?.quantity);

  if (!itemId || !Number.isInteger(quantity) || quantity <= 0) {
    return Response.json({ error: "Invalid product or quantity" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: Number(session.user.id) } });
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  // This is a real purchase — it places the order (and debits the buyer's
  // real balance) through the furniture shop's own API, which is also the
  // authoritative check on whether the balance covers it.
  try {
    const result = await placeOrder({
      externalUserId: user.externalUserId,
      itemId,
      quantity,
      idempotencyKey: randomUUID(),
    });
    return Response.json(result, { status: 201 });
  } catch (err) {
    if (err instanceof CatalogueApiError) {
      return Response.json({ error: err.message }, { status: err.status });
    }
    throw err;
  }
}
