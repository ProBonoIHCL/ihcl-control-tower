"use client";
import { Field, Choice } from "./project-fields";
import { Button } from "./ui/button";
export function EmergencyDisable({
  userId,
  email,
  managers,
  pending,
  onSave,
}: {
  userId: string;
  email: string;
  managers: { id: string; name: string }[];
  pending: boolean;
  onSave: (input: unknown) => Promise<void>;
}) {
  return (
    <details className="mt-5 border-t border-border pt-4">
      <summary className="cursor-pointer text-sm font-medium">
        Emergency disable
      </summary>
      <p className="my-4 text-xs leading-6 text-muted-foreground">
        Signs the user out everywhere and returns their open work to each
        project Manager. If they manage open projects, choose a replacement
        Manager.
      </p>
      <form
        method="post"
        aria-label={`Emergency disable ${email}`}
        className="grid gap-4 sm:grid-cols-2"
        onSubmit={async (e) => {
          e.preventDefault();
          const values = new FormData(e.currentTarget);
          const replacementManagerId = values.get("replacementManagerId");
          await onSave({
            action: "emergency-disable",
            reason: values.get("reason"),
            ...(replacementManagerId ? { replacementManagerId } : {}),
          });
        }}
      >
        <fieldset disabled={pending} className="contents">
          <div className="sm:col-span-2">
            <Field
              label="Reason"
              name="reason"
              multiline
              required
              maxLength={1000}
            />
          </div>
          <Choice
            label="Replacement Manager"
            name="replacementManagerId"
            required={false}
          >
            <option value="">Not needed</option>
            {managers
              .filter((m) => m.id !== userId)
              .map((m) => (
                <option key={m.id} value={m.id}>
                  {m.name}
                </option>
              ))}
          </Choice>
          <div className="sm:col-span-2">
            <Button type="submit" variant="outline">
              Emergency disable account
            </Button>
          </div>
        </fieldset>
      </form>
    </details>
  );
}
