import { getAuth } from "@/lib/auth";
import {
  privateJson,
  checkMutationOrigin,
  accountFailure,
} from "@/lib/account-http";
import { AccountError } from "@/lib/account-admin";

export const runtime = "nodejs";
const permitted = new Map([
  ["/sign-in/email", "POST"],
  ["/sign-out", "POST"],
  ["/get-session", "GET"],
  ["/change-password", "POST"],
]);

async function handler(request: Request) {
  const path = new URL(request.url).pathname.slice("/api/auth".length);
  if (permitted.get(path) !== request.method)
    return privateJson({ error: "Not found." }, 404);
  try {
    if (request.method === "POST") checkMutationOrigin(request);
    if (path === "/change-password") {
      const session = await getAuth().api.getSession({
        headers: request.headers,
        query: { disableCookieCache: true },
      });
      if (!session || session.user.banned)
        return privateJson({ message: "Sign in to continue." }, 401);
    }
    const response = await getAuth().handler(request);
    const headers = new Headers(response.headers);
    headers.set("Cache-Control", "no-store, private");
    // Do not distinguish missing users, bad passwords or disabled accounts.
    if (path === "/sign-in/email" && !response.ok) {
      return privateJson(
        {
          message:
            response.status === 429
              ? "Too many attempts. Please wait a minute and try again."
              : "Unable to sign in. Check your credentials or contact your administrator.",
        },
        response.status === 429 ? 429 : 401,
      );
    }
    return new Response(response.body, { status: response.status, headers });
  } catch (error) {
    if (error instanceof AccountError) return accountFailure(error);
    return privateJson(
      { message: "Sign-in service is unavailable. Try again shortly." },
      503,
    );
  }
}
export { handler as GET, handler as POST };
