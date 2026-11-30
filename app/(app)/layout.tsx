import React from "react";
import { EnergyProvider } from "@/context/EnergyContext";
import Shell from "@/components/Shell";
import AuthGuard from "@/components/AuthGuard";

export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGuard>
      <EnergyProvider>
        <Shell>{children}</Shell>
      </EnergyProvider>
    </AuthGuard>
  );
}
