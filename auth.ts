import NextAuth from "next-auth";
import Google from "next-auth/providers/google";
import type { Actor } from "@/lib/activity";

export function allowedEmails(): string[] {
  return (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
}

export const isAllowed = (email?: string | null) => !!email && allowedEmails().includes(email.toLowerCase());

export const { handlers, auth, signIn, signOut } = NextAuth({
  providers: [Google],
  session: { strategy: "jwt", maxAge: 60 * 60 * 24 * 30 },
  trustHost: true,
  pages: { signIn: "/login", error: "/login" },
  callbacks: {
    // Only the allow-listed Google accounts may sign in.
    signIn({ profile }) {
      return isAllowed(profile?.email) && profile?.email_verified !== false;
    },
  },
});

/** The signed-in, allow-listed user, or null. Checked on every request so removing an email revokes access. */
export async function currentUser(): Promise<(Actor & { image?: string | null }) | null> {
  const s = await auth();
  const email = s?.user?.email;
  if (!email || !isAllowed(email)) return null;
  return { name: s.user?.name || email.split("@")[0], email: email.toLowerCase(), kind: "user", image: s.user?.image };
}
