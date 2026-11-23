import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: {
    default: "3D K8s Visualization",
    template: "%s · 3D K8s Visualization",
  },
  description:
    "3D K8s Visualization — interactive Kubernetes diagrams for CKA revision. See the control plane, worker nodes, namespaces, Deployments, Services and pods, and click any part to learn what it does.",
  applicationName: "3D K8s Visualization",
  keywords: ["Kubernetes", "K8s", "CKA", "visualization", "control plane", "pods", "services"],
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable}`}>
      <body>{children}</body>
    </html>
  );
}
