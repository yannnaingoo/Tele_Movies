import { AdminGuard } from "@/components/auth/AdminGuard";
import AppearanceManager from "./manager";

export default function AppearancePage() {
  return (
    <AdminGuard>
      <AppearanceManager />
    </AdminGuard>
  );
}
