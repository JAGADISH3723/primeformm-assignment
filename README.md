# VMC Operator HMI — Startup Guidance

Responsive full-stack HMI that guides one VMC operator from power-on through
machine checks, tool loading, workpiece setup and ready review to a simulated
operation start.

**Live demo:** <https://probably-released-talent-processor.trycloudflare.com>
(Cloudflare quick tunnel — the subdomain changes each launch; current link kept
alive for the review period)

## Operator flow

```
POWER ON → MACHINE CHECKS → TOOLS → WORKPIECE → READY → RUNNING
```

- One stage at a time, one instruction at a time — the operator confirms the
  item currently displayed before the next one is unlocked.
- `Next` only opens the next stage once every item on the current stage is
  confirmed.
- `Start` transitions READY → RUNNING only after all arrangements are complete;
  `Stop` returns RUNNING → STOPPED and preserves the current stage.

## Assumed mock job (preloaded, no order entry)

| Field             | Value                                            |
| ----------------- | ------------------------------------------------ |
| Part              | Flange Bracket FB-1142                           |
| Operation         | OP20 – Finish Machining                          |
| Quantity          | 50 pcs                                           |
| Material          | Aluminium 6061-T6                                |
| Drawing revision  | Rev C                                            |
| CNC program       | O2041, Rev 4                                     |
| Fixture           | Modular vise kit 125 mm + X− stop pin            |
| Work offset       | G54                                              |
| Required tools    | T01 φ20 end mill · T02 φ10 end mill · T03 φ6.8 drill · T04 M8×1.25 tap |

Ordered setup instructions (mount fixture → orient workpiece → clamp → define
G54) are shown step-by-step in the Workpiece Setup stage.

## Tech stack

- **Backend:** Node.js + Express — REST API, mock data, JSON-file persistence
  (`data/state.json`).
- **Frontend:** responsive single page (HTML/CSS/vanilla JS), no frameworks,
  large status/action controls, dark industrial HMI theme.

## Run locally

```bash
npm install
npm start            # -> http://localhost:3000
```

## API

| Method | Path          | Description                                  |
| ------ | ------------- | -------------------------------------------- |
| GET    | `/api/state`  | Full HMI state (job, stages, progress, status) |
| POST   | `/api/poweron`| Power the machine on and begin Stage 1        |
| POST   | `/api/confirm`| `{ stage, itemId }` — confirm the current item |
| POST   | `/api/next`   | Open next stage (blocked until all confirmed) |
| POST   | `/api/start`  | Operation READY → RUNNING (last stage only)   |
| POST   | `/api/stop`   | Operation RUNNING → STOPPED, stage preserved  |
| POST   | `/api/reset`  | Reset to power-off for a fresh demo           |

State is persisted to `data/state.json` after every mutation, so reloading the
page or opening it on another device continues the same session.

## Deploying to a live URL (for review)

The app is a standard Node/Express service. Deploy it to any Node host
(Render, Fly.io, Railway, Vercel) with `npm start`.

### One-click on Render (recommended, free)

The repo includes a `render.yaml` Blueprint:

1. Sign in at https://dashboard.render.com
2. Click **New → Blueprint**
3. Paste the repo URL `https://github.com/JAGADISH3723/primeformm-assignment`
4. Render reads `render.yaml`, creates the web service and gives a public URL

Free instances spin down after ~15 min of inactivity and cold-start in under a
minute on the next request. Machine state is persisted to `data/state.json` on
the instance disk.

For the review period it is also exposed through an anonymous Cloudflare quick
tunnel (subdomain changes each launch, lives only while the local process runs):

```bash
cloudflared tunnel --url http://localhost:3000
```

The tunnel URL is printed on launch and stays alive while the process runs.