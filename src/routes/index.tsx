import { createFileRoute, Link } from "@tanstack/react-router";
import { Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { useServerFn } from "@tanstack/react-start";
import { KeyLimits } from "@/components/key-limits";
import { useSuspenseQuery, useQueryClient } from "@tanstack/react-query";
import * as XLSX from "xlsx";
import { callModel, extractProducts, getKeyCounts, planDirectBrief, PROVIDERS, researchProduct, type ProviderId } from "@/lib/ai.functions";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";
import { BRANDS, planRatings, type Review } from "@/lib/reviews";
import { DEFAULT_TAGS, EMOJI, HEADINGS, LENGTHS, NAMES, REQUIREMENT_PACKAGES } from "@/lib/presets";
import { withRateLimitRetry } from "@/lib/request-retry";
import { OwnerGate } from "@/components/owner-session";
import { DraftEntry } from "@/components/draft-entry";
import { workspaceQuery } from "@/lib/draft-queries";
import { createDraftJob, claimDraftJob, checkpointDraftJob, deleteDraftJob, saveSessionDrafts, listDraftHistory, configureDraftQueue } from "@/lib/drafts.functions";
import { QueueEditor } from '@/components/queue-editor';
import { isPendingQueueJob, selectedQueueJobs } from '@/lib/queue-selection';
import { findShopProducts, listShopifyProducts } from "@/lib/shopify-catalog.functions";
import { draftExportRows, draftSaveGroupSize, resumedJob, type DraftJob, type CatalogProductRef } from "@/lib/drafts";
import { CsvDownload } from "@/components/csv-download";
import { normalizeReviewCount, reviewCountSchema } from "@/lib/direct-brief";
import { supabase } from "@/integrations/supabase/client";
import { acceptDraft, loadDraftHistory, newGenerationRun, productResearchKey, reuseProductResearch, retryCheckpoint } from "@/lib/generation-state";
import { coolWritingSlot, isKeyRejection, retireUnavailableWriter, MAX_STALLED_WRITING_WAVES, MAX_WRITING_BATCH, writingBatchSize, nextStalledWaves, nextWritingFailures, paceWritingSlot, runWritingWave, sideWriterShouldStart, takeSideBatch, takeWritingWave, waitForWritingSlot } from "@/lib/writing-wave";
import { buildPrompt, parseDraftOutput as parse, hasBanned } from '@/lib/draft-writing';
import { providerModels } from '@/lib/ai-providers';

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Mirage Review Atelier — made by Rudra" },
      { name: "description", content: "Private AI-generated Mirage product drafts with research, editable writing briefs, saved queues and Excel export." },
      { property: "og:title", content: "Mirage Review Atelier — made by Rudra" },
      { property: "og:description", content: "Owner-only Mirage draft writing, research and private Excel exports. Made by Rudra." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: Index,
});

const ids = Object.keys(PROVIDERS) as ProviderId[];
type Product = { name: string; info: string; shopifyId?: number | null; handle?: string; dossier?: string; state?: "researching" | "done" | "failed" };
type Settings = { length: keyof typeof LENGTHS; emoji: keyof typeof EMOJI; names: keyof typeof NAMES; headings: keyof typeof HEADINGS; storeName: string };
type Job = DraftJob;

const stars = (r: number) => "★".repeat(Math.floor(r)) + (r % 1 ? "½" : "");
const WRITING = ["Rudra is typing", "Rudra is generating", "Rudra is processing", "Rudra is polishing the words", "Rudra is checking for duplicates"];
const RESEARCH = ["Rudra is researching", "Rudra is studying the details", "Rudra is processing"];

function Step({ n, title, hint, children }: { n: string; title: string; hint?: string; children: ReactNode }) {
  return (
    <section className="atelier-panel">
      <div className="flex items-baseline gap-4">
        <span className="step-num">{n}</span>
        <div>
          <h2 className="font-display text-2xl leading-none">{title}</h2>
          {hint && <p className="mt-1.5 text-xs text-muted-foreground">{hint}</p>}
        </div>
      </div>
      <div className="mt-6 space-y-4">{children}</div>
    </section>
  );
}

function ReviewCard({ r }: { r: Review }) {
  const [open, setOpen] = useState(false);
  const long = r.review.length > 220;
  return (
    <article className="review-card flex flex-col">
      <div className="flex items-center justify-between">
        <span className="text-sm tracking-[0.25em]">{stars(r.rating)}</span>
        <span className="eyebrow">{r.rating.toFixed(1)}</span>
      </div>
      {r.heading && <h3 className="review-heading mt-6">{r.heading}</h3>}
      <p className={`${r.heading ? "mt-4" : "mt-5"} text-[15px] leading-7 text-muted-foreground ${!open && long ? "line-clamp-4" : ""}`}>{r.review}</p>
      <div className="mt-auto flex items-end justify-between gap-4 pt-6">
        <div>
          <p className="text-xs uppercase tracking-[0.22em]">{r.name}</p>
          <p className="mt-1 text-[11px] text-muted-foreground">{r.product}</p>
        </div>
        {long && <button className="link-under text-sm" onClick={() => setOpen(!open)}>{open ? "Less" : "Read more"}</button>}
      </div>
    </article>
  );
}

function RudraStatus({ lines, sub }: { lines: string[]; sub?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => { const t = setInterval(() => setI((x) => (x + 1) % lines.length), 1900); return () => clearInterval(t); }, [lines]);
  return (
    <div className="rudra-status">
      <span className="rudra-orb" />
      <span key={i} className="rudra-line">{lines[i]}<span className="rudra-dots"><i /><i /><i /></span></span>
      {sub && <span className="text-xs text-muted-foreground">{sub}</span>}
    </div>
  );
}

function TagEditor({ tags, setTags }: { tags: string[]; setTags: (t: string[]) => void }) {
  const [v, setV] = useState("");
  const add = () => { const parts = v.split(",").map((x) => x.trim()).filter((x) => x && !tags.includes(x)); if (parts.length) setTags([...tags, ...parts]); setV(""); };
  return (
    <div className="tag-box">
      {tags.map((t) => (
        <span key={t} className="tag">{t}<button aria-label={`Remove ${t}`} onClick={() => setTags(tags.filter((x) => x !== t))}>×</button></span>
      ))}
      <input className="tag-input" placeholder={tags.length ? "Add tag…" : "fast delivery, orange box…"} value={v} onChange={(e) => setV(e.target.value)}
        onKeyDown={(e) => { if (e.key === "Enter" || e.key === ",") { e.preventDefault(); add(); } else if (e.key === "Backspace" && !v && tags.length) setTags(tags.slice(0, -1)); }} onBlur={add} />
    </div>
  );
}

function Index() {
  return <OwnerGate><Suspense fallback={<p className="p-8 text-muted-foreground">Opening your private workspace…</p>}><Atelier /></Suspense></OwnerGate>;
}

function Atelier() {
  const { data: savedWorkspace } = useSuspenseQuery(workspaceQuery);
  const queryClient = useQueryClient();
  const createJob = useServerFn(createDraftJob);
  const checkpoint = useServerFn(checkpointDraftJob);
  const claimJob = useServerFn(claimDraftJob);
  const removeJob = useServerFn(deleteDraftJob);
  const configureQueue = useServerFn(configureDraftQueue);
  const saveDrafts = useServerFn(saveSessionDrafts);
  const history = useServerFn(listDraftHistory);
  const [keyCounts, setKeyCounts] = useState<Record<ProviderId, number> | null>(null);
  const [brand, setBrand] = useState("Jacquemus");
  const [products, setProducts] = useState<Product[]>(() => reuseProductResearch((BRANDS["Jacquemus"] ?? []).map((name) => ({ name, info: "" })), "Jacquemus", savedWorkspace.research));
  const [selected, setSelected] = useState<string[]>(["Le Chiquito Mini Bag"]);
  const [pageUrl, setPageUrl] = useState("");
  const [newProduct, setNewProduct] = useState("");
  const [filter, setFilter] = useState("");
  const [openDossier, setOpenDossier] = useState<string | null>(null);
  const [perProduct, setPerProduct] = useState(75);
  const [req, setReq] = useState(REQUIREMENT_PACKAGES[0]?.text ?? "");
  const [pkg, setPkg] = useState(REQUIREMENT_PACKAGES[0]?.name ?? "custom");
  const [directInstruction, setDirectInstruction] = useState("");
  const [researchInstructions, setResearchInstructions] = useState("");
  const [planReady, setPlanReady] = useState(false);
  const [tags, setTags] = useState<string[]>(DEFAULT_TAGS);
  const [banned, setBanned] = useState<string[]>([]);
  const [st, setSt] = useState<Settings>({ length: "mixed", emoji: "few", names: "indian", headings: "always", storeName: "Mirage" });
  const [reviews, setReviews] = useState<Review[]>([]);
  const [busy, setBusy] = useState<"" | "reading" | "planning" | "researching" | "writing">("");
  const [progress, setProgress] = useState("");
  const [note, setNote] = useState("");
  const stop = useRef(false);
  const [queue, setQueue] = useState<Job[]>(() => savedWorkspace.jobs.map(resumedJob));
  const [saving, setSaving] = useState(false);
  const [showQuickStop, setShowQuickStop] = useState(false);
  const [quickStopping, setQuickStopping] = useState(false);
  const quickSaveStarted = useRef(false);
  const unsavedCheckpoint = useRef<{ job: Job; state: Job["state"]; written: number; remaining: { product: string; rating: number }[]; drafts: Review[]; checkpointId: string } | null>(null);
  const foregroundClaim = useRef<{ jobId: string; token: string; revision: number } | null>(null);
  const queueRef = useRef(queue);
  queueRef.current = queue;
  const acceptedRef = useRef<Review[]>([]);
  const resultsRef = useRef<Review[]>([]);
  const researchRef = useRef<Record<string, string>>({ ...savedWorkspace.research });
  const prodRef = useRef(products);
  prodRef.current = products;

  useEffect(() => {
    if (busy || saving) return;
    queueRef.current = savedWorkspace.jobs.map(resumedJob);
    setQueue([...queueRef.current]);
    researchRef.current = { ...researchRef.current, ...savedWorkspace.research };
  }, [savedWorkspace, busy, saving]);

  useEffect(() => { getKeyCounts().then(setKeyCounts).catch(() => setKeyCounts(null)); }, []);

  // Wait for the active wave to checkpoint before retrying or saving visible drafts.
  useEffect(() => {
    if (!quickStopping || busy || saving || quickSaveStarted.current) return;
    quickSaveStarted.current = true;
    void saveCurrentDrafts().then(saved => {
      if (saved) setNote('Writing stopped. Completed drafts are saved privately; unfinished queues can be resumed.');
    }).finally(() => { setQuickStopping(false); quickSaveStarted.current = false; });
  }, [quickStopping, busy, saving]);

  function quickStopAndSave() {
    stop.current = true;
    setQuickStopping(true);
    if (busy) setProgress('Stopping after the current requests settle and saving completed drafts…');
  }
  useEffect(() => {
    const s = localStorage.getItem("rudra-brief");
    if (s) { const o = JSON.parse(s); if (o.req) setReq(o.req); if (o.tags) setTags(o.tags); if (o.pkg) setPkg(o.pkg); if (o.banned) setBanned(o.banned); }
  }, []);
  useEffect(() => { localStorage.setItem("rudra-brief", JSON.stringify({ req, tags, pkg, banned })); }, [req, tags, pkg, banned]);

  const patch = (name: string, p: Partial<Product>) => setProducts((ps) => ps.map((x) => (x.name === name ? { ...x, ...p } : x)));
  const paced = <T extends { ok: boolean },>(request: () => Promise<T>) => withRateLimitRetry(request, () => stop.current, (seconds) => setProgress(`Rudra is waiting — all available keys are cooling down (${seconds}s)`));

  async function prepareDirectBrief() {
    if (!directInstruction.trim() || busy) return;
    stop.current = false;
    setBusy("planning"); setNote(""); setPlanReady(false);
    try {
      const result = await paced(() => planDirectBrief({ data: {
        instruction: directInstruction.trim(), products: selected,
        current: { perProduct, brief: req, tags, research: researchInstructions || "Materials, size, fit, capacity and practical details.", settings: st },
      } }));
      if (!result.ok) { setNote(result.error); return; }
      setPerProduct(result.plan.perProduct); setReq(result.plan.brief); setTags(result.plan.tags);
      setResearchInstructions(result.plan.research); setSt(result.plan.settings); setPkg("custom");
      setPlanReady(true);
      setNote("Rudra prepared your brief. Your updated settings are ready to review or add to the queue.");
    } catch { setNote("Rudra couldn't prepare your brief. Please try again."); }
    finally { setBusy(""); setProgress(""); }
  }

  function chooseBrand(b: string) {
    setBrand(b);
    const names = BRANDS[b];
    if (names) { setProducts(reuseProductResearch(names.map((name) => ({ name, info: "" })), b, researchRef.current)); setSelected(names.slice(0, 1)); }
  }

  async function readPage() {
    if (!pageUrl.trim()) return;
    setBusy("reading"); setNote("");
    const r = await extractProducts({ data: { url: pageUrl.trim() } }).catch(() => ({ ok: false as const, error: "Rudra couldn't open that page." }));
    setBusy("");
    if (!r.ok) return setNote(r.error);
    setBrand(""); setProducts(reuseProductResearch(r.products, "", researchRef.current)); setSelected(r.products.map((p) => p.name));
    setNote(`Rudra found ${r.products.length} products.`);
  }

  async function researchAll(names: string[], forBrand = brand, instructions = researchInstructions, contextProducts?: { name: string; info: string }[]) {
    // Research priorities do not force another request for an already researched product.
    const todo = names.filter((name) => !researchRef.current[productResearchKey(name, forBrand)]);
    prodRef.current = reuseProductResearch(prodRef.current, forBrand, researchRef.current);
    setProducts([...prodRef.current]);
    if (!todo.length) return true;
    setBusy("researching");
    let done = 0;
    const queue = [...todo];
    let succeeded = true;
    const worker = async () => {
      while (queue.length && !stop.current) {
        const name = queue.shift();
        if (!name) return;
        const p = contextProducts?.find((x) => x.name === name) ?? prodRef.current.find((x) => x.name === name) ?? { name, info: "" };
        if (!prodRef.current.some(x => x.name === name)) { prodRef.current = [...prodRef.current, p]; setProducts([...prodRef.current]); }
        patch(name, { state: "researching" });
        const r = await paced(() => researchProduct({ data: { name, brand: forBrand, info: p.info, instructions } }).catch(() => ({ ok: false as const, error: "Rudra couldn't research this product. Please try again." })));
        if (r.ok) {
          researchRef.current[productResearchKey(name, forBrand)] = r.dossier;
          patch(name, { state: "done", dossier: r.dossier }); prodRef.current = prodRef.current.map((x) => (x.name === name ? { ...x, dossier: r.dossier, state: "done" } : x));
          void queryClient.invalidateQueries({ queryKey: ["private-workspace"] });
        }
        else {
          patch(name, { state: "failed" });
          setNote(r.error); succeeded = false;
          break;
        }
        setProgress(`${++done} of ${todo.length} products`);
      }
    };
    await worker();
    setProgress("");
    return succeeded && !stop.current;
  }

  const snapshot = (): Job => ({ id: crypto.randomUUID(), brand, products: [...selected], perProduct, req, tags: [...tags], st: { ...st }, research: researchInstructions, banned: [...banned], productContext: selected.map(name => ({ name, info: (prodRef.current.find(product => product.name === name)?.info ?? '').slice(0, 1500) })), state: "queued", written: 0 });
  const patchJob = (id: string, p: Partial<Job>) => {
    queueRef.current = queueRef.current.map(j => j.id === id ? { ...j, ...p } : j);
    setQueue([...queueRef.current]);
  };
  async function saveProgress(job: Job, state: Job["state"], written: number, remaining: { product: string; rating: number }[], drafts: Review[] = []) {
    const claim = foregroundClaim.current;
    if (!claim || claim.jobId !== job.id) throw new Error('This session does not own the queue claim.');
    const checkpointId = unsavedCheckpoint.current?.job.id === job.id ? unsavedCheckpoint.current.checkpointId : crypto.randomUUID();
    unsavedCheckpoint.current = { job, state, written, remaining, drafts, checkpointId };
    const saved = await retryCheckpoint(() => checkpoint({ data: { id: job.id, token: claim.token, revision: claim.revision, checkpointId, progress: { state, written, remaining }, drafts } }));
    foregroundClaim.current = { ...claim, revision: saved.revision };
    unsavedCheckpoint.current = null;
    patchJob(job.id, { state, written, remaining });
    void queryClient.invalidateQueries({ queryKey: ["private-drafts"] });
  }
  async function removeJobs(jobs: Job[]) {
    if (saving || busy) return;
    setSaving(true);
    try {
      for (const j of jobs) await removeJob({ data: j.id });
      const removed = new Set(jobs.map(j => j.id));
      queueRef.current = queueRef.current.filter(j => !removed.has(j.id)); setQueue([...queueRef.current]);
      void queryClient.invalidateQueries({ queryKey: ["private-workspace"] });
    } catch { setNote("The saved queue could not be changed. Please try again."); }
    finally { setSaving(false); }
  }

  async function arrangeQueue(jobs: Job[]) {
    if (saving || busy) return;
    const previousJobs = queueRef.current;
    setSaving(true);
    queueRef.current = jobs; setQueue([...jobs]);
    try {
      // A workspace refresh must not put old ticks back while this save settles.
      await queryClient.cancelQueries({ queryKey: ['private-workspace'] });
      await configureQueue({ data: jobs.map(job => ({ id: job.id, selected: job.runSelected !== false })) });
      queryClient.setQueryData<typeof savedWorkspace>(['private-workspace'], workspace => workspace ? { ...workspace, jobs: jobs.map(job => ({ ...job, runSelected: job.runSelected !== false })) } : workspace);
      setNote('Queue order and selection saved.');
    } catch (failure) {
      queueRef.current = previousJobs; setQueue([...previousJobs]);
      setNote(failure instanceof Error ? failure.message : 'Queue changes could not be saved.');
      await queryClient.invalidateQueries({ queryKey: ['private-workspace'] });
    } finally { setSaving(false); }
  }

  async function addToQueue() {
    if (saving || busy) return;
    if (!selected.length) return setNote("Select at least one product.");
    const j = snapshot();
    setSaving(true);
    try { await createJob({ data: j }); queueRef.current = [...queueRef.current, j]; setQueue([...queueRef.current]); void queryClient.invalidateQueries({ queryKey: ['private-workspace'] }); setNote(`Saved ${j.products.length} product${j.products.length > 1 ? "s" : ""} in the private queue.`); }
    catch { setNote("The queue item could not be saved. Please try again."); }
    finally { setSaving(false); }
  }

  async function runJob(job: Job) {
    if (!reviewCountSchema.safeParse(job.perProduct).success) {
      setNote("This saved job has an invalid draft count. Add a new queue item with a whole number from 1 to 1000; its saved drafts are unchanged.");
      return false;
    }
    // The key count can still be loading when the queue is started straight after opening the page.
    const counts = keyCounts ?? await getKeyCounts().catch(() => null);
    if (counts && !keyCounts) setKeyCounts(counts);
    const slots = [...ids].sort((a, b) => Number(b === "groq") - Number(a === "groq")).flatMap((p) => providerModels(p).flatMap((model) => Array.from({ length: counts?.[p] ?? 0 }, (_, keyIndex) => ({ p, keyIndex, model, dead: false, availableAt: 0 }))));
    if (!slots.length) { setNote("Rudra isn't set up yet."); return false; }
    await createJob({ data: job });
    // Research may take longer than the ten-minute writing lease. Claim only after it is ready.
    const ready = await researchAll(job.products, job.brand, job.research, job.productContext);
    if (!ready || stop.current) return false;
    const claimed = await claimJob({ data: job.id });
    foregroundClaim.current = { jobId: job.id, token: claimed.token, revision: claimed.revision };
    job = { ...job, ...claimed.progress };
    const pending = job.remaining ? [...job.remaining] : job.products.flatMap((product) => planRatings(job.perProduct).map((rating) => ({ product, rating })));
    await saveProgress(job, "running", job.written, [...pending]);
    setBusy("writing");
    const accepted = acceptedRef.current;
    const totalN = job.products.length * job.perProduct;
    let turn = 0, fails = 0, written = job.written, stalled = 0;
    // Size requests from the longest prompt this job can produce, leaving room for the used-headings list to grow.
    const sampleRatings = Array.from({ length: MAX_WRITING_BATCH }, () => 4.5);
    const longestPrompt = Math.max(...job.products.map((name) => buildPrompt(job.brand, { name, info: job.productContext?.find((x) => x.name === name)?.info ?? '', dossier: researchRef.current[productResearchKey(name, job.brand)] ?? '' }, sampleRatings, [], job.req, job.st, job.tags, job.banned ?? []).length));
    const maxBatch = writingBatchSize(longestPrompt + 2000);
    type Slot = (typeof slots)[number];
    const failed = { ok: false as const, error: "Rudra couldn't complete this request. Your progress has been kept." };
    const ask = (s: Slot, batch: typeof pending) => {
      const product = batch[0]?.product;
      if (!product) return Promise.resolve({ ok: false as const, error: "No product selected." });
      const context = job.productContext?.find((x) => x.name === product);
      const prod = { name: product, info: context?.info ?? '', dossier: researchRef.current[productResearchKey(product, job.brand)] ?? '' };
      return callModel({ data: { provider: s.p, keyIndex: s.keyIndex, model: s.model, count: batch.length, prompt: buildPrompt(job.brand, prod, batch.map((b) => b.rating), accepted.map((a) => a.heading).filter(Boolean), job.req, job.st, job.tags, job.banned ?? []) } }).catch(() => failed);
    };
    type Answer = Awaited<ReturnType<typeof ask>>;
    // Merge one answer against the shared duplicate pool; unwritten ratings of a successful answer return to pending.
    const merge = (s: Slot, batch: typeof pending, r: Answer, newDrafts: Review[]) => {
      if (!r.ok) {
        if ("retryAfterMs" in r && typeof r.retryAfterMs === "number") { coolWritingSlot(s, r.retryAfterMs); return "limited" as const; }
        if (isKeyRejection(r)) { s.dead = true; return "rejected" as const; }
        if (retireUnavailableWriter(s, r)) return "unavailable" as const;
        return "error" as const;
      }
      const product = batch[0]?.product;
      if (!product) return "error" as const;
      if ("readyInMs" in r && typeof r.readyInMs === "number") paceWritingSlot(s, r.readyInMs);
      const left = [...batch];
      for (const it of parse(r.content)) {
        const i = left.findIndex((b) => b.rating === Number(it.rating));
        const heading = job.st.headings === "never" ? "" : String(it.heading ?? "").trim();
        if (i < 0 || !it.review || hasBanned(`${heading} ${it.review}`, job.banned ?? []) || (job.st.headings === "always" && !heading)) continue;
        const draft = acceptDraft({ id: crypto.randomUUID(), rating: Number(it.rating), name: job.st.names === "anonymous" ? "Customer" : String(it.name || "Customer").trim(), heading, review: String(it.review), product, brand: job.brand || "—", model: PROVIDERS[s.p].label }, accepted);
        if (!draft) continue;
        left.splice(i, 1);
        accepted.push(draft); newDrafts.push(draft); resultsRef.current.push(draft);
        written++;
      }
      pending.push(...left);
      return left.length === batch.length ? "empty" as const : "written" as const;
    };
    // The VPS writes beside the fast waves: its minutes-long job never holds a wave open, and its reserved
    // work stays in every checkpoint's remaining list until its answer is merged.
    const fastSlots = slots.filter((s) => s.p !== "vps");
    const vpsSlot = slots.find((s) => s.p === "vps");
    const vps: { batch: typeof pending | null; result: Answer | null; flight: Promise<void> | null; fails: number } = { batch: null, result: null, flight: null, fails: 0 };
    const unwritten = () => [...pending, ...(vps.batch ?? [])];
    while ((pending.length || vps.batch) && !stop.current && fails < 80) {
      const now = Date.now();
      if (vpsSlot && !vps.batch && !vpsSlot.dead && (vpsSlot.availableAt ?? 0) <= now
        && sideWriterShouldStart(pending.length, fastSlots.some((s) => !s.dead && (s.availableAt ?? 0) <= now))) {
        const side = takeSideBatch(pending);
        pending.splice(0, pending.length, ...side.remaining);
        vps.batch = side.batch;
        vps.flight = ask(vpsSlot, side.batch).then((r) => { vps.result = r; });
      }
      const wave = takeWritingWave(pending, fastSlots, turn, Date.now(), maxBatch);
      if (!wave.requests.length && !vps.result) {
        if (vps.flight) {
          setProgress(`${written} of ${totalN} reviews · VPS Gemma is writing`);
          await Promise.race([vps.flight, new Promise<void>((resolve) => setTimeout(resolve, 1000))]);
          continue;
        }
        const readySlot = await waitForWritingSlot(slots, () => stop.current, seconds => setProgress(`Every key is at its limit — Rudra resumes automatically in ${seconds >= 60 ? `${Math.floor(seconds / 60)}m ${seconds % 60}s` : `${seconds}s`}`));
        if (!readySlot) {
          if (!stop.current && slots.some((s) => !s.dead)) setNote("Writing paused after waiting 15 minutes for a key to become ready — your keys have likely used their daily allowance. Your progress is saved; resume later or add keys from more accounts.");
          break;
        }
        continue;
      }
      turn = wave.nextTurn;
      pending.splice(0, pending.length, ...wave.remaining);
      const responses = await runWritingWave(wave.requests, ({ slot, batch }) => ask(slot, batch));
      const newDrafts: Review[] = [];
      const retryFirst: typeof pending = [];
      let halted = false, rateLimited = false, failedBatches = 0;
      // Merge synchronously against one duplicate pool, then checkpoint the whole wave.
      for (let index = 0; index < wave.requests.length; index++) {
        const request = wave.requests[index];
        if (!request) continue;
        const { slot: s, batch } = request;
        const response = responses[index];
        const r: Answer = response?.status === "fulfilled" ? response.value : failed;
        const outcome = merge(s, batch, r, newDrafts);
        if (outcome === "limited") { retryFirst.push(...batch); rateLimited = true; }
        else if (outcome === "rejected") { pending.push(...batch); failedBatches++; }
        else if (outcome === "unavailable") {
          retryFirst.push(...batch);
          setNote(`${PROVIDERS[s.p].label} is temporarily unavailable and has been skipped for this run. Other working writers continue; your drafts are kept.`);
        }
        else if (outcome === "error") { pending.push(...batch); if (!r.ok) setNote(r.error); halted = true; }
        else if (outcome === "empty") failedBatches++;
      }
      // A finished VPS job joins this checkpoint; its failures rest that lane and never stop the fast writers.
      if (vpsSlot && vps.batch && vps.result) {
        const outcome = merge(vpsSlot, vps.batch, vps.result, newDrafts);
        if (outcome === "limited" || outcome === "rejected" || outcome === "unavailable" || outcome === "error") pending.push(...vps.batch);
        if (outcome === "unavailable") setNote("VPS Gemma is temporarily unavailable and has been skipped for this run. Other working writers continue; your drafts are kept.");
        // A resting VPS counts as a limit, so a run with every other key spent still ends instead of circling.
        if (outcome === "limited") { rateLimited = true; if (!vps.result.ok) setNote(vps.result.error); }
        if (outcome === "written") vps.fails = 0;
        else if (outcome === "error" || outcome === "empty") {
          vps.fails++;
          coolWritingSlot(vpsSlot, 60_000);
          if (vps.fails >= 3) vpsSlot.dead = true;
        }
        vps.batch = null; vps.result = null; vps.flight = null;
      }
      // Rate-limited work is resumed first by the next ready key, preserving each rating once.
      pending.unshift(...retryFirst);
      fails = nextWritingFailures(fails, failedBatches, newDrafts.length > 0);
      stalled = nextStalledWaves(stalled, newDrafts.length > 0, rateLimited);
      if (stalled >= MAX_STALLED_WRITING_WAVES && !halted) {
        setNote("Every key stayed at its request limit for several minutes. Your progress is saved; resume the queue later.");
        halted = true;
      }
      setReviews([...resultsRef.current]);
      await saveProgress(job, "running", written, unwritten(), newDrafts);
      setProgress(`${written} of ${totalN} reviews`);
      if (halted) break;
    }
    // Stopping does not wait minutes for the VPS: its unmerged work goes back to the queue and its late answer is dropped.
    if (vps.batch) { pending.push(...vps.batch); vps.batch = null; }
    const complete = !stop.current && pending.length === 0;
    await saveProgress(job, complete ? "done" : "stopped", written, [...pending]);
    if (!complete && fails >= 80) setNote("Rudra couldn't finish the remaining reviews. Your completed reviews are kept; adjust the brief before trying again.");
    if (!complete && !stop.current && !slots.some((s) => !s.dead)) setNote("Writing paused because no working writer remains in this run: services were unavailable or keys were rejected for credentials, credits or access. Your progress is saved; no retry is running. Resume later to check them again.");
    return complete;
  }

  async function generate() {
    if (busy || saving || quickStopping) return;
    if (queueRef.current.some(isPendingQueueJob) && !selectedQueueJobs(queueRef.current, 'foreground').length) {
      setNote('Select a waiting queue to write now.'); return;
    }
    stop.current = false; setNote("");
    setBusy("writing");
    try {
    const unfinishedSave = unsavedCheckpoint.current;
    if (unfinishedSave) await saveProgress(unfinishedSave.job, "stopped", unfinishedSave.written, unfinishedSave.remaining, unfinishedSave.drafts);
    setProgress("Checking saved drafts for duplicates…");
    const restored = await loadDraftHistory(offset => history({ data: { offset } }));
    if (stop.current) return;
    setProgress("");
    const run = newGenerationRun(restored);
    acceptedRef.current = run.duplicatePool;
    resultsRef.current = run.results;
    setReviews([]);
    let jobs = selectedQueueJobs(queueRef.current, 'foreground');
    if (!jobs.length) {
      if (!selected.length) { setNote("Select at least one product."); return; }
      const j = snapshot(); await createJob({ data: j }); queueRef.current = [...queueRef.current, j]; setQueue([...queueRef.current]); jobs = [j];
    }
    let complete = true;
    for (const j of jobs) {
      if (stop.current) { complete = false; break; }
      const ok = await runJob(j);
      if (!ok) { complete = false; break; }
    }
    if (complete && !stop.current) setNote(`Rudra finished — ${resultsRef.current.length} new unique reviews.`);
    } catch (failure) {
      stop.current = true;
      if (failure instanceof Error && failure.message.includes('already running')) {
        setNote(failure.message);
      } else if (resultsRef.current.length) {
        setNote(unsavedCheckpoint.current
          ? "Saving paused. Keep this page open and use Save current drafts to retry saving your current drafts."
          : "The run stopped. Your current drafts are still shown here; check Saved drafts before reloading.");
      } else {
        setNote(unsavedCheckpoint.current
          ? "Queue progress could not be saved. No new drafts were written in this run. Your previously saved drafts are unchanged."
          : "The run could not start or continue. No new drafts were written in this run. Your previously saved drafts are unchanged.");
      }
      for (const j of queueRef.current.filter(j => j.state === "running")) patchJob(j.id, { state: "stopped" });
    } finally { setBusy(""); setProgress(""); void queryClient.invalidateQueries({ queryKey: ["private-workspace"] }); }
  }

  async function saveCurrentDrafts() {
    setSaving(true);
    try {
      const unfinishedSave = unsavedCheckpoint.current;
      if (unfinishedSave) await saveProgress(unfinishedSave.job, "stopped", unfinishedSave.written, unfinishedSave.remaining, unfinishedSave.drafts);
      const settings = snapshot();
      const group = draftSaveGroupSize(settings);
      for (let offset = 0; offset < reviews.length; offset += group) await saveDrafts({ data: { drafts: reviews.slice(offset, offset + group), settings } });
      await queryClient.invalidateQueries({ queryKey: ["private-drafts"] }); setNote("Current drafts saved privately.");
      return true;
    } catch { setNote("The drafts could not be saved. Keep this page open and try again."); return false; }
    finally { setSaving(false); }
  }

  function exportXlsx() {
    const ws = XLSX.utils.json_to_sheet(draftExportRows(reviews));
    ws["!cols"] = [{ wch: 5 }, { wch: 7 }, { wch: 35 }, { wch: 90 }, { wch: 20 }, { wch: 30 }, { wch: 14 }, { wch: 16 }];
    const wb = XLSX.utils.book_new(); XLSX.utils.book_append_sheet(wb, ws, "Private AI Drafts");
    XLSX.writeFile(wb, `mirage-private-drafts-${reviews.length}.xlsx`);
  }

  const loadCatalog = useServerFn(listShopifyProducts);
  const findProducts = useServerFn(findShopProducts);
  async function fetchShopifyCatalog(names: string[]): Promise<CatalogProductRef[]> {
    const localRefs: CatalogProductRef[] = products
      .filter((p) => p.shopifyId != null || p.handle)
      .map((p, idx) => ({ id: p.shopifyId ?? idx + 1, externalId: p.shopifyId ?? null, title: p.name, handle: p.handle ?? "" }));
    try {
      const saved = await findProducts({ data: { names } });
      const remote = saved.saved ? saved.products : (await loadCatalog()).products;
      return [...remote, ...localRefs];
    } catch {
      return localRefs;
    }
  }

  const total = selected.length * perProduct;
  const pendingCount = queue.filter(isPendingQueueJob).length;
  const foregroundJobs = selectedQueueJobs(queue, 'foreground');
  const foregroundTotal = foregroundJobs.reduce((sum, job) => sum + job.products.length * job.perProduct, 0);
  const foregroundDrafts = pendingCount ? foregroundTotal : total;
  const queueLocked = saving || !!busy || quickStopping;
  const researched = products.filter((p) => selected.includes(p.name) && p.state === "done").length;
  const avg = reviews.length ? reviews.reduce((a, r) => a + r.rating, 0) / reviews.length : 0;
  const shown = products.filter((p) => p.name.toLowerCase().includes(filter.toLowerCase()));
  const stage = busy === "writing" || reviews.length ? 4 : researched ? 3 : selected.length ? 2 : 1;

  return (
    <div className="min-h-screen bg-background text-foreground">
      <header className="topbar">
        <div className="flex items-center gap-3">
          <span className="wordmark">MIRAGE</span>
          <span className="h-4 w-px bg-border" />
          <span className="eyebrow">Review Atelier</span>
        </div>
        <div className="flex flex-wrap items-center gap-2"><Button asChild variant="ghost"><Link to="/drafts">Saved drafts</Link></Button><Button asChild variant="ghost"><Link to="/keys">Keys</Link></Button><Button variant="ghost" onClick={() => supabase.auth.signOut()}>Sign out</Button><button type="button" className="made-by" aria-expanded={showQuickStop} aria-controls="rudra-quick-stop" onClick={() => setShowQuickStop(value => !value)}>Made by <b>Rudra</b></button>
          {showQuickStop && <Button id="rudra-quick-stop" variant="destructive" disabled={quickStopping || saving} onClick={quickStopAndSave}>{quickStopping ? 'Stopping and saving…' : 'Stop all queues & save drafts'}</Button>}
        </div>
      </header>

      <section className="px-6 pb-12 pt-16 md:px-14">
        <p className="eyebrow">Private AI-generated drafts</p>
        <h1 className="mt-5 max-w-4xl font-display text-5xl leading-[1.02] md:text-[5.5rem]">
          Mirage Review <em className="text-mirage">Atelier</em>
        </h1>
        <p className="mt-6 max-w-3xl text-sm text-muted-foreground">AI-generated writing samples for private internal reference only. Names and purchase stories are fictional, not customer feedback. Do not publish as customer reviews.</p>
        <ol className="flow-rail mt-12">
          {["Source products", "Rudra researches", "Your brief & tags", "Rudra writes"].map((t, i) => (
            <li key={t} className={stage > i ? "is-on" : ""}><span>0{i + 1}</span>{t}</li>
          ))}
        </ol>
      </section>

      <main className="grid gap-8 border-t border-border px-6 py-12 md:px-14 lg:grid-cols-[440px_1fr]">
        <aside className="min-w-0 space-y-6">
          <Step n="↗" title="Tell Rudra">
            <label className="label" htmlFor="direct-instruction">Your instructions</label>
            <textarea id="direct-instruction" className="field min-h-32 leading-relaxed" maxLength={6000} disabled={!!busy}
              placeholder="Write 100 per product, mostly short gifting stories. Choose the Mirage tags and brief, and research materials, size and what fits inside."
              value={directInstruction} onChange={(e) => { setDirectInstruction(e.target.value); setPlanReady(false); }} />
            <Button variant="outline" className="w-full" disabled={!!busy || !directInstruction.trim()} onClick={prepareDirectBrief}>
              {busy === "planning" ? "Rudra is processing…" : "Prepare my brief"}<ArrowRight />
            </Button>
            {planReady && <p role="status" className="text-sm text-muted-foreground">Brief ready · {perProduct} per product · {tags.length} Mirage tags</p>}
          </Step>
          <Step n="01" title="Source" hint="Paste a product or collection page — Rudra pulls every product name.">
            <div className="flex gap-2">
              <input className="field" placeholder="themirage.store/collections/…" value={pageUrl} onChange={(e) => setPageUrl(e.target.value)} onKeyDown={(e) => e.key === "Enter" && readPage()} />
              <button className="btn-ink shrink-0" disabled={!!busy} onClick={readPage}>Fetch</button>
            </div>
            <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />or a house<span className="h-px flex-1 bg-border" /></div>
            <div className="flex flex-wrap gap-2">
              {Object.keys(BRANDS).map((b) => <button key={b} className={`chip ${brand === b ? "chip-on" : ""}`} onClick={() => chooseBrand(b)}>{b}</button>)}
            </div>
            <div className="rounded-xl border border-border bg-background">
              <div className="flex items-center gap-2 border-b border-border px-3 py-2">
                <input className="w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground" placeholder={`Search ${products.length} products`} value={filter} onChange={(e) => setFilter(e.target.value)} />
                <button className="link-under shrink-0 text-xs" onClick={() => setSelected(products.map((p) => p.name))}>All</button>
                <button className="link-under shrink-0 text-xs" onClick={() => setSelected([])}>None</button>
              </div>
              <ul className="max-h-72 overflow-auto p-1.5">
                {shown.map((p) => (
                  <li key={p.name}>
                    <div className="prod-row">
                      <input type="checkbox" checked={selected.includes(p.name)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.name] : selected.filter((x) => x !== p.name))} />
                      <span className="flex-1 truncate">{p.name}</span>
                      {p.state === "researching" && <span className="rudra-orb small" />}
                      {p.state === "done" && <button className="dossier-btn" onClick={() => setOpenDossier(openDossier === p.name ? null : p.name)}>Notes</button>}
                      {p.state === "failed" && <Button variant="ghost" size="sm" className="h-auto px-1 py-0 text-[11px] text-destructive" disabled={!!busy} aria-label={`Retry research for ${p.name}`} onClick={async () => { stop.current = false; setNote(""); await researchAll([p.name]); setBusy(""); }}>Retry</Button>}
                    </div>
                    {openDossier === p.name && p.dossier && <p className="dossier">{p.dossier}</p>}
                  </li>
                ))}
              </ul>
            </div>
            <div className="flex gap-2">
              <input className="field" placeholder="Add a product by name" value={newProduct} onChange={(e) => setNewProduct(e.target.value)} />
              <button className="btn-line shrink-0" onClick={() => { const n = newProduct.trim(); if (n && !products.some((p) => p.name === n)) { setProducts([...products, { name: n, info: "" }]); setSelected([...selected, n]); } setNewProduct(""); }}>Add</button>
            </div>
          </Step>

          <Step n="02" title="Research" hint="Rudra studies each product — materials, size, details, what owners love — and uses it in the reviews.">
            <div className="flex items-center justify-between rounded-xl bg-muted px-4 py-3 text-sm">
              <span><b className="font-semibold">{researched}</b> / {selected.length} selected researched</span>
              <button className="link-under text-sm" disabled={!!busy || !selected.length} onClick={async () => { stop.current = false; await researchAll(selected); setBusy(""); }}>Research now</button>
            </div>
            <p className="text-xs text-muted-foreground">Happens automatically before writing.</p>
            <label className="label" htmlFor="research-priorities">Research priorities</label>
            <textarea id="research-priorities" className="field min-h-24" maxLength={2000} value={researchInstructions} onChange={(e) => setResearchInstructions(e.target.value)} placeholder="Materials, size, fit, capacity and practical details…" />
          </Step>

          <Step n="03" title="Brief" hint="Tell Rudra what you want, or start from a package.">
            <div className="flex flex-wrap gap-2">
              {REQUIREMENT_PACKAGES.map((p) => <button key={p.name} className={`chip ${pkg === p.name ? "chip-on" : ""}`} onClick={() => { setPkg(p.name); setReq(p.text); }}>{p.name}</button>)}
              <button className={`chip ${pkg === "custom" ? "chip-on" : ""}`} onClick={() => { setPkg("custom"); setReq(""); }}>Write my own</button>
            </div>
            <textarea className="field min-h-32 leading-relaxed" placeholder="e.g. Mostly gifts for wives, mention wedding season, keep it short…" value={req} onChange={(e) => { setReq(e.target.value); setPkg("custom"); }} />
            <div>
              <p className="label">Mirage touch <span className="font-normal text-muted-foreground">— Rudra weaves these in naturally</span></p>
              <TagEditor tags={tags} setTags={setTags} />
            </div>
            <div>
              <p className="label">Don't use <span className="font-normal text-muted-foreground">— Rudra avoids these words and anything like them</span></p>
              <TagEditor tags={banned} setTags={setBanned} />
            </div>
          </Step>

          <Step n="04" title="Compose">
            <div>
              <label className="label" htmlFor="reviews-per-product">Reviews per product · 1–1000</label>
              <div className="flex flex-wrap items-center gap-2">
                {[1, 40, 50, 75, 100].map((n) => <Button type="button" variant={perProduct === n ? "default" : "outline"} size="sm" key={n} aria-pressed={perProduct === n} className="min-w-9" onClick={() => setPerProduct(n)}>{n}</Button>)}
                <input id="reviews-per-product" className="field w-24 text-center" type="number" min={1} max={1000} step={1} value={perProduct} onChange={(e) => setPerProduct(normalizeReviewCount(Number(e.target.value)))} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <label className="label">Length
                <select className="field mt-1.5" value={st.length} onChange={(e) => setSt({ ...st, length: e.target.value as Settings["length"] })}>
                  <option value="mixed">Mixed</option><option value="short">Short</option><option value="medium">Medium</option><option value="long">Long</option>
                </select>
              </label>
              <label className="label">Emojis
                <select className="field mt-1.5" value={st.emoji} onChange={(e) => setSt({ ...st, emoji: e.target.value as Settings["emoji"] })}>
                  <option value="none">None</option><option value="few">Rare</option><option value="some">Some</option>
                </select>
              </label>
              <label className="label">Names
                <select className="field mt-1.5" value={st.names} onChange={(e) => setSt({ ...st, names: e.target.value as Settings["names"] })}>
                  <option value="indian">Indian</option><option value="global">Global</option><option value="first">First name only</option><option value="anonymous">“Customer”</option>
                </select>
              </label>
              <label className="label">Headings
                <select className="field mt-1.5" value={st.headings} onChange={(e) => setSt({ ...st, headings: e.target.value as Settings["headings"] })}>
                  <option value="always">Always</option><option value="mixed">Some</option><option value="never">None</option>
                </select>
              </label>
              <label className="label col-span-2">Store name
                <input className="field mt-1.5" value={st.storeName} onChange={(e) => setSt({ ...st, storeName: e.target.value })} />
              </label>
            </div>
            <div className="mix-bar"><span style={{ width: "80%" }} /><span style={{ width: "16%" }} /><span style={{ width: "4%" }} /></div>
            <p className="-mt-2 flex justify-between text-[11px] text-muted-foreground"><span>80% · 4–5★</span><span>16% · 3–3.5★</span><span>4% · 1–2.5★</span></p>
            {busy === "writing" || busy === "researching"
              ? <button className="btn-line w-full py-4" onClick={() => { stop.current = true; }}>Stop Rudra</button>
              : <>
                  <Button variant="outline" className="w-full" disabled={saving || !!busy || !selected.length} onClick={addToQueue}>+ Add these products to queue</Button>
                  <Button className="w-full whitespace-normal" disabled={queueLocked || (pendingCount > 0 && foregroundJobs.length === 0)} onClick={generate}>Write now · {foregroundDrafts.toLocaleString()} drafts</Button>
                </>}
            <KeyLimits />
            {(keyCounts?.vps ?? 0) > 0 && <p className="text-xs text-muted-foreground">VPS Gemma connected · gemma3:4b writes private AI drafts non-stop alongside your other writers, without holding them back.</p>}
            {queue.length > 0 && (
              <QueueEditor jobs={queue} disabled={queueLocked} onChange={arrangeQueue} onRemove={removeJobs} />
            )}
          </Step>
        </aside>

        <section className="min-w-0">
          <div className="output-bar">
            <div className="flex items-baseline gap-6">
              <p className="font-display text-5xl leading-none">{reviews.length}<span className="text-2xl text-muted-foreground"> drafts</span></p>
              {avg > 0 && <p className="eyebrow">avg {avg.toFixed(2)} ★</p>}
            </div>
            <div className="flex flex-wrap items-center gap-4">
              {reviews.length > 0 && !busy && <button className="link-under text-sm" onClick={() => { resultsRef.current = []; setReviews([]); }}>Clear</button>}
              <Button variant="outline" disabled={!reviews.length || saving || !!busy} onClick={saveCurrentDrafts}>{saving ? "Saving…" : "Save current drafts"}</Button>
              <CsvDownload reviews={reviews} loadCatalog={fetchShopifyCatalog} label="Download CSV" />
              <CsvDownload reviews={reviews} loadCatalog={fetchShopifyCatalog} label="CSV per product" perProduct />
              <Button variant="outline" disabled={!reviews.length} onClick={exportXlsx}>Download Excel</Button>
            </div>
          </div>
          {busy && <RudraStatus lines={busy === "planning" ? ["Rudra is processing", "Rudra is preparing your brief"] : busy === "reading" ? ["Rudra is reading the page", "Rudra is collecting products"] : busy === "researching" ? RESEARCH : WRITING} sub={progress} />}
          {note && !busy && <p className="mb-6 text-sm text-muted-foreground">{note}</p>}
          {!reviews.length && !busy && (
            <div className="empty-state">
              <p className="font-display text-3xl">Nothing written yet.</p>
              <p className="mt-2 max-w-sm text-sm text-muted-foreground">Pick your products, set the brief and tags, then ask Rudra to write. Reviews appear here as they're ready.</p>
            </div>
          )}
          <div className="grid gap-5">
            {reviews.map((r) => <DraftEntry key={r.id} draft={r} />)}
          </div>
        </section>
      </main>

      <footer className="flex flex-col items-center gap-2 border-t border-border px-6 py-10 text-center">
        <span className="wordmark text-base">MIRAGE</span>
        <p className="text-xs text-muted-foreground">Review Atelier · Made with care by <b className="text-foreground">Rudra</b></p>
      </footer>
    </div>
  );
}
