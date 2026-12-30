# CELIA.PRO landing — standalone preview

`celia-pro.html` is a **single-file, preview-only landing page** for CELIA.PRO
(garment printing + graphic design, Cairo). Nothing here is published: it must
not be deployed to Vercel (or any host), and must not be pointed at the real
`CELIA.PRO` domain, until the owner approves domain + hosting in a separate step.

## Preview it

From the repository root:

```bash
python3 -m http.server 8000 --bind 0.0.0.0
# then open http://localhost:8000/landing/celia-pro.html
```

Opening the file directly (`file://`) also works; the portfolio photos are
referenced relatively from `../apps/web/public/work/` (the owner's real work
images already in the repo), so keep the folder structure intact.

## What's inside

- Arabic (RTL, default) / English (LTR) toggle — fully responsive, mobile-first
  sticky header and bottom WhatsApp/quote bar on small screens.
- Hero with the brand message and real work photo; techniques strip.
- Services: screen printing (سلك سكرين), DTF, and garment/product design —
  plus the other already-confirmed techniques (foam, rubber, water-based,
  plastisol, vinyl) listed as chips with an honest "depends on the order" note.
- Portfolio: the seven owner-supplied work images, described without invented
  techniques, clients, prices, or testimonials.
- How to order in the owner's 4 steps: choose product → set specifications →
  send the design → request a quote.
- Quote form that mirrors the main site's privacy model: the visitor previews
  a summary, ticks consent, and **sends it themselves** via WhatsApp/email.
  Nothing is stored or auto-sent, and this page accepts no file uploads
  (design files are attached by the visitor inside WhatsApp/email).

## Deliberate placeholders / pending inputs

| Item                                                                     | State in this preview                                                                                                                                                                                 |
| ------------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Logo                                                                     | **Provisional text wordmark** (`CELIA.PRO` + gradient “C” tile). The official logo/guide files were not attached to the request, so they could not be confirmed or reused. Replace when received.     |
| Colours                                                                  | Reused from the approved identity already in this repo (`apps/web/src/styles.css`): navy `#0e2a3f`/`#0c1a2e`, green `#0b6e4f`, orange `#ff7a1a`. Re-check against the official guide when it arrives. |
| Domain / SEO                                                             | No canonical, no `og:url`, `noindex` — intentionally, until the owner approves publishing on the real domain.                                                                                         |
| Prices, minimums, timelines, testimonials, working hours, delivery areas | **Not published** (none confirmed). Confirmed in writing per order instead.                                                                                                                           |
| WhatsApp / email                                                         | The public values already configured for the current site (`201126212452`, `sayedelazameydesign@gmail.com`); edit the two constants at the top of the `<script>` if they change.                      |

## Before any publishing step (needs owner approval)

1. Receive and adopt the official logo + brand-guide files; swap them in here
   and re-check colours/typography.
2. Decide the real origin (does `CELIA.PRO` replace or sit alongside the
   current site?), then set canonical/OG/sitemap consistently.
3. Only then deploy — e.g. build this page into `apps/web` as another
   bilingual page, or deploy the `landing/` folder — and remove `noindex`.
