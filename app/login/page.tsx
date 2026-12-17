import { redirect } from "next/navigation";
import { currentUser, signIn } from "@/auth";

export const dynamic = "force-dynamic";

export default async function Login({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  if (await currentUser()) redirect("/");
  const { error } = await searchParams;
  return (
    <main className="wrap login">
      <h1>Timeline Tasks</h1>
      <p className="empty">Private workspace. Sign in with an approved Google account.</p>
      {error && (
        <div className="banner small">
          {error === "AccessDenied" ? "That Google account isn't approved for this app." : "Sign-in failed. Please try again."}
        </div>
      )}
      <form
        action={async () => {
          "use server";
          await signIn("google", { redirectTo: "/" });
        }}
      >
        <button className="btn primary" type="submit">
          Sign in with Google
        </button>
      </form>
    </main>
  );
}
