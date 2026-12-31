import { useMutation } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Button } from "@/components/ui/button";
import { getKeyLimits } from "@/lib/ai.functions";

const n = (value: number | null) => (value === null ? "—" : value.toLocaleString());
const wait = (seconds: number | null) => seconds === null ? "soon" : seconds >= 3600 ? `${Math.ceil(seconds / 3600)}h` : seconds >= 60 ? `${Math.ceil(seconds / 60)}m` : `${seconds}s`;

/** On-demand allowance of each saved key, numbered only: no service or model names. */
export function KeyLimits() {
  const check = useMutation({ mutationFn: useServerFn(getKeyLimits) });
  const keys = check.data?.keys ?? [];
  const working = keys.filter((key) => key.state !== "unavailable");
  const broken = keys.length - working.length;
  return (
    <section className="queue" aria-label="Key limits">
      <div className="flex items-center justify-between">
        <p className="label mb-0">Key limits</p>
        <Button variant="link" size="sm" disabled={check.isPending} onClick={() => check.mutate(undefined)}>{check.isPending ? "Checking…" : check.data ? "Refresh" : "Check"}</Button>
      </div>
      {check.isError && <p role="alert" className="mt-3 text-sm text-destructive">The limits could not be checked. Please try again.</p>}
      {check.data && (
        <ul className="mt-3 space-y-2">
          {working.map((key) => (
            <li key={`${key.provider}-${key.model}-${key.keyNumber}`} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3 border-b border-border pb-2 text-sm">
              <span className="break-all">{key.provider} · key {key.keyNumber} · {key.model}</span>
              <span className={key.state === "ready" ? "text-foreground" : "text-muted-foreground"}>{key.state === "ready" ? "Ready" : `Resting · ready in ${wait(key.readyInSeconds)}`}</span>
              <span className="col-span-2 text-[11px] text-muted-foreground">
                {key.requestsLimit === null && key.tokensPerMinute === null ? "This key does not report its limits." : `${n(key.requestsLeft)} of ${n(key.requestsLimit)} requests left today · ${n(key.tokensLeft)} of ${n(key.tokensPerMinute)} tokens left this minute`}
              </span>
            </li>
          ))}
          {!working.length && <li className="text-sm text-muted-foreground">No saved key is working right now.</li>}
          {broken > 0 && <li className="text-[11px] text-muted-foreground">{broken} other saved key{broken > 1 ? "s are" : " is"} out of credit or not working.</li>}
        </ul>
      )}
    </section>
  );
}
