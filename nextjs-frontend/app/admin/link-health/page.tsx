import { AdminGuard } from "@/components/auth/AdminGuard";
import LinkHealthManager from "./manager";

export default function LinkHealthPage() {
  return (
    <AdminGuard>
      <LinkHealthManager />
    </AdminGuard>
  );
}
