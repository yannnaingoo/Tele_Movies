import { AdminGuard } from "@/components/auth/AdminGuard";
import TelegramManager from "./manager";

export default function TelegramPage() {
  return (
    <AdminGuard>
      <TelegramManager />
    </AdminGuard>
  );
}
