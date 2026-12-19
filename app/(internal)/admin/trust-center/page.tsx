import { redirect } from "next/navigation";

export default function AdminTrustCenterRedirectPage() {
  redirect("/trust-center?tab=settings");
}
