import { redirect } from "next/navigation";

export default function LegacyPublisherEarningsRedirect() {
  redirect("/creator/earnings");
}
