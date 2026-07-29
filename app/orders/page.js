import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { getUserBalance, getOrderHistory } from "@/lib/catalogue";

export default async function OrdersPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const userId = Number(session.user.id);
  const user = await prisma.user.findUnique({ where: { id: userId } });

  // Both come straight from the furniture shop's own records — balance
  // already reflects every real order placed, so there's no separate local
  // "remaining" to compute.
  const [balance, orders] = await Promise.all([
    getUserBalance(user.externalUserId),
    getOrderHistory(user.externalUserId),
  ]);
  const spent = orders.reduce((sum, o) => sum + o.total_amount, 0);
  const sortedOrders = [...orders].sort(
    (a, b) => new Date(b.timestamp ?? 0) - new Date(a.timestamp ?? 0)
  );

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-2">Your Orders</h1>
      <p className="mb-4">
        Balance: ${balance.toFixed(2)} — Spent: ${spent.toFixed(2)}
      </p>
      {sortedOrders.length === 0 ? (
        <p>No orders yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {sortedOrders.map((o) => (
            <li key={o.order_id} className="border rounded p-2">
              {o.items.map((item) => `${item.product_name ?? item.product_id} × ${item.quantity}`).join(", ")}
              {" — "}${o.total_amount.toFixed(2)}
              {o.timestamp ? ` (${new Date(o.timestamp).toLocaleString()})` : ""}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
