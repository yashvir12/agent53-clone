import { redirect } from "next/navigation";

export default function RootPage() {
  redirect("/route53/v2/hostedzones");
}
