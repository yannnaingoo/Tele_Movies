import { AdminGuard } from "@/components/auth/AdminGuard";
import TitlesManager from "./manager";

export default function AdminTitlesPage() {
  return (
    <AdminGuard>
      <TitlesManager />
    </AdminGuard>
  );
}
