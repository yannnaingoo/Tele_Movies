import { AdminGuard } from "@/components/auth/AdminGuard";
import BackupManager from "./manager";

export default function BackupPage() {
  return (
    <AdminGuard>
      <BackupManager />
    </AdminGuard>
  );
}
