---
name: "local-business-website"
description: "Use when building a pitch-ready website for a local business (café, bakery, gym, salon, shop) with Claude Code and the design skills stack, from finding the business to deploying and handing over."
---

# Local business website: find → build → pitch → hand over

This is the workflow behind srashtea-cafe.vercel.app. It produces a spectacular, tested, deployed website for a real local business, plus a pitch kit, then swaps in the owner's real content after they say yes.

When helping with this, guide the user step by step, give copy-paste prompts with the business details already filled in, and review what Claude Code reports at each checkpoint.

## The tool stack (already installed on the user's Windows PC, globally)

| Tool | Role |
|---|---|
| Taste Skill (`taste-skill:design-taste-frontend`) | Art direction: palette, fonts, look, photo search |
| designlang (`designlang:extract`) | Studies a reference site's spacing and type scale only |
| Impeccable (`/impeccable critique`, `audit`, `polish`) | Catches AI-design tells; design hook runs on edits |
| GSAP skills (core, scrolltrigger, react, timeline…) | Scroll animation, pinned sections, parallax |
| transitions.dev (`transitions-dev`, `transitions-polish`) | UI transitions: tabs, drawers, badges |
| React Bits (shadcn registry, per project) | Hero text effects (SplitText, BlurText), GlareHover |
| Playwright CLI | Claude opens the site, clicks everything, screenshots, self-reviews |
| Vercel (`npx vercel`) + GitHub (`gh`, logged in as Harshasr42) | Deploy, plus auto-deploy on push |

The stack is Next.js (App Router, TypeScript, Tailwind), shadcn, gsap, @gsap/react and lenis.

If a tool is missing on a new machine:
- `/plugin marketplace add Leonxlnx/taste-skill` → `/plugin install taste-skill@taste-skill`
- `/plugin marketplace add Manavarya09/design-extract` → `/plugin install designlang@designlang`
- Type the `/plugin` lines into Claude Code one at a time, never pasted together.
- In PowerShell: `npx impeccable install` (choose Customize → `claude` → global), `npx skills add https://github.com/greensock/gsap-skills`, `npx skills add Jakubantalik/transitions.dev`, `npm install -g @playwright/cli@latest` then `playwright-cli install --skills`.

## Step 1: Pick the business

- Search Google Maps near the user (the RR Nagar / college area, Bengaluru) for cafés, bakeries, cake shops, gyms, salons, tuition centres.
- Good targets:
  - an independent business with a 4.3+ rating and many reviews
  - no website, or a bad one: Google "<name> <area>" to check
  - customers who find it through Instagram or Google Maps
  - phone or WhatsApp ordering, as with custom cake shops
- Skip chains and franchises, which already have central sites.
- Collect only the facts on the listing: name, address, phone, hours, rating and review count, coordinates, the kind of products or services, and who the customers are.
- Never scrape Google Maps or Instagram photos. They belong to the business and its customers.

## Step 2: Create the project folder

```
mkdir <business-slug>
cd <business-slug>
claude
```

## Step 3: Master build prompt (fill the BUSINESS block, paste as one message)

```
You are building a complete, client-ready website for a real local business so I can pitch it to the owner. It must be 100% finished: no broken links, no lorem ipsum, no "coming soon", no console errors, perfect on mobile. It must look like a top independent design studio made it — never an AI template (no purple gradients, no identical card grids, no centred-everything hero, no default shadcn look, no emoji icons, no stock icon rows).

Work autonomously. Run all commands yourself. Ask only if truly blocked (e.g. a login). If a command asks an interactive question, tell me exactly what to type.

PHASE 0 — CHECK TOOLS: confirm Taste Skill, designlang, Impeccable, GSAP skills, transitions.dev, Playwright CLI, Node 22+, gh. Report ✅/❌. Install shell-installable tools if missing; tell me /plugin lines if a plugin is missing.

PHASE 1 — SETUP: Next.js latest (App Router, TS, Tailwind, ESLint) in this folder; shadcn init; add "@react-bits": "https://reactbits.dev/r/{name}.json" under "registries" in components.json; install gsap, @gsap/react, lenis. Put ALL business content in /data/business.ts (name, address, phone, hours, geo, links, rating, products/menu with a SAMPLE_PRICES flag, images with alt + credits, all copy). Every section reads from it.

PHASE 2 — THE BUSINESS (real details — use exactly):
- Name:
- Type:
- Address:
- Phone / WhatsApp:
- Hours (Asia/Kolkata):
- Known for:
- Customers:
- Google rating: X.X from about N reviews (show as "X.X on Google" linking to the Maps listing — NEVER invent reviews or quotes)
- Instagram: unknown → link to an Instagram search for the name, one config value
- Geo: lat, lng
MENU/SERVICES: realistic items in sensible categories, prices typical for this kind of business in Bengaluru, marked in code and in a small visible note as "Sample prices — final list coming from the owner".
HONESTY RULES: never invent bestsellers, "most ordered", years in business, awards, service details (e.g. "we call your name"), or prices shown as fact. Only state what the listing shows.

PHASE 3 — ART DIRECTION (Taste Skill + designlang): invoke taste-skill to pick an original direction specific to THIS business and its customers — palette with hex codes, a characterful display font + readable body font (self-hosted via next/font), texture, photography style, and a one-line concept (e.g. "the back-bench photo wall"). Run designlang:extract on one well-designed independent site in the same trade purely to study spacing/type scale — never copy brand, colours, logo, text or images. Write DESIGN.md. Design an original SVG wordmark/logo (real paths, check nothing is clipped), favicon and OG image. Avoid overused AI fonts (Inter, Space Grotesk, Fraunces) unless clearly right.

🛑 CHECKPOINT 1: show me the art direction (palette, fonts, hero concept, signature details, logo preview) as a board screenshot in screenshots/ and WAIT for my OK.

PHASE 4 — BUILD: Home (single scroll) with a cinematic hero (name, specific hook headline, three CTAs: see menu/services, get directions, WhatsApp), live "Open now / Closed — opens at X" badge computed in IST, sections tailored to this business, a rating block linking to Google, a visit section (map embed, hours table with today highlighted, tap-to-call, directions), final CTA and footer with contact, hours, Instagram, a "Photo credits" link and "Website by Harsha S R". A menu/services page with sticky category tabs, search, and filters that suit the business (e.g. veg-only). 404 page. Credits page. Mobile nav drawer. WhatsApp link wa.me/<number> with a pre-filled message; it must never cover prices or content. Images: free-licence stand-ins (Unsplash/Pexels, or the taste-skill library if it fits), clearly named in /public/images, credited, listed in business.ts. SEO: metadata, OG, sitemap, robots, LocalBusiness-type JSON-LD with address, phone, hours, geo. Accessibility: semantic landmarks, alt text, focus rings, AA contrast, keyboard-operable tabs/drawer.

PHASE 5 — SPECTACULAR MOTION (Awwwards/Godly level, still fast):
- Hero: full-bleed layered scene (photo + SVG midground + foreground object) with GSAP parallax at different speeds; one gsap.timeline intro ≤1.5s (logo → React Bits SplitText/BlurText heading → badge → buttons); one living detail (steam, light flicker, etc.).
- At least one pinned ScrollTrigger story section tied to the business (e.g. "A day at <name>" with light shifting morning → night). No blank frames; text swaps like an odometer.
- A horizontal-scroll highlights strip on desktop, native swipe on mobile.
- Handmade details: a gallery that drops in and settles (polaroids/tape or the trade's equivalent), self-drawing SVG doodles, a signboard-style open/closed badge, a themed menu page (chalkboard etc.), a custom cursor on desktop only, a page transition, and Lenis smooth scroll.
- transitions.dev for tabs, drawer, badge and buttons, then run transitions-polish.
- Animate only transform/opacity (plus stroke-dashoffset). Simpler but still impressive on mobile. Everything off under prefers-reduced-motion (content shown statically).

PHASE 6 — IMPECCABLE: /impeccable critique and audit on every page, including the question "does this feel spectacular and original, or template-like?". Rebuild anything called template-like. Then /impeccable polish. Repeat until nothing significant is left.

PHASE 7 — PLAYWRIGHT SELF-REVIEW LOOP: screenshot every section at 390 and 1440px (spot-check 360 and 768) into screenshots/<round>/; look at each one yourself and log issues in screenshots/ISSUES.md; fix and re-screenshot until a round finds zero issues. Click every CTA, tab, search box, filter, nav and drawer item; check all hrefs; zero console errors. Test reduced motion, and scroll the pinned sections step by step (no jumps or blank frames). Check no button covers any price at 360–1440px. npm run lint and npm run build must pass. Lighthouse mobile: Performance ≥85, the others ≥90.

🛑 CHECKPOINT 2: show me homepage + menu screenshots (desktop and mobile), the issue list and Lighthouse scores. WAIT for my OK before deploying.

PHASE 8 — DEPLOY & PITCH: git init/commit; create a PRIVATE GitHub repo with gh and push (check .gitignore covers .env*, node_modules, .next, .vercel, incoming/; scan for secrets); deploy with npx vercel --prod (project name <slug>) and connect the GitHub repo for auto-deploys. Run Playwright against the LIVE URL at 390px. Generate pitch/<slug>-qr.png. Write pitch/PITCH.md: a 1-minute script (English + simple Kannada-friendly wording), the benefits, what's needed from the owner, ₹ pricing (≈₹4,999 setup, ~₹800–1,000/yr domain, ₹499/mo updates — adjust to the business), and a checklist of the business.ts fields. Write README.md. Create the incoming/ folders (photos, menu, logo) and incoming/details.txt template, gitignored.

REPORTING: at the end of every phase, name the skills actually invoked through the Skill tool. Never claim a skill was used if it wasn't.

FINAL REPORT: live URL, phases ✅ with skills, Lighthouse, issues fixed, and what still needs the owner's input.
```

## Step 4: Review at the checkpoints

Checkpoint 1 (art direction board):
- Is the concept specific to this business, not just a generic "cosy café"?
- Is the logo text clipped? (Srashtea's subline showed "RNSI1".)
- Does the background look grey or dull on phones?
- Does any copy make claims ("since your first sem")?
- Fonts: if it's a common AI font, judge it in context and keep it if it truly works.

Checkpoint 2 (screenshots): look at the mobile hero and menu first.
- invented details: service steps, bestseller tags, "₹X every day" captions
- WhatsApp or floating buttons covering prices
- text contrast over photos
- the sample-prices note is visible

To fix something mid-build, type the fix into Claude Code while it works. It picks the message up at its next step. Don't press Esc.

## Step 5: Pitch

- Before going:
  - open the live link on a phone and test WhatsApp, Directions and Call
  - practise PITCH.md out loud
  - save the QR code to the phone
- At the business:
  - buy something first, then speak to the owner when it's quiet
  - open with "I built this for your place, it's already live"
  - be clear that the photos and prices are placeholders
  - present it as a demo; don't promote it as their official site until they agree

## Step 6: Owner says yes → real content

1. Collect:
   - 10–20 photos, sent on WhatsApp as a document, or taken by the user with permission
   - the menu or price list (photos or PDF)
   - their Instagram handle and logo
   - confirmation of the hours, phone and service style
2. Drop them into incoming/photos, incoming/menu and incoming/logo, and fill in incoming/details.txt.
3. Paste this:

```
The owner has sent their real content. It's all in the incoming/ folder. Update the live website with it and make it fully client-ready.

READ FIRST: incoming/details.txt (apply every filled-in line; blank = keep current), incoming/photos/, incoming/menu/, incoming/logo/.

1. PHOTOS: pick the best for the hero, story scenes, products and gallery. If there aren't enough real photos for a slot, keep the stand-in and tell me which. Crop, convert to optimised WebP, write alt text, update business.ts. Skip blurry or badly lit photos and list them. Update CREDITS.md and the /credits page to list only the stand-ins still used (remove the page and link if none).
2. MENU: replace the sample menu with the EXACT real items, categories, prices and markers. Don't invent dishes or prices; list anything unreadable instead of guessing. Set SAMPLE_PRICES to false and remove every sample note. Re-check price-based copy. Add bestseller tags only for dishes listed in details.txt.
3. DETAILS: apply the Instagram handle (https://instagram.com/<handle>), hours, phone, service style, owner name and year opened from details.txt everywhere, including the JSON-LD, open/closed logic, footer and pitch files. Add story lines only if details.txt provides them.
4. LOGO: if incoming/logo has a file, use it, and regenerate the favicon and OG image; otherwise keep the current one.
5. QUALITY: /impeccable critique + polish on the changed pages; full Playwright check at 360/390/1440 (screenshots, links, search/filters, pinned sections, reduced motion, no covered prices); fix until clean; lint + build pass.
6. DEPLOY: make sure incoming/ is gitignored; commit, push (auto-deploys), then check the live site on a phone-sized screen with Playwright.

FINAL REPORT: what changed, stand-ins still in use, unreadable items, live URL.
```

Later edits take one line each, e.g. "Change <item> price to ₹100 and push." That is what the monthly update plan covers.

Optional extras:
- a custom domain: buy it (~₹800/yr), then ask Claude Code to connect it to the Vercel project and add the DNS records it gives
- ask the owner to add the website link to their Google Business Profile

## Windows troubleshooting

- `claude` or `gh` not recognized: close PowerShell and open a new window. Otherwise run `& "$env:USERPROFILE\.local\bin\claude.exe"` or `& "C:\Program Files\GitHub CLI\gh.exe"`. A restart fixes the PATH.
- Closed the Claude Code window by mistake: `cd "$env:USERPROFILE\<slug>"` then `claude --continue` (or `claude --resume` to pick a session).
- Permission prompts: choose "don't ask again" for npm, npx and node. A "Dangerous rm" prompt that deletes old screenshots inside the project is safe to approve, and needs an answer before its timeout.
- "Stop hook reported a problem" from the taste-skill gate before a page exists is normal.
- Usage limit hit: wait for the reset, then type "Continue from where you stopped — check which phases are done first, re-run any unfinished critique."
- Screenshots are in `C:\Users\Harsha S R\<slug>\screenshots\`. Open them with Windows+R and that path.
- npx skills installers: tick Claude Code with Space, then Enter. The "universal" agents being preselected is fine.