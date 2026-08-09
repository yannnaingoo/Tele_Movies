import { AdminGuard } from "@/components/auth/AdminGuard";
import AdminsManager from "./manager";

export default function AdminsPage() {
  return (
    <AdminGuard>
      <AdminsManager />
    </AdminGuard>
  );
}
