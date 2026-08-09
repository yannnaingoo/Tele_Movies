import { AdminGuard } from "@/components/auth/AdminGuard";
import SiteIdentityManager from "./manager";

export default function SiteSettingsPage() {
  return (
    <AdminGuard>
      <SiteIdentityManager />
    </AdminGuard>
  );
}
