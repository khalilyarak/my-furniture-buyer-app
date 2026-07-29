import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const orders = await prisma.order.findMany({
    where: { userId: Number(session.user.id) },
    include: { product: true },
    orderBy: { createdAt: "desc" },
  });
  return Response.json(orders);
}

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const productId = Number(body?.productId);
  const quantity = Number(body?.quantity);

  if (!Number.isInteger(productId) || !Number.isInteger(quantity) || quantity <= 0) {
    return Response.json({ error: "Invalid product or quantity" }, { status: 400 });
  }

  const product = await prisma.product.findUnique({ where: { id: productId } });
  if (!product) {
    return Response.json({ error: "Product not found" }, { status: 400 });
  }

  const userId = Number(session.user.id);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const total = product.price * quantity;

  const spentAgg = await prisma.order.aggregate({
    where: { userId },
    _sum: { total: true },
  });
  const spent = spentAgg._sum.total ?? 0;
  const remaining = user.budget - spent;

  if (total > remaining) {
    return Response.json(
      {
        error: `Order total ($${total.toFixed(2)}) exceeds remaining budget ($${remaining.toFixed(2)}).`,
      },
      { status: 400 }
    );
  }

  const order = await prisma.order.create({
    data: { userId, productId, quantity, total },
  });

  return Response.json(order, { status: 201 });
}
