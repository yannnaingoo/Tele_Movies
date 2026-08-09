import { AdminGuard } from "@/components/auth/AdminGuard";
import SourcesManager from "./manager";

export default function SourcesPage() {
  return (
    <AdminGuard>
      <SourcesManager />
    </AdminGuard>
  );
}
