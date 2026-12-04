import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { ArrowRight, CircleAlert, Clapperboard, FileVideo, Gamepad2, Mic, Radio, Sparkles, Users } from "lucide-react";
import { Modal } from "@kit/feedback";
import { Alert, Segmented, TextArea } from "@kit/ui";
import { cx, errorText, fmtBytes, fmtDuration, navigate, useStored } from "@kit/lib";
import { api, jobHref, type Background, type ClipLength, type Focus, type FocusMode, type JobOptions, type Probe, type VideoType } from "../api";
import { Button, StatusBadge } from "./ui";

export type NewSource = { kind: "url"; url: string } | { kind: "file"; file: File };

const FOCUS_MAX = 500;
const FOCUS_EXAMPLES = ["the funniest fails", "every time they talk about money", "the plane landing and the crash"];

const TYPES: { value: VideoType; label: string; hint: string; icon: ReactNode }[] = [
  { value: "gameplay", label: "Gameplay + facecam", hint: "Streams, let's plays, screen recordings with a cam box. The facecam gets its own spot.",
    icon: <Gamepad2 className="size-5" /> },
  { value: "talking", label: "Vlog / challenge", hint: "People on camera, like MrBeast-style videos. Follows faces, no facecam box.",
    icon: <Users className="size-5" /> },
  { value: "podcast", label: "Podcast / interview", hint: "People talking at a table or on a call. Follows whoever is on screen.",
    icon: <Mic className="size-5" /> },
  { value: "other", label: "Something else", hint: "Tutorials, documentaries, mixed footage. Follows faces, centre crop otherwise.",
    icon: <Clapperboard className="size-5" /> },
];

const GAME_WORDS = /\b(gameplay|gaming|let'?s ?play|playthrough|walkthrough|speedrun|minecraft|fortnite|valorant|gta|roblox|warzone|stream|vod)\b/i;

function CamPreview({ layout, active }: { layout: "pip" | "split"; active: boolean }) {
  return (
    <div className={cx("relative aspect-[9/16] w-11 shrink-0 overflow-hidden rounded-md border bg-fg/10", active ? "border-accent" : "border-line-strong")}>
      {layout === "split" ? (
        <div className="absolute inset-x-0 top-0 h-[28%] bg-accent/45" />
      ) : (
        <div className="absolute top-[7%] right-[6%] h-[16%] w-[46%] rounded-[3px] bg-accent/55" />
      )}
    </div>
  );
}

function Choice({ active, onClick, children, className }: { active: boolean; onClick: () => void; children: ReactNode; className?: string }) {
  return (
    <button type="button" role="radio" aria-checked={active} onClick={onClick}
      className={cx("rounded-xl border p-3 text-left transition focus-visible:outline-2 focus-visible:outline-accent",
        active ? "border-accent bg-accent-soft/60 ring-1 ring-accent" : "border-line bg-surface hover:border-line-strong hover:bg-surface-2",
        className)}>
      {children}
    </button>
  );
}

function Section({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <section>
      <div className="mb-2 flex items-baseline justify-between gap-3">
        <h3 className="text-xs font-medium tracking-wide text-muted uppercase">{title}</h3>
        {hint && <span className="text-xs text-faint">{hint}</span>}
      </div>
      {children}
    </section>
  );
}

const fmtCount = (n: number | null) =>
  n == null ? null : `${new Intl.NumberFormat(undefined, { notation: "compact", maximumFractionDigits: 1 }).format(n)} views`;
const fmtUpload = (d: string | null) =>
  d && /^\d{8}$/.test(d) ? new Date(+d.slice(0, 4), +d.slice(4, 6) - 1, +d.slice(6, 8)).toLocaleDateString(undefined, { dateStyle: "medium" }) : null;

/** The video's card at the top: thumbnail, title, channel and facts (a link's details, or a local file's). */
function VideoCard({ source, probe, loading }: { source: NewSource; probe: Probe | null; loading: boolean }) {
  const fileUrl = useMemo(() => (source.kind === "file" ? URL.createObjectURL(source.file) : null), [source]);
  const [fileSecs, setFileSecs] = useState<number | null>(null);
  useEffect(() => () => { if (fileUrl) URL.revokeObjectURL(fileUrl); }, [fileUrl]);

  if (source.kind === "url" && loading) {
    return (
      <div className="flex gap-4">
        <div className="shimmer aspect-video w-44 shrink-0 rounded-xl sm:w-56" />
        <div className="flex-1 space-y-2 pt-1">
          <div className="shimmer h-4 w-full rounded" />
          <div className="shimmer h-4 w-2/3 rounded" />
          <div className="shimmer h-3 w-1/3 rounded" />
          <p className="pt-1 text-xs text-faint">Looking up the video…</p>
        </div>
      </div>
    );
  }
  const facts = source.kind === "file"
    ? [fmtBytes(source.file.size), fileSecs ? fmtDuration(fileSecs) : null]
    : probe
      ? [probe.duration ? fmtDuration(probe.duration) : null, fmtCount(probe.view_count), fmtUpload(probe.upload_date),
         probe.chapters ? `${probe.chapters} chapters` : null, probe.categories[0] ?? null]
      : [];
  const title = source.kind === "file" ? source.file.name : probe?.title ?? source.url;
  return (
    <div className="flex flex-col gap-4 sm:flex-row">
      <div className="relative aspect-video w-full shrink-0 overflow-hidden rounded-xl border border-line bg-surface-2 sm:w-56">
        {source.kind === "file" && fileUrl ? (
          <video src={`${fileUrl}#t=1`} muted preload="metadata" playsInline className="size-full object-cover"
            onLoadedMetadata={(e) => setFileSecs(e.currentTarget.duration)} />
        ) : probe?.thumbnail ? (
          <img src={probe.thumbnail} alt="" className="size-full object-cover" referrerPolicy="no-referrer" />
        ) : (
          <div className="grid size-full place-items-center text-faint"><FileVideo className="size-6" /></div>
        )}
        {probe?.is_live && (
          <span className="absolute top-2 left-2 inline-flex items-center gap-1 rounded-md bg-err px-1.5 py-0.5 text-[11px] font-semibold text-white">
            <Radio className="size-3" /> LIVE
          </span>
        )}
      </div>
      <div className="min-w-0 flex-1">
        <p className="line-clamp-2 text-[15px] leading-snug font-semibold tracking-tight">{title}</p>
        {probe?.channel && <p className="mt-1 text-sm text-muted">{probe.channel}</p>}
        {source.kind === "file" && <p className="mt-1 text-sm text-muted">Video file from this computer</p>}
        <p className="mt-1.5 flex flex-wrap gap-x-2 text-xs text-faint">
          {facts.filter(Boolean).map((f, i) => <span key={i}>{i > 0 && "· "}{f}</span>)}
        </p>
        {probe?.description && <p className="mt-2 line-clamp-2 text-xs leading-relaxed text-muted">{probe.description}</p>}
      </div>
    </div>
  );
}

/** Opens when a link is pasted (or a file picked): shows what the video is and asks how to cut it. */
export function NewProjectDialog({ source, onClose, onStart, busy, error }: {
  source: NewSource | null;
  onClose: () => void;
  onStart: (focus: Focus | null, options: JobOptions) => void;
  busy: boolean;
  error: string | null;
}) {
  const [probe, setProbe] = useState<Probe | null>(null);
  const [probeErr, setProbeErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [type, setType] = useState<VideoType | null>(null);
  const [camLayout, setCamLayout] = useStored<"pip" | "split">("new.camLayout", "pip");
  const [background, setBackground] = useStored<Background>("new.background", "blur");
  const [length, setLength] = useStored<ClipLength | "auto">("new.clipLength", "auto");
  const [count, setCount] = useStored<string>("new.maxClips", "auto");
  const [focusText, setFocusText] = useState("");
  const [focusMode, setFocusMode] = useState<FocusMode>("prefer");

  useEffect(() => {
    setProbe(null);
    setProbeErr(null);
    setType(null);
    setFocusText("");
    if (!source) return;
    if (source.kind === "file") {
      if (GAME_WORDS.test(source.file.name)) setType("gameplay");
      return;
    }
    let live = true;
    setLoading(true);
    api.probe(source.url).then(
      (p) => { if (live) { setProbe(p); setType(p.suggested_type); } },
      (e) => live && setProbeErr(errorText(e)),
    ).finally(() => live && setLoading(false));
    return () => { live = false; };
  }, [source]);

  const close = useCallback(() => { if (!busy) onClose(); }, [busy, onClose]);  // stable: Modal refocuses when it changes
  const existing = probe?.job ?? null;
  const ready = !!source && !!type && !loading && !probeErr && !existing;

  function start() {
    if (!ready || !type) return;
    const focus = focusText.trim() ? { text: focusText.trim(), mode: focusMode } : null;
    onStart(focus, {
      video_type: type,
      screen_layout: type === "gameplay" ? camLayout : undefined,
      background,
      clip_length: length === "auto" ? undefined : length,
      max_clips: count === "auto" ? undefined : Number(count),
    });
  }

  const footer = existing ? (
    <>
      <Button variant="ghost" onClick={onClose}>Cancel</Button>
      <Button onClick={() => navigate(jobHref(existing.id))}>Open project <ArrowRight className="size-4" /></Button>
    </>
  ) : (
    <>
      <span className="mr-auto text-xs text-faint">
        {!type && !loading && !probeErr ? "Choose what kind of video this is" : "You can still change the layout later, per video"}
      </span>
      <Button variant="ghost" onClick={onClose} disabled={busy}>Cancel</Button>
      <Button onClick={start} disabled={!ready} loading={busy}>
        {source?.kind === "file" ? "Upload & generate" : "Generate shorts"} {!busy && <ArrowRight className="size-4" />}
      </Button>
    </>
  );

  return (
    <Modal open={!!source} onClose={close} title="New project" wide footer={footer}>
      {source && (
        <div className="space-y-6">
          <VideoCard source={source} probe={probe} loading={loading} />

          {probeErr && (
            <Alert><span className="inline-flex items-start gap-2"><CircleAlert className="mt-0.5 size-4 shrink-0" />{probeErr}</span></Alert>
          )}
          {existing && (
            <div className="flex flex-wrap items-center gap-3 rounded-xl border border-line bg-surface-2 px-3.5 py-3 text-sm">
              <span className="font-medium">This video is already a project.</span>
              <StatusBadge job={existing} />
              <span className="basis-full text-xs text-muted">Open it to review its clips; its layout can be changed there.</span>
            </div>
          )}

          {!existing && !probeErr && !loading && (
            <>
              <Section title="What kind of video is this?" hint={probe ? "Suggested from the title and category" : undefined}>
                <div role="radiogroup" className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  {TYPES.map((t) => (
                    <Choice key={t.value} active={type === t.value} onClick={() => setType(t.value)}>
                      <div className="flex items-start gap-3">
                        <span className={cx("mt-0.5", type === t.value ? "text-accent" : "text-muted")}>{t.icon}</span>
                        <span className="min-w-0">
                          <span className="flex items-center gap-2 text-sm font-medium">
                            {t.label}
                            {probe?.suggested_type === t.value && (
                              <span className="rounded-md bg-accent-soft px-1.5 py-px text-[10px] font-semibold tracking-wide text-accent uppercase">Suggested</span>
                            )}
                          </span>
                          <span className="mt-0.5 block text-xs leading-relaxed text-muted">{t.hint}</span>
                        </span>
                      </div>
                    </Choice>
                  ))}
                </div>
              </Section>

              {type === "gameplay" && (
                <Section title="Facecam layout">
                  <div role="radiogroup" className="grid grid-cols-2 gap-2">
                    {([["pip", "Corner cam", "Gameplay fills the frame, cam in a top corner"],
                       ["split", "Stacked", "Cam panel on top, gameplay underneath"]] as const).map(([v, label, hint]) => (
                      <Choice key={v} active={camLayout === v} onClick={() => setCamLayout(v)}>
                        <div className="flex items-center gap-3">
                          <CamPreview layout={v} active={camLayout === v} />
                          <span>
                            <span className="block text-sm font-medium">{label}</span>
                            <span className="block text-xs leading-relaxed text-muted">{hint}</span>
                          </span>
                        </div>
                      </Choice>
                    ))}
                  </div>
                </Section>
              )}

              <div className="grid gap-5 sm:grid-cols-2">
                <Section title="Clip length">
                  <Segmented<ClipLength | "auto"> value={length} onChange={setLength} options={[
                    { value: "auto", label: "Default", hint: "The range in Settings (15–50 s unless changed)" },
                    { value: "short", label: "15–35 s", hint: "Short and punchy" },
                    { value: "long", label: "30–60 s", hint: "Room for a story" },
                  ]} />
                </Section>
                <Section title="How many clips">
                  <Segmented<string> value={count} onChange={setCount} options={[
                    { value: "auto", label: "Auto", hint: "Every good moment (up to the Settings limit)" },
                    { value: "5", label: "5" },
                    { value: "10", label: "10" },
                    { value: "20", label: "20" },
                  ]} />
                </Section>
              </div>

              <Section title="Background">
                <Segmented<Background> value={background} onChange={setBackground} options={[
                  { value: "blur", label: "Blur", hint: "A blurred copy of the video behind it" },
                  { value: "tweet", label: "Tweet card", hint: "The clip inside a tweet card with the hook as the text (Channel card in Settings)" },
                ]} />
              </Section>

              <Section title="What should the shorts be about?" hint="Optional">
                <TextArea value={focusText} onChange={(e) => setFocusText(e.target.value.slice(0, FOCUS_MAX))} rows={2}
                  placeholder={`e.g. ${FOCUS_EXAMPLES.join(", ")}`} aria-label="Focus note" />
                {focusText.trim() && (
                  <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
                    <Segmented<FocusMode> value={focusMode} onChange={setFocusMode} options={[
                      { value: "prefer", label: "These first", hint: "These moments first, plus the video's other strong moments" },
                      { value: "only", label: "Only these", hint: "Just these moments (if nothing matches, you still get the best ones)" },
                    ]} />
                    <span className="inline-flex items-center gap-1 font-mono text-[11px] text-faint"><Sparkles className="size-3" />{focusText.length}/{FOCUS_MAX}</span>
                  </div>
                )}
              </Section>
            </>
          )}

          {error && <Alert>{error}</Alert>}
        </div>
      )}
    </Modal>
  );
}
