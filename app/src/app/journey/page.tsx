import Link from "next/link";
import { Wordmark } from "@/components/ui";
import { IconChevron } from "@/components/icons";

// "Since Round 1" — what the jury asked, what we built, how it works, who does what, and the plan to finish.
// Every status mirrors TRACEABILITY.md; numbers are measured, not estimated.

const RESPONSES = [
  {
    title: "Retail Connect",
    body: "The cashier already scans every item. Each scan becomes the customer's nutrition summary, sent to their own WhatsApp only after they consent.",
    href: "/retail?fixture=retail",
    cta: "Try a bill",
  },
  {
    title: "Barcode in 2 taps",
    body: "Live Open Food Facts lookup (API v3.6) with clear source labels. Photograph the label only when a product isn't found.",
    href: "/barcode",
    cta: "Scan a pack",
  },
  {
    title: "One-tap Recently checked",
    body: "Products you've checked reopen instantly. No repeat photo, nothing stored except a reference on your own device.",
    href: "/",
    cta: "See home",
  },
];

const UNDER_THE_HOOD = [
  ["251", "automated tests", "engine, provenance, OFF adapter on real recorded data, comparison, retail, SQL safety"],
  ["0", "numbers calculated by AI", "AI only copies printed values; you confirm; tested decimal code does all the maths"],
  ["100%", "values traceable", "every number shows its source, evidence status and formula"],
  ["v3.6", "Open Food Facts API", "live lookups with cache, request de-duplication and a shared rate limit"],
  ["2", "requests per comparison, max", "same category, India-tagged, same basis and unit, ranked locally"],
  ["Offline", "replay mode", "real recorded data through the same code if the network fails"],
] as const;

const FLOW = ["Scan · Photo · Search", "Catalogue → Open Food Facts", "Trust engine: provenance + your confirmation", "Deterministic engine", "Quick View · Compare · Family · Retail"];

const TEAM = [
  ["Brain", "Calculation engine, alternatives, provenance rules"],
  ["Pipe", "Backend, database security, rate limits, deployment"],
  ["Face", "Design system, screens, accessibility"],
  ["Voice", "Product data transcription, label photos, language review"],
] as const;

const PLAN = [
  {
    when: "Done",
    tone: "border-[#74d394]/50",
    items: [
      "Barcode, photo and search discovery",
      "Quick View with calculation trail",
      "Live comparison with honest trade-offs",
      "Family Lens with self-consent",
      "Retail Connect (simulated store)",
      "Rahasya Connect: FSSAI concern helper",
    ],
  },
  {
    when: "Next 2 weeks",
    tone: "border-primary/60",
    items: [
      "Real-phone pilot with shoppers",
      "Curated catalogue: double-transcribed packs",
      "Shared cache and saved products (migrations ready)",
      "Native-speaker regional language review",
    ],
  },
  {
    when: "Later",
    tone: "border-line",
    items: [
      "Pilot with a store POS",
      "WhatsApp summaries via secure links (hashed, expiring tokens)",
      "Manufacturer corroboration",
      "FSSAI rules registry",
    ],
  },
];

export default function Journey() {
  return (
    <main className="page-in mx-auto w-full max-w-4xl px-4 pb-[calc(var(--nav-h)+2rem)] pt-4">
      <div className="flex items-center justify-between">
        <Link href="/" aria-label="Home" className="pressable rounded-xl p-1">
          <Wordmark />
        </Link>
        <Link href="/" className="pressable rounded-full border border-line px-4 py-2 text-[14px] font-bold">
          Open the app
        </Link>
      </div>

      <p className="mt-10 text-[13px] font-bold uppercase tracking-[0.2em] text-accent-ink">Since Round 1</p>
      <h1 className="mt-2 font-[family-name:var(--font-display)] text-5xl font-extrabold leading-[0.98] tracking-[-0.035em] sm:text-7xl">
        You asked. <span className="text-gradient">We built it.</span>
      </h1>

      {/* Feedback → response */}
      <section className="mt-8">
        <blockquote className="glass rounded-[26px] p-6">
          <p className="text-[12px] font-bold uppercase tracking-[0.16em] text-ink-3">Round 1 jury feedback</p>
          <p className="mt-2 font-[family-name:var(--font-display)] text-2xl font-extrabold leading-snug sm:text-3xl">
            “Why would customers stop and scan every food label while shopping — especially during monthly groceries?”
          </p>
        </blockquote>
        <p className="mt-6 text-[13px] font-bold uppercase tracking-[0.16em] text-ink-3">Our answer: remove the effort</p>
        <div className="stagger mt-3 grid gap-3 sm:grid-cols-3">
          {RESPONSES.map((r) => (
            <Link key={r.title} href={r.href} className="glass pressable group flex flex-col rounded-2xl p-5">
              <span className="font-[family-name:var(--font-display)] text-xl font-extrabold">{r.title}</span>
              <span className="mt-2 flex-1 text-[15px] text-ink-2">{r.body}</span>
              <span className="mt-4 inline-flex items-center gap-1 font-bold text-accent-ink">
                {r.cta} <IconChevron size={16} className="transition-transform group-hover:translate-x-1" />
              </span>
            </Link>
          ))}
        </div>
      </section>

      {/* Under the hood */}
      <section className="mt-14">
        <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-ink-3">Under the hood</p>
        <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-[-0.02em] sm:text-4xl">AI reads. You confirm. Code calculates.</h2>
        <div className="stagger mt-5 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {UNDER_THE_HOOD.map(([n, label, note]) => (
            <div key={label} className="rounded-[20px] border border-line bg-surface p-4">
              <div className="num font-[family-name:var(--font-display)] text-4xl font-extrabold text-accent-ink">{n}</div>
              <div className="mt-1 font-bold">{label}</div>
              <div className="mt-1 text-[13px] text-ink-3">{note}</div>
            </div>
          ))}
        </div>
        <ol className="mt-5 flex flex-wrap items-center gap-2 text-[13px] font-bold">
          {FLOW.map((f, i) => (
            <li key={f} className="flex items-center gap-2">
              <span className="rounded-full border border-primary/50 bg-accent-wash px-3 py-1.5">{f}</span>
              {i < FLOW.length - 1 && <span className="text-accent-ink">→</span>}
            </li>
          ))}
        </ol>
      </section>

      {/* Team and plan */}
      <section className="mt-14 grid gap-6 lg:grid-cols-[1fr_1.4fr]">
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-ink-3">Team</p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-[-0.02em]">Four roles, one product</h2>
          <ul className="stagger mt-4 space-y-2">
            {TEAM.map(([role, what]) => (
              <li key={role} className="flex items-start gap-3 rounded-2xl border border-line bg-surface p-3">
                <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-primary font-[family-name:var(--font-display)] font-extrabold">{role[0]}</span>
                <span>
                  <span className="block font-bold">{role}</span>
                  <span className="text-[14px] text-ink-2">{what}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div>
          <p className="text-[13px] font-bold uppercase tracking-[0.16em] text-ink-3">Plan to finish</p>
          <h2 className="mt-1 font-[family-name:var(--font-display)] text-3xl font-extrabold tracking-[-0.02em]">From prototype to shelf</h2>
          <div className="stagger mt-4 grid gap-3 sm:grid-cols-3">
            {PLAN.map((p) => (
              <div key={p.when} className={`rounded-[20px] border bg-surface p-4 ${p.tone}`}>
                <p className="font-[family-name:var(--font-display)] text-lg font-extrabold">{p.when}</p>
                <ul className="mt-2 space-y-1.5 text-[14px] text-ink-2">
                  {p.items.map((i) => (
                    <li key={i} className="flex gap-1.5">
                      <span className="text-accent-ink">•</span>
                      {i}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </section>

      <Link href="/barcode" className="sheen pressable mt-12 flex min-h-16 items-center justify-center gap-2 rounded-2xl bg-primary text-lg font-extrabold">
        Try it live: scan a packet <IconChevron size={20} />
      </Link>
    </main>
  );
}
