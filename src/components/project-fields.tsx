"use client";
import { announceNotificationsChanged } from "./notification-bell";
import { useId, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
export function Field({
  label,
  name,
  value = "",
  type = "text",
  required = false,
  maxLength = 120,
  multiline = false,
  min,
  max,
  step,
}: {
  label: string;
  name: string;
  value?: string | null;
  type?: string;
  required?: boolean;
  maxLength?: number;
  multiline?: boolean;
  min?: number;
  max?: number;
  step?: number;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-sm font-medium">
        {label}
      </label>
      {multiline ? (
        <textarea
          id={id}
          name={name}
          defaultValue={value ?? ""}
          required={required}
          maxLength={maxLength}
          rows={3}
          className="w-full min-w-0 rounded-lg border border-border bg-white px-3 py-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />
      ) : (
        <Input
          id={id}
          name={name}
          defaultValue={value ?? ""}
          type={type}
          min={min}
          max={max}
          step={step}
          required={required}
          maxLength={maxLength}
        />
      )}
    </div>
  );
}
export function Choice({
  label,
  name,
  value,
  children,
  required = true,
}: {
  label: string;
  name: string;
  value?: string;
  children: React.ReactNode;
  required?: boolean;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-2 block text-sm font-medium">
        {label}
      </label>
      <Select id={id} name={name} defaultValue={value} required={required}>
        {children}
      </Select>
    </div>
  );
}
export function projectFormData(form: HTMLFormElement) {
  const values = Object.fromEntries(new FormData(form));
  return {
    name: String(values.name ?? ""),
    description: String(values.description ?? ""),
    startDate: values.startDate ? String(values.startDate) : null,
    targetDate: String(values.targetDate ?? ""),
  };
}
export function useProjectSave() {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const [refreshing, startTransition] = useTransition();
  const [message, setMessage] = useState("");
  const [failed, setFailed] = useState(false);
  async function save(
    path: string,
    body: unknown,
    success: string,
    navigate: boolean | "task" = false,
  ) {
    setSaving(true);
    setMessage("");
    setFailed(false);
    try {
      const response = await fetch(path, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify(body),
      });
      if (response.status === 401) {
        window.location.replace("/login");
        return false;
      }
      const result = await response.json();
      if (!response.ok) {
        setFailed(true);
        setMessage(result.error ?? "Unable to save changes.");
        if ([403, 404, 409].includes(response.status))
          startTransition(() => router.refresh());
        return false;
      }
      setMessage(success);
      announceNotificationsChanged();
      startTransition(() => {
        if (navigate)
          router.push(
            navigate === "task"
              ? `/projects/${result.projectId}/tasks/${result.id}`
              : `/projects/${result.id}`,
          );
        router.refresh();
      });
      return true;
    } catch {
      setFailed(true);
      setMessage(
        "Unable to save changes. Check your connection and try again.",
      );
      return false;
    } finally {
      setSaving(false);
    }
  }
  return {
    save,
    pending: saving || refreshing,
    feedback: message ? (
      <p
        role={failed ? "alert" : "status"}
        className="mb-5 rounded-lg border border-border bg-white p-4 text-sm"
      >
        {message}
      </p>
    ) : null,
  };
}
