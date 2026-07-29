import { getServerSession } from "next-auth";
import { redirect } from "next/navigation";
import { authOptions } from "@/lib/auth";
import ShoppingAssistant from "@/components/ShoppingAssistant";

export default async function AssistantPage() {
  const session = await getServerSession(authOptions);
  if (!session) redirect("/login");

  return (
    <div className="p-6">
      <h1 className="text-2xl font-semibold mb-2">Shopping Assistant</h1>
      <p className="text-sm text-gray-600 mb-4">
        Ask in plain English — e.g. &ldquo;find me a cheap bar stool&rdquo; or
        &ldquo;buy the cheapest bookcase&rdquo;.
      </p>
      <ShoppingAssistant />
    </div>
  );
}
