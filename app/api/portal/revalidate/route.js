import { revalidatePath, revalidateTag } from "next/cache";
import { authClient, portalResponse } from "../../../../lib/portal-auth";
import { publicPages } from "../../../../lib/public-site";

export async function POST(request) {
  const token = request.headers
    .get("authorization")
    ?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token)
    return portalResponse({ error: "Sign in as an administrator." }, 401);

  const viewer = authClient(
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
    token,
  );
  if (!viewer)
    return portalResponse(
      { error: "Portal authentication is not configured." },
      503,
    );

  const { data: auth, error: authError } = await viewer.auth.getUser(token);
  if (authError || !auth?.user)
    return portalResponse({ error: "Sign in again to continue." }, 401);

  const { data: actor, error: profileError } = await viewer
    .from("profiles")
    .select("role, active")
    .eq("id", auth.user.id)
    .maybeSingle();

  if (profileError || actor?.role !== "admin" || actor.active === false) {
    return portalResponse({ error: "Administrator access is required." }, 403);
  }

  revalidateTag("public-site");
  revalidatePath("/", "layout");
  for (const page of publicPages) {
    revalidatePath("/" + page + ".php");
  }

  return portalResponse({ revalidated: true });
}
