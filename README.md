# twiceover-web

Pre-launch **compliance site** for TwiceOver at [twiceover.io](https://twiceover.io).
**Astro** static site on **Cloudflare Workers Static Assets**, per ADR 0002; design per #48
(design-in-code, ADR 0004); copy per #41.

This is **not** the product application — static content only: no auth, no broker
connection, no checkout, no API calls, no analytics, no PII capture, no secrets.

## Routes

`/` · `/pricing` · `/terms` · `/privacy` · `/cookies` · `/refunds` · `404` — each content
page at its own clean path (#39 AC1/AC6).

## Layout

```
tokens/twiceover.tokens.json   DTCG tokens — BYTE-IDENTICAL copy of the canonical file in
                               stock-analyst-platform /ai-team/design/tokens/ (v0.1.0).
                               Never edited here; intake check is a literal byte-diff.
scripts/build-tokens.mjs       prebuild: tokens.json -> src/styles/tokens.css (generated,
                               gitignored) — semantic-only custom props + typography classes.
src/content/disclaimer.txt     THE shared disclaimer (AC4) — single source, rendered by
                               src/components/Disclaimer.astro on every page. Do not reword.
src/config.mjs                 entity, email, date.
src/layouts/                   Base (global chrome) · Policy (the four policy instances)
src/pages/                     index · pricing · terms · privacy · cookies · refunds · 404
ci/check-content.mjs           AC3/AC4 gate over built HTML (banned terms + disclaimer)
scripts/gen-favicons.mjs       PNG favicons (32/180/192) from public/favicon.svg (the mark)
```

Copy is verbatim from `ai-team/pm/site-copy-twiceover.md` + the woven GetTerms
boilerplate — **do not reword**; flag issues to PM on #39. Legal pages pend human review
before the MoR submission (#31).

## Build & check

```sh
npm install
npm run build    # prebuild derives tokens.css, then astro build -> dist/
npm run check    # AC3/AC4 content gate over dist/ (also runs in CI)
```

## The site's data

`src/data/report-moves/` (how far a stock moved after its last four reports) and `src/data/analysis/` (the stock
pages' records) are data a job writes, not code (ADR 1211). **They are not on `main`.** They live on the `site-data`
branch, which has a history of its own and holds nothing else. Never merge it, and never delete it: the site cannot be
built without it. Each build takes the branch's head commit, and there is no falling back: if it cannot be read,
nothing deploys and the live site stays.

- `scripts/fetch-site-data.sh` puts one commit's files in place, in the build and again in `verify`. `npm run dev`,
  `build` and `test` run it when the files are missing. **It does not freshen a copy you have: run it yourself for
  today's data.** It replaces both folders, so commit a record you made before you run it.
- `ci/check-site-data.mjs` judges the files in `verify`: known files, fields and shapes only.
- `scripts/assert-head-of-site-data.sh` stops a deploy whose data has been changed or withdrawn since.
- `.github/workflows/site-data.yml` finds a company's new report in SEC's lists, asks how far the stock moved, and
  pushes both to the branch (`scripts/report-moves/`, `scripts/push-site-data.sh`). It runs Tuesday to Saturday at
  10:17 UTC, before the daily build, and can be started by hand.
  With `recheck` ticked it only asks for the newest held moves again, and goes red if one differs.
- `.github/workflows/late-report.yml` goes red when a report is three sessions late. It runs daily at 12:47 UTC.

A person changes the data with a commit on `site-data`, from any device: GitHub's own editor will do. The next build
publishes it; to publish now, start the `ci` workflow on `main`. While a bad file is on the branch no pull request
passes `verify`, and the way out is a commit there, not on `main`.

To correct a move, put the right figure in `answer.json`. To withdraw one, mark its report
`"noClose": true` in `reports.json` and take its line out of `answer.json`, in one commit. A plain revert withdraws
nothing: the next run finds the filing and adds the same move again. While a stock has a `noClose` report among its
four, the job adds no new report for it and ends red with its name; a person adds that one. How to add a report by
hand is in the header of `src/analysis/report-moves.mjs`.

## The home page's example

The home page shows one real analysis, `src/data/home-read.json`. **Nobody refreshes it on a date.** Each
projection, and the options range ending with it, leaves the page by itself the day before its date, with
the morning build (`src/charts/example.mjs`): two prices from 4 January 2027, one from 22 March, none from
22 June. The file is not edited for that. `EXAMPLE_DAY=2027-01-04 npm run build` shows a later day; a
deploy refuses the variable.

`.github/workflows/example-date.yml` goes red three days before the earliest date the page shows, before
fewer than two projections are left, and when the live page is not the one a build made today shows. It
blocks no deploy and no post. Two dates it reads do not leave by themselves and need an edit: the Earnings
card's expiry (29 January) and the made-up position's (19 March).

A newer read is optional: write it into `src/data/home-read.json` (the recipe is the header of
`ai-team/growth/tools/home-read-slim.mjs` in stock-analyst-platform), run `npm run gen:og-cards` and commit
the new PNGs and `scripts/og-cards/*.svg`. Some tests state figures of the current example and `vitest.config.mjs`
fixes the day they run on, so update both in the same pull request.

## Short addresses

`/potato` is the page a viewer reaches by typing the address a short video, or a match's picture on X, ends on
(stock-analyst-platform#4776). It opens on the match (below). Under it is the AI against the potato: its approved design,
words and drawings are `ai-team/design/assets/potato-page-4776-2026-12-25` there; `src/potato/` holds them here, and `view.mjs` decides what is true at the build's hour. The score and the trades are `src/data/book.json`'s,
so nobody edits the page. It is noindex, in no sitemap and linked from no page of ours, or other readers would be counted
as those viewers (`check:content` holds this). `/gap` leads to the guessing game under the videos' tags.

**To add a match** (stock-analyst-platform#3046), edit `src/potato/matches.json` and nothing else. A new opponent goes
first in the list: it is drawn whole, and the others become rows under it. A new year of an old opponent is one more entry
in its `rounds`, with its headline, figures and `next` brought up to date, and the match moved first. Then `npm run build`
and `npm test`.

- `rounds` holds every year from the first, won or lost, as `them`, `potato` or `draw`. The score is counted from it.
- The headline agrees with the last round: "A potato beat …", "… beat a potato.", or neither for a draw.
- An opponent (`them`) is in the list once.
- `said` is each side's figure (at most 8 characters) and the line under it (at most 24). `result` is the orange band;
  leave it out when there is none.
- `next` is the next match, left out when there is none. `next.when` is written as it is read: "end of 2027". Leave
  `next.them` out until the opponent has said: the page then gives the potato's half alone.
- The last round's winner agrees with the figures printed for it, where the two in `said` and the one in `result` are
  plain numbers. If rounding makes them disagree, print one more decimal.
- `drawing` is `fed` or `wallStreet`. Another needs its three faces in `match-drawings.json`, drawn in stock-analyst-platform.

A file that breaks one of these, or holds a key that is not known, fails the build with the reason, and nothing deploys.
The pull request takes the normal lane: the Architect's review, and merge is release. **The reviewer checks what the build
cannot:** the winner of a match with no `result`, or with a figure that is a count ("20 of 21"), and of every earlier year,
against `ai-team/growth/potato-versus.md` in stock-analyst-platform, which holds the facts behind each match.

`/free` is the one link on the Instagram profile, which shows a link's raw address. It leads to `/potato` under
`utm_source=instagram&utm_medium=profile&utm_campaign=bio`, so it is posted nowhere else and no page of ours links it
(`check:content` holds the second). A new short address is one row in `worker/index.js`, `TYPED_ADDRESSES`.

## The share card

The image a shared link renders (X, Slack, iMessage, the preview in an AI answer) is the home page's
headline over the example analysis. There is one for each state the example goes through, all committed
ahead: `public/og-card-analysis-<the read's day>.png`, then `…-to-<first date still shown>.png`. Every page
without its own image uses the current one.

A new example or state gets a new file, because every consumer caches on the address (Meta: *"Use a new URL for
the new image or the image won't be updated"*). **Never overwrite or delete a card**: links already
shared keep the picture they were shared with. That includes `og-card-path.png`, `-levels.png`,
`-spread.png` and `og-image.png`, which are no longer drawn.

`scripts/gen-og-cards.test.mjs` rebuilds the card and compares it to the committed SVG, so a change to
the drawing, the example or a token that was not redrawn fails CI. Look at the card before committing it.

### A blog post's own card

A post is not shared with that card: it names its own, `public/blog-share/<slug>.png`, 1200 × 630,
committed with the post (ADR 1088 Decision 4 and Amendment 2). It shows the headline in its theme's
face, the date, and one of the post's picture (only if its licence is `Own chart`), its `figure`, or
nothing. No issue number, nothing else.

```sh
npm run gen:blog-share -- <slug>    # write the card for one post (or --all)
npm run check:share                 # CI: every post has a card, none is orphaned or stale
npm run check:post -- src/content/blog/<slug>.md   # a writer's one-post check, before the pull request
```

`check:post` says what the review lane and CI would say about one post: the file is in the shape the
lane reads, its fields pass the site's schema, its picture is in `public/blog-images`, and its card is
present and current.

A card is stale the moment anything it is drawn from changes: the post, `scripts/blog-share/`, the
theme styles in `src/styles/blog.css`, a face in `scripts/og-fonts/`, the paper texture, or the
picture file. CI redraws every card and compares bytes, so one generator or theme change makes every
card stale and its fix is one pull request regenerating them all — not a post-only change. The faces
are static TTFs instanced from the site's own woff2 (`python3 scripts/og-fonts/instance-faces.py`,
needs `fonttools` and `brotli`); they never ship to a reader. Look at the card before committing it.

## A shared link's picture

A copied `/go/try?ticker=<T>` link shows a card. A link-preview robot gets a small page from the Worker
(`worker/share-card.js`); everyone else is sent to the app. `npm run build` draws one picture for each listed
symbol after Astro (`postbuild`, `scripts/gen-share-cards.mjs`) into `dist/share-card/`; none is committed, and
`npm run check:share-cards` holds that each is there. Change the `2` in `cardPath` when the drawing changes.

## Deploy

Production deploys from CI only, on `main` (`.github/workflows/ci.yml`; ADR 1127 Decision 3). A merge, the
daily schedule or a manual `workflow_dispatch` runs three jobs: `build-and-check` builds and tests and
uploads `dist/`; `verify` runs every gate on that `dist/` and prints its digest; `deploy` checks the
digest and runs `npm run deploy` (`wrangler deploy`) with the token in that one step's environment.
Deploys are made from CI, not from a laptop. The way back from a bad deploy is `npx wrangler rollback`.

For some seconds after a deploy one reader can be answered by two releases. Each page therefore carries its own styles
(`src/styles-in-page.mjs`); its scripts are still separate files. To see what readers get during a deploy, start
`node scripts/watch-deploy.mjs` before it: it prints each load that lacked a file, and a total.
