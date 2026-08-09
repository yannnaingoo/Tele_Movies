import { AdminGuard } from "@/components/auth/AdminGuard";
import NavigationManager from "./manager";

export default function NavigationPage() {
  return (
    <AdminGuard>
      <NavigationManager />
    </AdminGuard>
  );
}
