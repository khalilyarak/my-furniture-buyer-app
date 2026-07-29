import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import { searchProducts } from "@/lib/catalogue";
import ProductCard from "@/components/ProductCard";

export default async function CataloguePage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  const products = await searchProducts({ limit: 1000 });

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-4">Catalogue</h1>
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {products.map((product) => (
          <ProductCard key={product.item_id} product={product} />
        ))}
      </div>
    </div>
  );
}
