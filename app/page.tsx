import { redirect } from "next/navigation";
import { currentUser } from "@/auth";
import App from "@/components/App";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await currentUser();
  if (!user) redirect("/login");
  return <App user={{ name: user.name, email: user.email, image: user.image }} />;
}
