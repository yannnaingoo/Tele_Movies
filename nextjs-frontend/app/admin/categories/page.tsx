import { AdminGuard } from "@/components/auth/AdminGuard";
import CategoriesManager from "./manager";

export default function CategoriesPage() {
  return (
    <AdminGuard>
      <CategoriesManager />
    </AdminGuard>
  );
}
