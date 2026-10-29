"use client";
import { useState } from "react";
import { authClient } from "@/lib/auth-client";
import { passwordSchema } from "@/lib/auth-validation";
import { PasswordField } from "@/components/password-field";
import { Button } from "@/components/ui/button";

export function ChangePasswordForm() {
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState("");
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const values = new FormData(form);
    const newPassword = String(values.get("newPassword"));
    if (
      !passwordSchema.safeParse(newPassword).success ||
      newPassword !== values.get("confirmPassword")
    ) {
      setMessage(
        "Use 12–128 characters and make sure the new passwords match.",
      );
      return;
    }
    setPending(true);
    setMessage("");
    try {
      const result = await authClient.changePassword({
        currentPassword: String(values.get("currentPassword")),
        newPassword,
        revokeOtherSessions: true,
      });
      if (result.error)
        setMessage(
          "Unable to change password. Check your current password and try again.",
        );
      else {
        form.reset();
        setMessage("Password changed. Other sessions have been signed out.");
      }
    } catch {
      setMessage("Unable to change password. Try again shortly.");
    }
    setPending(false);
  }
  return (
    <form
      aria-label="Change password"
      onSubmit={submit}
      className="max-w-md space-y-5"
    >
      <PasswordField
        id="currentPassword"
        label="Current password"
        autoComplete="current-password"
        minLength={1}
      />
      <PasswordField id="newPassword" label="New password" />
      <PasswordField id="confirmPassword" label="Confirm new password" />
      <p className="text-xs leading-6 text-muted-foreground">
        Use a unique passphrase of 12–128 characters. Other signed-in sessions
        will be revoked.
      </p>
      {message && (
        <p role="status" className="text-sm leading-6">
          {message}
        </p>
      )}
      <Button disabled={pending} type="submit">
        {pending ? "Updating…" : "Update password"}
      </Button>
    </form>
  );
}
