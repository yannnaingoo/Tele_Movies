import { AdminGuard } from "@/components/auth/AdminGuard";
import VideosManager from "./manager";

export default function VideosPage() {
  return (
    <AdminGuard>
      <VideosManager />
    </AdminGuard>
  );
}
