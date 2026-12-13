import type { Metadata } from "next";
import "@cloudscape-design/global-styles/index.css";
import { QueryProvider } from "@/lib/query";

export const metadata: Metadata = {
  title: "Route 53 Console",
  description: "AWS Route 53 Console Clone",
};

const THEME_INIT_SCRIPT = `(function(){try{var t=localStorage.getItem("r53_theme")||"light";var d=localStorage.getItem("r53_density")||"comfortable";var dark=t==="dark"||(t==="system"&&window.matchMedia&&window.matchMedia("(prefers-color-scheme: dark)").matches);var b=document.body;if(b){b.classList.toggle("awsui-dark-mode",!!dark);b.classList.toggle("awsui-compact-mode",d==="compact");}}catch(e){}})();`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body suppressHydrationWarning>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
        <QueryProvider>{children}</QueryProvider>
      </body>
    </html>
  );
}
