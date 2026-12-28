import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { ADMIN_COOKIE, getSuperAdmin } from "@/lib/adminSession";
import AdminPanel from "./_components/AdminPanel";

export default async function AdminPage() {
  const admin = await getSuperAdmin((await cookies()).get(ADMIN_COOKIE)?.value);
  if (!admin) redirect("/admin/login");
  return <AdminPanel admin={{ name: admin.name || admin.username, email: admin.email }} />;
}
