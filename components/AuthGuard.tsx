"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

export default function AuthGuard({ children }: { children: React.ReactNode }) {
  const router = useRouter();
  const [authorized, setAuthorized] = useState(false);

  useEffect(() => {
    const savedUser = window.localStorage.getItem("wattcontrol_user");
    if (!savedUser) {
      router.replace("/login");
      return;
    }

    try {
      const user = JSON.parse(savedUser) as { email?: unknown };
      if (typeof user.email !== "string" || !user.email) {
        window.localStorage.removeItem("wattcontrol_user");
        router.replace("/login");
        return;
      }
      setAuthorized(true);
    } catch {
      window.localStorage.removeItem("wattcontrol_user");
      router.replace("/login");
    }
  }, [router]);

  if (!authorized) return null;
  return <>{children}</>;
}
