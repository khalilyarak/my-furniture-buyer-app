import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/db";
import { runAgent } from "@/lib/agent";

export async function POST(request) {
  const session = await getServerSession(authOptions);
  if (!session?.user?.id) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const conversation = Array.isArray(body?.messages) ? body.messages : null;
  if (!conversation || conversation.length === 0) {
    return Response.json({ error: "Missing messages" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({ where: { id: Number(session.user.id) } });
  if (!user) {
    return Response.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { reply, actions, pendingProposal } = await runAgent(conversation, {
    externalUserId: user.externalUserId,
    pendingProposal: body?.pendingProposal ?? null,
  });
  return Response.json({ reply, actions, pendingProposal });
}
