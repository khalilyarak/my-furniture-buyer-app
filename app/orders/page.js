import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";

export default async function OrdersPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const userId = Number(session.user.id);
  const user = await prisma.user.findUnique({ where: { id: userId } });
  const orders = await prisma.order.findMany({
    where: { userId },
    include: { product: true },
    orderBy: { createdAt: "desc" },
  });

  const spent = orders.reduce((sum, o) => sum + o.total, 0);
  const remaining = user.budget - spent;

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-2">Your Orders</h1>
      <p className="mb-4">
        Budget: ${user.budget.toFixed(2)} — Spent: ${spent.toFixed(2)} — Remaining: ${remaining.toFixed(2)}
      </p>
      {orders.length === 0 ? (
        <p>No orders yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {orders.map((o) => (
            <li key={o.id} className="border rounded p-2">
              {o.product.name} × {o.quantity} — ${o.total.toFixed(2)} ({new Date(o.createdAt).toLocaleString()})
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
