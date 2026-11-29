import { redirect } from "next/navigation";

export default function LegacyPublisherAdminRedirect() {
  redirect("/admin/creator-placements");
}
