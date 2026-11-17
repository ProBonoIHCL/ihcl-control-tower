import { AccountError } from "./account-admin";
import { readAuthEnvironment } from "./auth-environment";

export function checkMutationOrigin(request: Request) {
  const origin = readAuthEnvironment(process.env).BETTER_AUTH_URL;
  if (
    request.headers.get("origin") !== origin ||
    !request.headers.get("content-type")?.startsWith("application/json")
  ) {
    throw new AccountError(403, "You don't have permission to do this.");
  }
}

export function privateJson(body: unknown, status = 200) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "no-store, private" },
  });
}

export function accountFailure(error: unknown) {
  if (
    typeof error === "object" &&
    error &&
    "code" in error &&
    error.code === "P2002"
  )
    return privateJson(
      { error: "That team name or membership already exists." },
      409,
    );
  if (error instanceof AccountError)
    return privateJson({ error: error.message }, error.status);
  if (error instanceof SyntaxError)
    return privateJson({ error: "Invalid request." }, 400);
  // Library errors can include account data. Return only controlled messages.
  const status =
    typeof error === "object" && error && "statusCode" in error
      ? Number(error.statusCode)
      : 500;
  return privateJson(
    {
      error:
        status === 400
          ? "Unable to save account. Check the details; the email may already be in use."
          : "Unable to complete the account operation. Try again.",
    },
    status >= 400 && status < 500 ? status : 503,
  );
}
