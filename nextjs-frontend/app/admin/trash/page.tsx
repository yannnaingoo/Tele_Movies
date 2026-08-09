import { AdminGuard } from "@/components/auth/AdminGuard";
import TrashManager from "./manager";

export default function TrashPage() {
  return (
    <AdminGuard>
      <TrashManager />
    </AdminGuard>
  );
}
