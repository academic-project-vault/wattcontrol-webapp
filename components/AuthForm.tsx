"use client";

import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertCircle, ArrowLeft, CheckCircle2, KeyRound, Loader2, Mail, UserRound } from "lucide-react";

const OTP_LENGTH = 6;

export default function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const login = mode === "login";
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [otp, setOtp] = useState<string[]>(Array(OTP_LENGTH).fill(""));
  const [otpStep, setOtpStep] = useState(false);
  const [loading, setLoading] = useState(false);
  const [countdown, setCountdown] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  useEffect(() => {
    if (!otpStep || countdown <= 0) return;
    const timer = window.setTimeout(() => setCountdown((current) => current - 1), 1000);
    return () => window.clearTimeout(timer);
  }, [otpStep, countdown]);

  const requestOtp = async (targetEmail = email.trim().toLowerCase()) => {
    setError(null);
    setSuccess(null);
    setLoading(true);

    try {
      const response = await fetch("/api/auth/otp/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: targetEmail }),
      });
      const result = await response.json() as { error?: string };
      if (!response.ok) throw new Error(result.error || "Gagal mengirim kode OTP.");

      setEmail(targetEmail);
      setOtp(Array(OTP_LENGTH).fill(""));
      setOtpStep(true);
      setCountdown(60);
      setSuccess(`Kode OTP telah dikirim ke ${targetEmail}.`);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Gagal mengirim kode OTP.");
    } finally {
      setLoading(false);
    }
  };

  const handleSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);

    const normalizedEmail = email.trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail)) {
      setError("Masukkan alamat email yang valid.");
      return;
    }

    if (!login && !fullName.trim()) {
      setError("Masukkan nama lengkap Anda.");
      return;
    }

    void requestOtp(normalizedEmail);
  };

  const handleOtpSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(null);
    const token = otp.join("");

    if (token.length !== OTP_LENGTH) {
      setError(`Masukkan seluruh ${OTP_LENGTH} digit kode OTP.`);
      return;
    }

    setLoading(true);
    try {
      const response = await fetch("/api/auth/otp/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          code: token,
          fullName: login ? undefined : fullName.trim(),
        }),
      });
      const result = await response.json() as {
        error?: string;
        user?: { id?: number; name?: string; email?: string; role?: string };
      };
      if (!response.ok) throw new Error(result.error || "Kode OTP tidak valid.");

      const name = result.user?.name || (login ? email.split("@")[0] : fullName.trim());
      window.localStorage.setItem("wattcontrol_user", JSON.stringify({
        id: result.user?.id,
        name: name || "Pengelola",
        email: result.user?.email || email.trim().toLowerCase(),
        role: result.user?.role || "Pengelola",
        isLoggedIn: true,
      }));
      setSuccess("Verifikasi berhasil. Mengalihkan...");
      router.replace("/dashboard");
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Kode OTP tidak valid.");
    } finally {
      setLoading(false);
    }
  };

  const handleOtpChange = (index: number, value: string) => {
    const digits = value.replace(/\D/g, "").slice(0, OTP_LENGTH);
    if (!digits) {
      setOtp((current) => current.map((item, itemIndex) => itemIndex === index ? "" : item));
    } else if (digits.length > 1) {
      setOtp((current) => current.map((item, itemIndex) => digits[itemIndex] || item));
      document.getElementById(`otp-${Math.min(digits.length, OTP_LENGTH - 1)}`)?.focus();
    } else {
      setOtp((current) => current.map((item, itemIndex) => itemIndex === index ? digits : item));
      if (index < OTP_LENGTH - 1) document.getElementById(`otp-${index + 1}`)?.focus();
    }
    if (error) setError(null);
  };

  const handleOtpKeyDown = (index: number, event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Backspace" && !otp[index] && index > 0) {
      document.getElementById(`otp-${index - 1}`)?.focus();
    }
  };

  const handleOtpPaste = (event: React.ClipboardEvent<HTMLDivElement>) => {
    event.preventDefault();
    const digits = event.clipboardData.getData("text").replace(/\D/g, "").slice(0, OTP_LENGTH).split("");
    if (digits.length) setOtp((current) => current.map((_, index) => digits[index] || ""));
  };

  return (
    <div className="auth-bg">
      <div className="auth-frame">
        <section className="hero">
          <h1>Mulai Langkah Hemat Hari Ini.</h1>
          <p>
            Ubah kebiasaan boros energi menjadi efisiensi nyata tanpa perlu instalasi perangkat keras yang rumit
          </p>
        </section>

        <section className={`auth-card ${login ? "auth-card-login" : "auth-card-register"}`}>
          <h2>{otpStep ? "Verifikasi Kode OTP" : login ? "Masuk ke WattRoom" : "Buat Akun WattRoom"}</h2>

          {error && (
            <div className="auth-alert error" role="alert">
              <AlertCircle size={16} className="flex-shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {success && (
            <div className="auth-alert success" role="status">
              <CheckCircle2 size={16} className="flex-shrink-0" />
              <span>{success}</span>
            </div>
          )}

          {otpStep ? (
            <div className="otp-step">
              <div className="otp-icon"><KeyRound size={24} /></div>
              <p className="otp-description">
                Masukkan kode {OTP_LENGTH} digit yang dikirim ke <strong>{email}</strong>.
              </p>

              <form onSubmit={handleOtpSubmit} noValidate>
                <div className="otp-inputs" onPaste={handleOtpPaste}>
                  {otp.map((digit, index) => (
                    <input
                      key={index}
                      id={`otp-${index}`}
                      aria-label={`Digit OTP ${index + 1}`}
                      type="text"
                      inputMode="numeric"
                      autoComplete={index === 0 ? "one-time-code" : "off"}
                      maxLength={OTP_LENGTH}
                      value={digit}
                      onChange={(event) => handleOtpChange(index, event.target.value)}
                      onKeyDown={(event) => handleOtpKeyDown(index, event)}
                      disabled={loading}
                    />
                  ))}
                </div>

                <button type="submit" className="btn-dark" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Memverifikasi...</span>
                    </>
                  ) : "Verifikasi & Login"}
                </button>
              </form>

              <div className="otp-actions">
                <button
                  type="button"
                  className="otp-back"
                  onClick={() => {
                    setOtpStep(false);
                    setSuccess(null);
                    setError(null);
                  }}
                >
                  <ArrowLeft size={15} />
                  Kembali
                </button>
                <button
                  type="button"
                  className="otp-resend"
                  onClick={() => void requestOtp()}
                  disabled={loading || countdown > 0}
                >
                  {countdown > 0 ? `Kirim ulang dalam ${countdown}s` : "Kirim ulang kode"}
                </button>
              </div>
            </div>
          ) : (
            <>
              <form onSubmit={handleSubmit} noValidate>
                {!login && (
                  <div className="field">
                    <label htmlFor="fullName">Nama lengkap</label>
                    <div className="input">
                      <span className="field-icon"><UserRound size={20} /></span>
                      <input
                        id="fullName"
                        type="text"
                        autoComplete="name"
                        placeholder="Masukkan nama lengkap"
                        value={fullName}
                        onChange={(event) => setFullName(event.target.value)}
                      />
                    </div>
                  </div>
                )}

                <div className="field">
                  <label htmlFor="email">Email</label>
                  <div className="input">
                    <span className="field-icon"><Mail size={20} /></span>
                    <input
                      id="email"
                      type="email"
                      autoComplete="email"
                      placeholder="nama@email.com"
                      value={email}
                      onChange={(event) => setEmail(event.target.value)}
                    />
                  </div>
                </div>

                <p className="auth-note">
                  Kami akan mengirim kode login satu kali ke email Anda. Password tidak diperlukan.
                </p>

                <button type="submit" className="btn-dark" disabled={loading}>
                  {loading ? (
                    <>
                      <Loader2 size={18} className="animate-spin" />
                      <span>Mengirim kode...</span>
                    </>
                  ) : login ? "Kirim kode OTP" : "Daftar dengan email"}
                </button>
              </form>

              <p className="switch">
                {login ? (
                  <>Belum punya akun? <Link href="/register">Daftar</Link></>
                ) : (
                  <>Sudah punya akun? <Link href="/login">Masuk</Link></>
                )}
              </p>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
