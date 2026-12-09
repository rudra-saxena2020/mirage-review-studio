import { createFileRoute, redirect } from "@tanstack/react-router";
import { useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { oauthReturnPath } from "@/lib/oauth-return-path";

export const Route = createFileRoute("/.lovable/oauth/consent")({
  // SSR has no localStorage session and would redirect signed-in users.
  ssr: false,
  head: () => ({
    meta: [
      { title: "Connect to Mirage Review Atelier" },
      {
        name: "description",
        content: "Approve or deny an assistant's request to use your private Mirage draft library.",
      },
      { property: "og:title", content: "Connect to Mirage Review Atelier" },
      {
        property: "og:description",
        content: "Approve or deny an assistant's request to use your private Mirage draft library.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  validateSearch: (search: Record<string, unknown>) => ({
    authorization_id: typeof search["authorization_id"] === "string" ? search["authorization_id"] : "",
  }),
  beforeLoad: async ({ search, location }) => {
    if (!search.authorization_id) throw new Error("This connection request is missing its authorization ID.");
    const { data } = await supabase.auth.getSession();
    if (!data.session) {
      const next = oauthReturnPath(location.href);
      throw redirect({ to: "/auth", search: { next } });
    }
  },
  loader: async ({ location }) => {
    const authorizationId = new URLSearchParams(location.searchStr).get("authorization_id");
    if (!authorizationId) throw new Error("This connection request is missing its authorization ID.");
    const { data, error } = await supabase.auth.oauth.getAuthorizationDetails(authorizationId);
    if (error) throw error;
    if (!data) throw new Error("This connection request could not be loaded.");
    // Already-consented clients come back as a plain redirect rather than consent details.
    if (!("client" in data)) throw redirect({ href: data.redirect_url });
    return data;
  },
  component: Consent,
  errorComponent: ({ error }) => (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <p className="wordmark">MIRAGE</p>
      <h1 className="mt-8 font-display text-4xl">Connection unavailable</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        {error instanceof Error ? error.message : String(error)}
      </p>
    </main>
  ),
});

function Consent() {
  const details = Route.useLoaderData();
  const { authorization_id } = Route.useSearch();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const clientName = details.client.name || "this assistant";

  async function decide(approve: boolean) {
    setBusy(true);
    setError(null);
    const { data, error: decideError } = approve
      ? await supabase.auth.oauth.approveAuthorization(authorization_id)
      : await supabase.auth.oauth.denyAuthorization(authorization_id);
    if (decideError) {
      setBusy(false);
      setError(decideError.message);
      return;
    }
    if (!data?.redirect_url) {
      setBusy(false);
      setError("The authorization server did not return a redirect.");
      return;
    }
    window.location.href = data.redirect_url;
  }

  return (
    <main className="mx-auto flex min-h-screen max-w-md flex-col justify-center px-6 py-12">
      <p className="wordmark">MIRAGE</p>
      <h1 className="mt-8 font-display text-4xl">Connect {clientName}</h1>
      <p className="mt-3 text-sm text-muted-foreground">
        This lets {clientName} read your store products and saved drafts, and save new private review drafts, as you.
      </p>
      {error && (
        <p role="alert" className="mt-5 text-sm text-muted-foreground">
          {error}
        </p>
      )}
      <div className="mt-8 flex flex-col gap-3">
        <Button disabled={busy} onClick={() => decide(true)}>
          {busy ? "Please wait…" : "Approve"}
        </Button>
        <Button variant="outline" disabled={busy} onClick={() => decide(false)}>
          Deny
        </Button>
      </div>
    </main>
  );
}
