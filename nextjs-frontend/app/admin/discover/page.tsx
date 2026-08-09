import { AdminGuard } from "@/components/auth/AdminGuard";
import DiscoverManager from "./manager";

export default function DiscoverPage() {
  return (
    <AdminGuard>
      <DiscoverManager />
    </AdminGuard>
  );
}
