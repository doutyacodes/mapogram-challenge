import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, getSuperAdmin } from "@/lib/adminSession";
import LoginForm from "../_components/LoginForm";

export default async function AdminLoginPage() {
  const admin = await getSuperAdmin((await cookies()).get(ADMIN_COOKIE)?.value);
  if (admin) redirect("/admin");
  return <LoginForm />;
}
