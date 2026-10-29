"use client";
import { useState } from "react";
import { LoaderCircle, ArrowRight } from "lucide-react";
import { authClient } from "@/lib/auth-client";
import { loginSchema } from "@/lib/auth-validation";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { PasswordField } from "@/components/password-field";

export function LoginForm() {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const parsed = loginSchema.safeParse({
      email: data.get("email"),
      password: data.get("password"),
    });
    if (!parsed.success) {
      setError("Enter a valid email and your password.");
      return;
    }
    setPending(true);
    setError("");
    try {
      const result = await authClient.signIn.email({
        ...parsed.data,
        rememberMe: true,
      });
      if (result.error)
        setError(
          result.error.status === 429
            ? "Too many attempts. Please wait a minute and try again."
            : "Unable to sign in. Check your credentials or contact your administrator.",
        );
      else {
        window.location.replace("/");
        return;
      }
    } catch {
      setError("Sign-in service is unavailable. Try again shortly.");
    }
    setPending(false);
  }
  return (
    <form onSubmit={submit} className="space-y-5" aria-label="Sign in">
      <div>
        <label htmlFor="email" className="mb-2 block text-sm font-medium">
          Email
        </label>
        <Input
          id="email"
          name="email"
          type="email"
          autoComplete="username"
          required
          maxLength={254}
        />
      </div>
      <PasswordField
        id="password"
        label="Password"
        autoComplete="current-password"
        minLength={1}
      />
      {error && (
        <p role="alert" className="text-sm leading-6 text-red-700">
          {error}
        </p>
      )}
      <Button type="submit" disabled={pending} className="w-full">
        {pending ? (
          <>
            <LoaderCircle className="animate-spin" aria-hidden="true" />
            Signing in…
          </>
        ) : (
          <>
            Sign in
            <ArrowRight aria-hidden="true" />
          </>
        )}
      </Button>
      <p className="text-xs leading-6 text-muted-foreground">
        Access is provided by your administrator. Contact them if you need an
        account or help resetting your password.
      </p>
    </form>
  );
}
