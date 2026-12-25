# Nuqta

**Check a place before you rent.** Nuqta helps first-time founders in Tashkent choose where to open a coffee shop, fast food place, pharmacy or minimarket. An AI assistant finds promising areas using open data. Then a camera at the door shows how many people really walk by.

**Live demo:** https://nuqta-backend.vercel.app (no sign-up; choose EN in the language switch)

## The problem

Founders often pay for the lease and renovation before anyone has checked the location. Geoanalytics tools are priced for chains, and foot traffic at one particular door is usually a guess.

## What it does

1. **Shortlist.** Say what you want to open, where and for what rent. You get up to four areas, each with a score from 0 to 100.
2. **Explanation.** Open a place to see what makes up the score, with sources and dates for the facts.
3. **Assistant.** Ask questions in English, Russian or Uzbek, compare places, or send a photo of the premises.
4. **Camera check.** Use a phone, a laptop camera or a recording. People and vehicles are detected and counted when they cross a line, all in your browser.
5. **Premises passport.** Landlords get a page with a score and facts to share with tenants.

## Quick start

You need Node.js 22 and pnpm 9. No API keys or database are required.

```bash
git clone https://github.com/AmalKasimov/nuqta.git
cd nuqta
pnpm install
pnpm dev
```

Open http://localhost:3000. In this mode the scores come from the open data files in the repository, new records are kept in memory, and the chat uses a scripted demo mode instead of Claude.

### Turn on Claude

```bash
cp .env.example apps/web/.env.local
```

Set `ANTHROPIC_API_KEY` in `apps/web/.env.local` and restart `pnpm dev`.

### Settings

All settings are optional and go in `apps/web/.env.local`.

| Variable | Purpose |
|---|---|
| `ANTHROPIC_API_KEY` | Live Claude answers. Without it the chat runs in demo mode |
| `DATA_SOURCE` | `fixtures` (default, in memory) or `supabase` (records are saved) |
| `NEXT_PUBLIC_SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY` | Required when `DATA_SOURCE=supabase` |
| `CV_SERVICE_URL` | Address of the optional Python camera service |

For Supabase, apply the migrations in `supabase/migrations`. With the Supabase CLI and Docker installed, `pnpm db:reset` does this for a local database.

## Checks

```bash
pnpm lint
pnpm typecheck
pnpm test
```

## How AI is used

| Model | Task |
|---|---|
| Claude Haiku 5.5 | Understands the request, calls our tools, writes short explanations, reviews photos of premises |
| Claude Sonnet 5.5 | Longer answers in the deep mode. Available through the API (`deep: true`), not in the interface yet |
| YOLO11 | Detects people and vehicles in video. Runs in the browser with ONNX Runtime Web |

Claude does not calculate the score. It calls functions such as `find_shortlist`, `get_place` and `compare`, and the backend returns the results. Before an answer is shown, sentences with numbers that do not appear in the tool results or the conversation are removed.

## How the score works

Tashkent is divided into 2,522 squares of 500 m. The 1,599 squares with enough data are scored. The score is a weighted sum of six factors, each from 0 to 100:

| Factor | Coffee shop | Fast food | Pharmacy | Minimarket |
|---|---:|---:|---:|---:|
| Daytime traffic | 30% | 20% | 15% | 10% |
| Spending power | 25% | 10% | 15% | 15% |
| Residents nearby | 15% | 25% | 35% | 35% |
| Food spots nearby | 15% | 15% | 5% | 5% |
| Similar places nearby | 10% | 20% | 20% | 25% |
| District growth | 5% | 10% | 10% | 10% |

Similar places can help or hurt. A few cafés nearby raise the score of a coffee shop, while close rivals lower the score of a pharmacy. The weights are in [`packages/score/src/weights.ts`](packages/score/src/weights.ts).

## Architecture

```mermaid
flowchart LR
  B["Browser: Next.js, MapLibre, YOLO11"] --> A["API: Next.js routes"]
  A --> S["Scoring and place facts"]
  D["Open data files"] --> S
  A --> C["Claude API"]
  A --> P["Supabase: chats, requests, measurements, passports"]
```

| Folder | Contents |
|---|---|
| `apps/web` | Website, API routes, assistant and in-browser counting |
| `packages/score` | Scoring formula and weights |
| `packages/places` | Shortlists, place pages and facts |
| `packages/measure` | Camera measurement reports |
| `packages/contracts` | Shared API types |
| `packages/ui-kit` | Interface components |
| `services/cv` | Optional Python tool for street cameras. See its [README](services/cv/README.md) (in Russian) |
| `data`, `scripts/ingest` | Open data snapshots and the scripts that load them |

Built with TypeScript, React 19, Next.js 16, Tailwind CSS 4, Supabase (Postgres with PostGIS) and Vercel.

## Privacy

- Video from your camera and your recordings is processed on your device and is not uploaded.
- The areas where faces and number plates usually appear are pixelated in the displayed video.
- The camera counts flow. It does not identify people.
- Messages to the assistant and photos of premises are sent to the Claude API when it is enabled.

## Known limitations

- The shortlist shows 500 m areas, not vacant premises.
- Open maps are incomplete and sometimes outdated, so counts of nearby businesses are estimates.
- The weights are expert values. They have not been calibrated on real sales.
- Finished multi-day measurements in the demo use synthetic data and are marked as demo. This includes car makes, age, gender and the stated error of the count.
- Counting works best with a steady camera near the door. Dense crowds seen from above are counted poorly.

## Data sources

- National Statistics Committee of Uzbekistan (SIAT): population, wages, trade
- [Overture Maps](https://overturemaps.org): places and buildings
- [OpenStreetMap](https://www.openstreetmap.org/copyright): streets and house numbers, © OpenStreetMap contributors, ODbL
- data.egov.uz: ATMs and police camera locations
- Meta High Resolution Settlement Layer: population shares
- OLX: commercial rental listings
- Map tiles: [OpenFreeMap](https://openfreemap.org)

The YOLO11 weights are by [Ultralytics](https://github.com/ultralytics/ultralytics) and are licensed under AGPL-3.0.

`yolo11n-top-v1.onnx`, the model for cameras that look down from above, is YOLO11n fine-tuned by us (AGPL-3.0) on:

- [NVIDIA Physical AI Smart Spaces](https://huggingface.co/datasets/nvidia/PhysicalAI-SmartSpaces), © NVIDIA, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/): 2,000 frames of synthetic scenes
- [Open Images V7](https://storage.googleapis.com/openimages/web/index.html): 2,500 photos, listed as [CC BY 2.0](https://creativecommons.org/licenses/by/2.0/), with boxes by Google LLC under CC BY 4.0. Photo authors: [`services/cv/topview-credits.csv`](services/cv/topview-credits.csv)

Frames and photos were resized and partly degraded for training.

## Developer

Amal Kasimov. Internal project documentation is in [`docs`](docs) and [`kb`](kb) (in Russian).
