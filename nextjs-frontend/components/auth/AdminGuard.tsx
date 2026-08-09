import { redirect } from "next/navigation";
import { requireAdmin } from "@/lib/auth/admin";
export async function AdminGuard({ children }: { children: React.ReactNode }) { if (!await requireAdmin()) redirect("/admin/login"); return <>{children}</>; }
