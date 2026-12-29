"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore, type PointerEvent as RPE, type ReactNode } from "react";
import type { Quality } from "@/game/engine/engine";
import { Game, type MiniGame, type Ui } from "@/game/game";
import { DAY_NAMES, DEBT, LAST_DAY, clock, objectives, type GameState, type Need, type NpcId } from "@/game/state";
import { ENDINGS, LETTERS, PEOPLE, type EndingId, type LetterId } from "@/game/story";

const Ctx = createContext<Game | null>(null);
const useGame = () => useContext(Ctx)!;
function useUi<T>(sel: (u: Ui) => T): T {
  const g = useGame();
  return useSyncExternalStore(g.subscribe, () => sel(g.get()));
}

const startQuality = (): Quality => {
  const q = new URLSearchParams(location.search).get("q") ?? localStorage.getItem("saltmere-quality");
  if (q === "low" || q === "medium" || q === "high") return q;
  return matchMedia("(pointer: coarse)").matches ? "low" : "medium";
};
const isTouch = () => matchMedia("(pointer: coarse)").matches;

export default function GameView() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const [game] = useState(() => new Game());
  const [quality] = useState(startQuality);

  useEffect(() => {
    const g = game;
    void g.boot(canvas.current!, quality);
    if (new URLSearchParams(location.search).has("debug")) (window as unknown as { game: Game }).game = g;
    return () => g.dispose();
  }, [game, quality]);

  return (
    <main className="fixed inset-0 select-none overflow-hidden">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" aria-label="Saltmere, 3D view" />
      <Ctx.Provider value={game}>
        <Controls />
        <Screens quality={quality} />
      </Ctx.Provider>
    </main>
  );
}

function Screens({ quality }: { quality: Quality }) {
  const screen = useUi((u) => u.screen);
  const fade = useUi((u) => u.fade);
  const card = useUi((u) => u.card);
  return (
    <>
      {screen === "play" && <Hud />}
      {screen === "ending" && <EndingScreen />}
      {screen === "title" && <Title quality={quality} />}
      <div className={`pointer-events-none absolute inset-0 z-40 grid place-items-center bg-ink transition-opacity duration-500 ${fade ? "opacity-100" : "opacity-0"}`} aria-hidden={!fade}>
        {card && (
          <div className="rise px-6 text-center" role="status">
            <p className="font-serif text-5xl sm:text-6xl">{card.title}</p>
            <p className="mt-4 text-lg text-tide">{card.sub}</p>
          </div>
        )}
      </div>
      {screen === "loading" && <Loading />}
    </>
  );
}

function Loading() {
  const p = useUi((u) => u.progress);
  const error = useUi((u) => u.error);
  return (
    <div className="absolute inset-0 z-50 grid place-items-center bg-ink px-6">
      <div className="w-full max-w-sm text-center">
        <p className="font-serif text-5xl">Saltmere</p>
        {error ? (
          <p className="mt-6 text-balance text-bone/80" role="alert">
            {error}
          </p>
        ) : (
          <>
            <div className="mt-8 h-1 overflow-hidden rounded-full bg-deep" role="progressbar" aria-valuenow={Math.round(p * 100)} aria-valuemin={0} aria-valuemax={100} aria-label="Loading">
              <div className="h-full bg-lamp transition-[width] duration-300" style={{ width: `${p * 100}%` }} />
            </div>
            <p className="mt-4 text-tide">{p > 0.96 ? "Lighting the harbour" : p > 0.5 ? "Waking everyone up" : "Building the town"}</p>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------------------------------- title --------------------------------- */
const btn = "rounded-md px-5 py-3 text-left text-lg font-semibold transition-colors";

function Title({ quality }: { quality: Quality }) {
  const g = useGame();
  const save = useUi((u) => u.save);
  const stats = useUi((u) => u.stats);
  const muted = useUi((u) => u.muted);
  const missing = useUi((u) => u.missing);
  const [page, setPage] = useState<"main" | "new" | "endings" | "options">("main");
  const [name, setName] = useState("");
  const [look, setLook] = useState<"m" | "f">("f");
  const found = stats?.found ?? [];
  const back = (
    <button className="mt-6 text-bone/80 underline underline-offset-4 hover:text-bone" onClick={() => setPage("main")}>
      Back
    </button>
  );
  return (
    <div className="absolute inset-0 z-30 overflow-y-auto bg-gradient-to-r from-ink/90 via-ink/50 to-transparent">
      <div className="flex min-h-full max-w-xl flex-col justify-end px-6 py-10 sm:px-14 sm:py-14">
        <h1 className={`font-serif leading-none transition-all ${page === "main" ? "text-7xl sm:text-8xl" : "text-4xl"}`}>Saltmere</h1>
        {page === "main" && (
          <div className="rise">
            <p className="mt-5 max-w-md text-lg leading-relaxed text-bone/90">You left this town eleven years ago, the night the lighthouse went dark. Now there&apos;s a house, a dog, a debt, and seven days until Lantern Night.</p>
            <div className="mt-8 flex max-w-xs flex-col gap-2">
              {save && (
                <button className={`${btn} bg-lamp text-ink hover:bg-bone`} onClick={() => void g.resume()}>
                  Continue
                  <span className="block text-sm font-medium opacity-75">
                    {save.name}, {DAY_NAMES[save.day - 1]} {clock(save.min)}
                  </span>
                </button>
              )}
              <button className={`${btn} ${save ? "bg-deep/80 hover:bg-deep" : "bg-lamp text-ink hover:bg-bone"}`} onClick={() => setPage("new")}>
                New life
              </button>
              <button className={`${btn} bg-deep/80 hover:bg-deep`} onClick={() => setPage("endings")}>
                Endings <span className="font-medium text-tide">{found.length} of {Object.keys(ENDINGS).length}</span>
              </button>
              <button className={`${btn} bg-deep/80 hover:bg-deep`} onClick={() => setPage("options")}>
                Options
              </button>
            </div>
            {missing > 0 && (
              <p className="mt-6 max-w-md text-sm leading-relaxed text-bone/60" title="Open the browser console for the list of files.">
                Running without the scanned art set: {missing} file{missing === 1 ? "" : "s"} are not on this server, so the town is drawn with built-in stand-ins. See README.md to install the full set.
              </p>
            )}
          </div>
        )}
        {page === "new" && (
          <form
            className="rise mt-6"
            onSubmit={(e) => {
              e.preventDefault();
              void g.start(name, look);
            }}
          >
            <label className="block text-lg" htmlFor="nm">
              What did your mother call you?
            </label>
            <input id="nm" autoFocus autoComplete="off" maxLength={18} value={name} onChange={(e) => setName(e.target.value)} placeholder="Robin" className="mt-2 w-full max-w-xs rounded-md border border-bone/30 bg-ink/70 px-4 py-3 font-serif text-2xl placeholder:text-bone/40" />
            <fieldset className="mt-6 flex max-w-xs gap-2">
              <legend className="mb-2 text-lg">Who gets off the bus?</legend>
              {(["f", "m"] as const).map((k) => (
                <label key={k} className={`flex-1 cursor-pointer rounded-md border px-4 py-3 text-center font-semibold has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-lamp ${look === k ? "border-lamp bg-lamp text-ink" : "border-bone/30 bg-ink/60"}`}>
                  <input type="radio" name="look" className="sr-only" checked={look === k} onChange={() => setLook(k)} />
                  {k === "f" ? "A woman" : "A man"}
                </label>
              ))}
            </fieldset>
            {save && <p className="mt-4 max-w-xs text-sm text-lamp">Starting again replaces your saved week.</p>}
            <button className={`${btn} mt-6 bg-lamp text-ink hover:bg-bone`}>Get off the bus</button>
            <div>{back}</div>
          </form>
        )}
        {page === "endings" && (
          <div className="rise mt-6">
            <ul className="scroll-slim max-h-[55dvh] space-y-3 overflow-y-auto pr-3">
              {(Object.keys(ENDINGS) as EndingId[]).map((id) => {
                const has = found.includes(id);
                const share = stats?.total ? Math.round(((stats.tally[id] ?? 0) / stats.total) * 100) : 0;
                return (
                  <li key={id} className="border-b border-bone/15 pb-3">
                    <p className={`font-serif text-xl ${has ? "text-lamp" : "text-bone/55"}`}>{has ? ENDINGS[id].title : "Not found yet"}</p>
                    <p className="text-bone/75">{has ? `Reached in ${share}% of all playthroughs` : ENDINGS[id].clue}</p>
                  </li>
                );
              })}
            </ul>
            {back}
          </div>
        )}
        {page === "options" && (
          <div className="rise mt-6 max-w-md">
            <p className="text-lg">Graphics</p>
            <div className="mt-2 flex gap-2">
              {(["low", "medium", "high"] as const).map((q) => (
                <button
                  key={q}
                  aria-pressed={q === quality}
                  className={`flex-1 rounded-md px-3 py-3 font-semibold capitalize ${q === quality ? "bg-lamp text-ink" : "bg-deep/80 hover:bg-deep"}`}
                  onClick={() => {
                    if (q === quality) return;
                    localStorage.setItem("saltmere-quality", q);
                    location.href = location.pathname;
                  }}
                >
                  {q}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-bone/70">Changing this reloads the town. High adds ambient occlusion and sharper reflections.</p>
            <button className={`${btn} mt-5 bg-deep/80 hover:bg-deep`} onClick={g.toggleMute}>
              Sound is {muted ? "off" : "on"}
            </button>
            <p className="mt-6 text-sm leading-relaxed text-bone/70">
              People and movement: Microsoft Rocketbox. Scanned props, surfaces and skies: Poly Haven. Trees: EZ-Tree. Photographs: Pexels.{" "}
              <a className="underline" href="/CREDITS.md" target="_blank" rel="noreferrer">
                Full credits
              </a>
            </p>
            {back}
          </div>
        )}
      </div>
    </div>
  );
}

/* ----------------------------------- HUD ---------------------------------- */
const NEEDS: [Need, string][] = [
  ["energy", "Energy"],
  ["hunger", "Food"],
  ["mood", "Mood"],
  ["hygiene", "Wash"],
];
const plate = "bg-ink/65 backdrop-blur-sm rounded-md";

function Hud() {
  const g = useGame();
  const s = useUi((u) => u.s);
  const prompt = useUi((u) => u.prompt);
  const goal = useUi((u) => u.goal);
  const dialog = useUi((u) => u.dialog);
  const letter = useUi((u) => u.letter);
  const journal = useUi((u) => u.journal);
  const paused = useUi((u) => u.paused);
  const mini = useUi((u) => u.mini);
  const toasts = useUi((u) => u.toasts);
  const [touch] = useState(isTouch);
  if (!s) return null;
  const clear = !dialog && !letter && !journal && !mini && !paused;
  return (
    <>
      <div className={`transition-opacity duration-300 ${dialog || letter ? "opacity-0" : ""}`}>
        <div className={`${plate} absolute left-3 top-3 px-4 py-2.5 sm:left-5 sm:top-5`}>
          <p className="font-serif text-2xl leading-tight tabular-nums">{clock(s.min)}</p>
          <p className="text-sm text-bone/80">
            {DAY_NAMES[s.day - 1]}
            {s.day < LAST_DAY ? `, ${LAST_DAY - s.day} to go` : ", Lantern Night"}
          </p>
          <p className="mt-1 font-semibold text-lamp tabular-nums">£{s.money}</p>
        </div>
        {goal && (
          <div className={`${plate} absolute left-3 top-[7.2rem] max-w-[12.75rem] px-4 py-2.5 sm:left-5 sm:top-[8rem] sm:max-w-xs`}>
            <p className="font-serif text-lg leading-snug">{goal.title}</p>
            <p className="mt-0.5 text-sm leading-snug text-bone/80">{goal.hint}</p>
          </div>
        )}
        <div className="absolute right-3 top-3 flex gap-2 sm:right-5 sm:top-5">
          <button className={`${plate} px-4 py-2.5 font-semibold hover:bg-deep`} onClick={g.toggleJournal}>
            Journal{!touch && <kbd className="ml-2 font-sans text-sm font-normal text-tide">J</kbd>}
          </button>
          <button className={`${plate} px-4 py-2.5 font-semibold hover:bg-deep`} onClick={g.togglePause}>
            Pause
          </button>
        </div>
        <dl className={`${plate} absolute grid gap-x-4 gap-y-1.5 px-4 py-3 ${touch ? "right-3 top-16 w-36" : "bottom-5 left-5 w-52"}`}>
          {NEEDS.map(([k, label]) => {
            const v = s.needs[k];
            const low = v < 22;
            return (
              <div key={k} className="flex items-center gap-3">
                <dt className={`w-14 text-sm ${low ? "font-bold text-[#ff9b86]" : ""}`}>{label}</dt>
                <dd className="h-1.5 flex-1 overflow-hidden rounded-full bg-bone/20">
                  <span className="sr-only">{Math.round(v)} of 100</span>
                  <div className={`h-full rounded-full transition-[width] duration-500 ${low ? "bg-[#ff7d63]" : "bg-bone"}`} style={{ width: `${v}%` }} />
                </dd>
              </div>
            );
          })}
        </dl>
      </div>
      {clear && <Marker />}
      {clear && prompt && (
        <button key={prompt} onClick={g.interact} className={`rise absolute left-1/2 z-10 -translate-x-1/2 rounded-md bg-bone px-5 py-3 text-lg font-semibold text-ink shadow-lg hover:bg-lamp ${touch ? "bottom-40" : "bottom-[16%]"}`}>
          {!touch && <kbd className="mr-3 rounded border border-ink/40 px-1.5 font-sans text-base">E</kbd>}
          {prompt}
        </button>
      )}
      <div className="pointer-events-none absolute left-1/2 top-5 z-30 flex w-full max-w-xs -translate-x-1/2 flex-col items-center gap-2 max-sm:top-52" aria-live="polite">
        {toasts.map((t) => (
          <p key={t.id} className="rise rounded-md bg-ink/85 px-4 py-2 text-center">
            {t.t}
          </p>
        ))}
      </div>
      {touch && clear && <Joystick />}
      {!touch && clear && s.day === 1 && s.min < 635 && (
        <p className={`${plate} absolute bottom-5 right-5 max-w-xs px-4 py-3 text-sm leading-relaxed`}>
          <b>WASD</b> to walk, <b>Shift</b> to run, <b>drag</b> to look around, <b>scroll</b> to zoom, <b>E</b> to interact.
        </p>
      )}
      {dialog && !letter && <DialogBox key={dialog.key} />}
      {letter && <Letter id={letter} />}
      {journal && <Journal s={s} />}
      {mini && <Mini m={mini} />}
      {paused && <Paused />}
    </>
  );
}

function Marker() {
  const m = useUi((u) => u.marker);
  if (!m || m.dist < 2.2) return null;
  return (
    <div className="pointer-events-none absolute z-0 -translate-x-1/2 -translate-y-full text-center" style={{ left: `${m.x * 100}%`, top: `${m.y * 100}%` }}>
      <span className="whitespace-nowrap text-sm font-bold text-lamp [text-shadow:0_1px_4px_#000]">{Math.round(m.dist)} m</span>
      <svg width="16" height="12" viewBox="0 0 16 12" className="mx-auto drop-shadow">
        <path d="M0 0h16L8 12z" fill="#ffc766" stroke="#0c1f2b" strokeOpacity=".5" />
      </svg>
    </div>
  );
}

function DialogBox() {
  const g = useGame();
  const d = useUi((u) => u.dialog)!;
  const [n, setN] = useState(0);
  useEffect(() => {
    const t = setInterval(() => setN((v) => (v >= d.text.length ? (clearInterval(t), v) : v + 2)), 22);
    return () => clearInterval(t);
  }, [d.key, d.text]);
  const full = n >= d.text.length;
  const showChoices = d.choices && full;
  const next = () => (full ? !d.choices && g.advance() : setN(d.text.length));
  useEffect(() => {
    const f = (e: KeyboardEvent) => {
      if (e.repeat) return;
      if (["Space", "Enter", "KeyE"].includes(e.code)) {
        // let a focused choice button handle its own Enter/Space
        if (e.code !== "KeyE" && document.activeElement?.tagName === "BUTTON" && showChoices) return;
        e.preventDefault();
        next();
      }
      const i = Number(e.key) - 1;
      if (showChoices && i >= 0 && i < d.choices!.length) g.choose(i);
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });
  return (
    <div className={`absolute inset-0 z-20 flex flex-col justify-end bg-gradient-to-t ${showChoices ? "from-ink/95 via-ink/60" : "from-ink/90 via-ink/15"} to-transparent`} onClick={next}>
      <div className="mx-auto w-full max-w-3xl px-5 pb-6 sm:pb-10">
        {d.who && (
          <p className="mb-1">
            <span className="font-serif text-xl text-lamp">{d.who}</span>
            {d.role && <span className="ml-3 text-sm text-bone/70">{d.role}</span>}
          </p>
        )}
        <p className={`min-h-[3.2em] text-xl leading-relaxed text-pretty [text-shadow:0_1px_8px_#0c1f2b] sm:text-2xl sm:leading-relaxed ${d.who ? "" : "italic text-bone/90"}`} aria-live="polite">
          {d.text.slice(0, n)}
          <span className="opacity-0" aria-hidden>
            {d.text.slice(n)}
          </span>
        </p>
        {showChoices ? (
          <div className="scroll-slim mt-4 flex max-h-[50dvh] flex-col gap-1.5 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            {d.choices!.map((c) => (
              <button key={c.i} disabled={!!c.locked} onClick={() => g.choose(c.i)} className="rise flex shrink-0 items-baseline gap-3 rounded-md bg-bone/95 px-4 py-2 text-left text-ink sm:text-lg hover:bg-lamp disabled:bg-ink/70 disabled:text-bone/60" style={{ animationDelay: `${c.i * 45}ms` }}>
                <span className="text-sm font-bold tabular-nums opacity-60">{c.i + 1}</span>
                <span className="flex-1">{c.label}</span>
                {c.locked && <span className="text-sm">{c.locked}</span>}
              </button>
            ))}
          </div>
        ) : (
          <p className={`mt-3 text-sm text-tide transition-opacity ${full && !d.choices ? "" : "opacity-0"}`}>{isTouch() ? "Tap to go on" : "Click or press Space"}</p>
        )}
      </div>
    </div>
  );
}

function Letter({ id }: { id: LetterId }) {
  const g = useGame();
  const l = LETTERS[id];
  const ref = useRef<HTMLButtonElement>(null);
  useEffect(() => ref.current?.focus({ preventScroll: true }), []);
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-ink/70 p-4" role="dialog" aria-modal="true" aria-label={l.title}>
      <article className="rise scroll-slim max-h-[88dvh] w-full max-w-xl overflow-y-auto rounded-sm bg-bone px-7 py-8 text-ink shadow-2xl sm:px-12 sm:py-11">
        <h2 className="font-serif text-2xl leading-tight">{l.title}</h2>
        <p className="mt-1 text-ink/65">{l.from}</p>
        <div className="mt-6 space-y-4 font-serif text-lg leading-relaxed">
          {l.body.map((p) => (
            <p key={p}>{p}</p>
          ))}
        </div>
        <button ref={ref} className="mt-8 rounded-md bg-ink px-5 py-3 font-semibold text-bone hover:bg-deep" onClick={g.closeLetter}>
          Put it down
        </button>
      </article>
    </div>
  );
}

function Journal({ s }: { s: GameState }) {
  const g = useGame();
  const list = objectives(s);
  const open = list.filter((o) => !o.done),
    done = list.filter((o) => o.done);
  const letters = (Object.keys(LETTERS) as LetterId[]).filter((k) => s.flags[k]);
  const met = (Object.keys(PEOPLE) as NpcId[]).filter((k) => s.flags["met" + PEOPLE[k].name.replace("Dr. ", "").split(" ")[0]]);
  const feel = (v: number) => (v >= 70 ? "Close as family" : v >= 40 ? "On your side" : v >= 20 ? "Warming to you" : v > 0 ? "Wary" : "Cold");
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-ink/60 p-3 sm:p-6" role="dialog" aria-modal="true" aria-label="Journal">
      <div className="rise scroll-slim max-h-[92dvh] w-full max-w-4xl overflow-y-auto rounded-md bg-bone p-6 text-ink sm:p-9">
        <div className="flex items-start justify-between gap-4">
          <h2 className="font-serif text-3xl">{s.name}&apos;s week</h2>
          <button className="rounded-md bg-ink px-4 py-2 font-semibold text-bone hover:bg-deep" onClick={g.toggleJournal}>
            Close
          </button>
        </div>
        <div className="mt-6 grid gap-8 md:grid-cols-[1.3fr_1fr]">
          <section>
            <h3 className="font-serif text-xl">To do</h3>
            <ul className="mt-3 space-y-3">
              {open.map((o) => (
                <li key={o.id}>
                  <p className="font-semibold">{o.title}</p>
                  <p className="text-ink/75">{o.hint}</p>
                </li>
              ))}
            </ul>
            {done.length > 0 && <p className="mt-5 text-sm leading-relaxed text-ink/65">Done: {done.map((o) => o.title).join(". ")}.</p>}
            {letters.length > 0 && (
              <>
                <h3 className="mt-7 font-serif text-xl">Kept papers</h3>
                <ul className="mt-2 space-y-1">
                  {letters.map((k) => (
                    <li key={k}>
                      <button className="text-left underline underline-offset-4 hover:text-buoy" onClick={() => g.openLetter(k)}>
                        {LETTERS[k].title}
                      </button>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </section>
          <section>
            <h3 className="font-serif text-xl">People</h3>
            <ul className="mt-3 space-y-3">
              {met.map((k) => (
                <li key={k}>
                  <p className="flex justify-between gap-3">
                    <span className="font-semibold">{PEOPLE[k].name}</span>
                    <span className="text-sm text-ink/70">{feel(s.rel[k])}</span>
                  </p>
                  <div className="mt-1 h-1.5 rounded-full bg-ink/15">
                    <div className="h-full rounded-full bg-buoy" style={{ width: `${s.rel[k]}%` }} />
                  </div>
                </li>
              ))}
            </ul>
            <h3 className="mt-7 font-serif text-xl">What you can do</h3>
            <dl className="mt-2 space-y-1">
              {(
                [
                  ["craft", "Craft"],
                  ["charm", "Charm"],
                  ["sea", "Sea sense"],
                ] as const
              ).map(([k, l]) => (
                <div key={k} className="flex justify-between">
                  <dt>{l}</dt>
                  <dd className="tabular-nums">{s.skills[k].toFixed(1)} of 5</dd>
                </div>
              ))}
            </dl>
            <h3 className="mt-7 font-serif text-xl">In your bag</h3>
            <p className="mt-2 text-ink/80">
              £{s.money}
              {s.flags.debtPaid ? "" : ` (you owe £${DEBT})`}. Groceries: {s.items.groceries}. Fish: {s.items.fish}. Pastries: {s.items.pastry}.
              {s.flags.key ? " The lighthouse key." : ""}
              {s.flags.relay && !s.flags.lampFixed ? " A relay in a matchbox." : ""}
            </p>
          </section>
        </div>
      </div>
    </div>
  );
}

function Paused() {
  const g = useGame();
  const muted = useUi((u) => u.muted);
  return (
    <div className="absolute inset-0 z-30 grid place-items-center bg-ink/70 p-5" role="dialog" aria-modal="true" aria-label="Paused">
      <div className="rise flex w-full max-w-xs flex-col gap-2">
        <h2 className="mb-3 font-serif text-4xl">Paused</h2>
        <button autoFocus className={`${btn} bg-lamp text-ink hover:bg-bone`} onClick={g.togglePause}>
          Carry on
        </button>
        <button className={`${btn} bg-deep hover:bg-deep/70`} onClick={g.toggleMute}>
          Sound is {muted ? "off" : "on"}
        </button>
        <button className={`${btn} bg-deep hover:bg-deep/70`} onClick={() => void g.toTitle()}>
          Save and quit to title
        </button>
        <p className="mt-3 text-sm leading-relaxed text-bone/75">Sleep before one in the morning. Eat at the café or cook at home. The game saves by itself.</p>
      </div>
    </div>
  );
}

/* -------------------------------- minigames ------------------------------- */
function Mini({ m }: { m: MiniGame }) {
  const g = useGame();
  const needle = useRef<HTMLDivElement>(null);
  const pos = useRef(0);
  const st = useRef({ round: 0, score: 0, hold: 0 });
  const [round, setRound] = useState(0);
  const [marks, setMarks] = useState<number[]>([]);
  const [zones] = useState(() => Array.from({ length: m.rounds }, () => 0.22 + Math.random() * 0.56));
  const vertical = m.kind === "cafe";
  const hit = () => {
    const r = st.current;
    if (r.hold > 0 || r.round >= m.rounds) return;
    const off = Math.abs(pos.current - zones[r.round]);
    const sc = off <= m.width * 0.22 ? 1 : off <= m.width / 2 ? 0.8 : 0;
    g.hit(sc > 0);
    r.score += sc;
    r.round++;
    r.hold = 0.65;
    setMarks((x) => [...x, sc]);
  };
  const hitRef = useRef(hit);
  useEffect(() => {
    hitRef.current = hit;
  });
  useEffect(() => {
    let raf = 0,
      last = performance.now(),
      t = 0;
    const loop = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const r = st.current;
      if (r.hold > 0) {
        r.hold -= dt;
        if (r.hold <= 0) {
          if (r.round >= m.rounds) return g.finishMini(r.score / m.rounds);
          t = 0;
          setRound(r.round);
        }
      } else {
        t += dt * m.speed * (1 + r.round * 0.12);
        pos.current = 0.5 - 0.5 * Math.cos(t * Math.PI);
      }
      if (needle.current) needle.current.style[vertical ? "bottom" : "left"] = `${pos.current * 100}%`;
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    const key = (e: KeyboardEvent) => {
      if (["Space", "Enter", "KeyE"].includes(e.code) && !e.repeat) {
        e.preventDefault();
        hitRef.current();
      }
    };
    addEventListener("keydown", key);
    return () => {
      cancelAnimationFrame(raf);
      removeEventListener("keydown", key);
    };
  }, [g, m, vertical]);
  const z = zones[Math.min(round, m.rounds - 1)];
  const band = vertical ? { bottom: `${(z - m.width / 2) * 100}%`, height: `${m.width * 100}%` } : { left: `${(z - m.width / 2) * 100}%`, width: `${m.width * 100}%` };
  return (
    <div className="absolute inset-0 z-30 flex cursor-pointer flex-col items-center justify-end bg-ink/45 pb-[14dvh]" onPointerDown={() => hit()} role="dialog" aria-label={m.title}>
      <div className="rise flex w-full max-w-md flex-col items-center px-6 text-center">
        <h2 className="font-serif text-3xl">{m.title}</h2>
        <p className="mt-1 text-lg text-bone/85">{m.hint}</p>
        {vertical ? (
          <div className="relative mt-6 h-56 w-32 overflow-hidden rounded-b-3xl rounded-t-md border-4 border-bone/90 bg-ink/50">
            <div className="absolute inset-x-0 bg-lamp/60" style={band} />
            <div ref={needle} className="absolute inset-x-0 h-0" style={{ bottom: 0 }}>
              <div className="absolute inset-x-0 top-0 h-60 border-t-4 border-[#e7c9a0] bg-[#4a2a17]/90" />
            </div>
          </div>
        ) : (
          <div className="relative mt-8 h-9 w-full rounded-full bg-ink/80 ring-2 ring-bone/80">
            <div className="absolute inset-y-0 rounded-full bg-lamp" style={band} />
            <div ref={needle} className="absolute -inset-y-2 w-1.5 -translate-x-1/2 rounded-full bg-buoy ring-2 ring-bone" />
          </div>
        )}
        <div className="mt-5 flex gap-2" aria-label={`Round ${Math.min(round + 1, m.rounds)} of ${m.rounds}`}>
          {zones.map((_, i) => (
            <span key={i} className={`h-3 w-3 rounded-full ${marks[i] === undefined ? "bg-bone/30" : marks[i] === 1 ? "bg-lamp" : marks[i] ? "bg-bone" : "bg-buoy"}`} />
          ))}
        </div>
        <p className="mt-4 text-tide">{isTouch() ? "Tap anywhere" : "Click or press Space"}</p>
      </div>
    </div>
  );
}

/* --------------------------------- endings -------------------------------- */
function EndingScreen() {
  const g = useGame();
  const e = useUi((u) => u.ending);
  const [step, setStep] = useState(0);
  const blocks: ReactNode[] = useMemo(() => {
    if (!e) return [];
    const d = ENDINGS[e.id];
    return [...d.text, null, ...e.lines];
  }, [e]);
  const more = step < blocks.length;
  const next = () => setStep((v) => Math.min(blocks.length, v + 1));
  useEffect(() => {
    const f = (ev: KeyboardEvent) => {
      if (["Space", "Enter", "KeyE"].includes(ev.code) && more) {
        ev.preventDefault();
        next();
      }
    };
    addEventListener("keydown", f);
    return () => removeEventListener("keydown", f);
  });
  if (!e) return null;
  const d = ENDINGS[e.id];
  const cur = blocks[step];
  const share = e.stats?.total ? Math.max(1, Math.round(((e.stats.tally[e.id] ?? 0) / e.stats.total) * 100)) : null;
  return (
    <div className="absolute inset-0 z-20 flex flex-col justify-end bg-gradient-to-t from-ink/95 via-ink/45 to-transparent" onClick={more ? next : undefined}>
      <div className="w-full max-w-3xl px-6 pb-10 sm:px-14 sm:pb-16">
        {more ? (
          <>
            <p key={step} className="rise font-serif text-2xl leading-snug text-pretty [text-shadow:0_2px_12px_#0c1f2b] sm:text-3xl sm:leading-snug">
              {cur ?? <span className="text-lamp">And the others?</span>}
            </p>
            <p className="mt-5 text-sm text-tide">{isTouch() ? "Tap to go on" : "Click or press Space"}</p>
          </>
        ) : (
          <div className="rise">
            <h2 className="font-serif text-5xl leading-none text-balance text-lamp sm:text-6xl">{d.title}</h2>
            <p className="mt-4 text-lg text-bone/85">
              {share ? `${share}% of weeks in Saltmere end this way. ` : ""}
              {e.stats ? `You have found ${e.stats.found.length} of ${Object.keys(ENDINGS).length} endings.` : ""}
            </p>
            <button className={`${btn} mt-7 bg-lamp text-ink hover:bg-bone`} onClick={() => void g.toTitle()}>
              Back to the harbour
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

/* --------------------------------- controls ------------------------------- */
function Controls() {
  const g = useGame();
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  useEffect(() => {
    const down = new Set<string>();
    const apply = () => {
      const k = (...c: string[]) => (c.some((x) => down.has(x)) ? 1 : 0);
      g.steer(k("KeyD", "ArrowRight") - k("KeyA", "ArrowLeft"), k("KeyW", "ArrowUp") - k("KeyS", "ArrowDown"), !!k("ShiftLeft", "ShiftRight"));
    };
    const kd = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement) return;
      if (e.code.startsWith("Arrow")) e.preventDefault();
      down.add(e.code);
      apply();
      if (e.repeat) return;
      if (e.code === "KeyE" && !g.get().dialog && !g.get().mini) {
        e.stopImmediatePropagation();
        g.interact();
      }
      if (e.code === "KeyJ" || e.code === "Tab") {
        if (g.get().screen === "play" && (e.code === "KeyJ" || !g.engine.frozen)) {
          e.preventDefault();
          g.toggleJournal();
        }
      }
      if (e.code === "Escape") g.togglePause();
      if (e.code === "KeyM" && g.get().screen === "play") g.toggleMute();
    };
    const ku = (e: KeyboardEvent) => {
      down.delete(e.code);
      apply();
    };
    const blur = () => {
      down.clear();
      apply();
    };
    addEventListener("keydown", kd);
    addEventListener("keyup", ku);
    addEventListener("blur", blur);
    return () => {
      removeEventListener("keydown", kd);
      removeEventListener("keyup", ku);
      removeEventListener("blur", blur);
    };
  }, [g]);
  const move = (e: RPE) => {
    const d = drag.current;
    if (!d || d.id !== e.pointerId) return;
    g.look(e.clientX - d.x, e.clientY - d.y);
    d.x = e.clientX;
    d.y = e.clientY;
  };
  const end = (e: RPE) => {
    if (drag.current?.id === e.pointerId) drag.current = null;
  };
  return (
    <div
      className="absolute inset-0 touch-none"
      onPointerDown={(e) => {
        if (!drag.current) {
          drag.current = { id: e.pointerId, x: e.clientX, y: e.clientY };
          e.currentTarget.setPointerCapture(e.pointerId);
        }
      }}
      onPointerMove={move}
      onPointerUp={end}
      onPointerCancel={end}
      onWheel={(e) => g.zoomBy(e.deltaY)}
    />
  );
}

function Joystick() {
  const g = useGame();
  const [p, setP] = useState<[number, number]>([0, 0]);
  const base = useRef<HTMLDivElement>(null);
  const set = (x: number, y: number) => {
    setP([x, y]);
    const m = Math.hypot(x, y);
    g.steer(x / 48, -y / 48, m > 46);
  };
  useEffect(() => () => g.steer(0, 0, false), [g]);
  const move = (e: RPE) => {
    const r = base.current!.getBoundingClientRect();
    let x = e.clientX - r.left - r.width / 2,
      y = e.clientY - r.top - r.height / 2;
    const m = Math.hypot(x, y);
    if (m > 48) {
      x *= 48 / m;
      y *= 48 / m;
    }
    set(x, y);
  };
  return (
    <div
      ref={base}
      className="absolute bottom-6 left-6 z-10 h-32 w-32 touch-none rounded-full border-2 border-bone/40 bg-ink/35"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        move(e);
      }}
      onPointerMove={(e) => e.currentTarget.hasPointerCapture(e.pointerId) && move(e)}
      onPointerUp={() => set(0, 0)}
      onPointerCancel={() => set(0, 0)}
      aria-label="Move"
    >
      <div className="absolute left-1/2 top-1/2 h-14 w-14 rounded-full bg-bone/80" style={{ transform: `translate(calc(-50% + ${p[0]}px), calc(-50% + ${p[1]}px))` }} />
    </div>
  );
}
