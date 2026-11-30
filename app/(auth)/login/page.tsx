import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";

export const metadata: Metadata = {
  title: "Masuk - WattRoom",
  description: "Masuk ke WattRoom dengan kode OTP email untuk mengelola data energi kos.",
};

export default function Login() {
  return <AuthForm mode="login" />;
}
