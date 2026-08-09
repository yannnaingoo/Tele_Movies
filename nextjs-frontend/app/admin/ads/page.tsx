import { AdminGuard } from "@/components/auth/AdminGuard";
import AdsManager from "./manager";

export default function AdsPage() {
  return (
    <AdminGuard>
      <AdsManager />
    </AdminGuard>
  );
}
