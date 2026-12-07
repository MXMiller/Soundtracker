import { createClient } from "@supabase/supabase-js";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
  "Content-Type": "application/json",
};

function respond(status: number, body: Record<string, string>) {
  return new Response(JSON.stringify(body), { status, headers: corsHeaders });
}

type QueryResult = { error: { message: string } | null };

function firstQueryError(results: readonly QueryResult[]) {
  return results.find((result) => result.error)?.error ?? null;
}

Deno.serve(async (request: Request) => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return respond(405, { error: "Method not allowed." });

  const supabaseUrl = Deno.env.get("SUPABASE_URL");
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY");
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY");
  const authorization = request.headers.get("Authorization");
  if (!supabaseUrl || !anonKey || !serviceRoleKey || !authorization?.startsWith("Bearer ")) {
    return respond(401, { error: "A valid signed-in session is required." });
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    auth: { persistSession: false, autoRefreshToken: false },
    global: { headers: { Authorization: authorization } },
  });
  const accessToken = authorization.slice("Bearer ".length);
  const { data: { user }, error: userError } = await userClient.auth.getUser(accessToken);
  if (userError || !user) return respond(401, { error: "Your session could not be verified." });

  const admin = createClient(supabaseUrl, serviceRoleKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });

  const ownedIds: string[] = [];
  for (let offset = 0; ; offset += 500) {
    const { data: ownedRows, error: ownedError } = await admin
      .from("soundtracker_soundtrack_documents")
      .select("id")
      .eq("owner_id", user.id)
      .range(offset, offset + 499);
    if (ownedError) return respond(500, { error: `Could not find your soundtracks: ${ownedError.message}` });
    ownedIds.push(...(ownedRows || []).map((row) => row.id));
    if (!ownedRows || ownedRows.length < 500) break;
  }

  const cleanupQueries = [
    admin.from("soundtracker_document_access").delete().eq("user_id", user.id),
    admin.from("soundtracker_favorites").delete().eq("user_id", user.id),
    admin.from("soundtracker_user_library_order").delete().eq("user_id", user.id),
  ];
  const cleanupResults = await Promise.all(cleanupQueries);
  const cleanupError = firstQueryError(cleanupResults);
  if (cleanupError) return respond(500, { error: `Could not remove account data: ${cleanupError.message}` });

  if (ownedIds.length) {
    for (let offset = 0; offset < ownedIds.length; offset += 200) {
      const soundtrackChunk = ownedIds.slice(offset, offset + 200);
      const soundtrackCleanup = await Promise.all([
        admin.from("soundtracker_document_access").delete().in("soundtrack_id", soundtrackChunk),
        admin.from("soundtracker_favorites").delete().in("soundtrack_id", soundtrackChunk),
        admin.from("soundtracker_user_library_order").delete().in("soundtrack_id", soundtrackChunk),
      ]);
      const soundtrackCleanupError = firstQueryError(soundtrackCleanup);
      if (soundtrackCleanupError) {
        return respond(500, { error: `Could not remove soundtrack access data: ${soundtrackCleanupError.message}` });
      }
    }

    const { error: soundtrackDeleteError } = await admin
      .from("soundtracker_soundtrack_documents")
      .delete()
      .eq("owner_id", user.id);
    if (soundtrackDeleteError) {
      return respond(500, { error: `Could not remove owned soundtracks: ${soundtrackDeleteError.message}` });
    }
  }

  // The repository also documents a normalized `soundtracks` table whose
  // owner foreign key restricts profile deletion. Remove any rows from that
  // optional schema as well; ignore the missing-table response when the app's
  // JSONB document schema is the only one installed.
  const { error: normalizedDeleteError } = await admin
    .from("soundtracks")
    .delete()
    .eq("owner_id", user.id);
  if (normalizedDeleteError
    && normalizedDeleteError.code !== "PGRST205"
    && normalizedDeleteError.code !== "42P01") {
    return respond(500, { error: `Could not remove normalized soundtracks: ${normalizedDeleteError.message}` });
  }

  const { error: deleteUserError } = await admin.auth.admin.deleteUser(user.id);
  if (deleteUserError) return respond(500, { error: `Could not delete the account: ${deleteUserError.message}` });

  return respond(200, { message: "Account deleted." });
});
