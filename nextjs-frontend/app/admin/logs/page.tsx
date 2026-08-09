import { AdminGuard } from "@/components/auth/AdminGuard";
import LogsManager from "./manager";

export default function LogsPage() {
  return (
    <AdminGuard>
      <LogsManager />
    </AdminGuard>
  );
}
