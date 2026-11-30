import type { Metadata } from "next";
import AuthForm from "@/components/AuthForm";

export const metadata: Metadata = {
  title: "Buat Akun - WattRoom",
  description: "Daftar akun WattRoom dengan email dan kode OTP.",
};

export default function Register() {
  return <AuthForm mode="register" />;
}
