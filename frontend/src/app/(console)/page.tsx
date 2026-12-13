import { redirect } from "next/navigation";

export default function ConsoleIndexPage() {
  redirect("/route53/v2/hostedzones");
}
