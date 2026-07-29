"use client";

import Link from "next/link";
import { useSession, signOut } from "next-auth/react";

export default function Navbar() {
  const { data: session, status } = useSession();

  return (
    <nav className="flex items-center justify-between p-4 border-b">
      <div className="flex gap-4">
        <Link href="/">Furniture Buyer</Link>
        <Link href="/catalogue">Catalogue</Link>
        <Link href="/orders">Orders</Link>
        <Link href="/assistant">Assistant</Link>
      </div>
      <div>
        {status === "authenticated" ? (
          <span className="flex items-center gap-2">
            <span className="text-sm">{session.user.email}</span>
            <button onClick={() => signOut({ callbackUrl: "/login" })}>
              Log out
            </button>
          </span>
        ) : (
          <Link href="/login">Log in</Link>
        )}
      </div>
    </nav>
  );
}
