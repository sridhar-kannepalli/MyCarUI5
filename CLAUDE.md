# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project: MyCarUI5

A SAPUI5 web dashboard for a VW Golf (KK779V) that reads `../MyCar/MyCarLog.csv` via an Express backend and displays fuel efficiency stats, cost breakdowns, trend charts, and supports adding new fill-up/service/repair entries.

## Setup

```bash
cd MyCarUI5
npm install
```

## Running the App

```bash
cd MyCarUI5
node server.js
```

App runs at **http://localhost:3000**

## Architecture

```
MyCarUI5/
├── server.js                        # Express backend — serves webapp/ and REST API
├── package.json
├── .gitignore                       # Excludes node_modules/
└── webapp/
    ├── index.html                   # Bootstraps SAPUI5 from CDN, loads Component
    ├── manifest.json                # UI5 app descriptor — rootView, libs (sap.m, sap.uxap, sap.ui.layout)
    ├── Component.js                 # UI5 Component entry point
    ├── css/
    │   └── style.css                # Custom styles for activity items, KPI tiles, layout
    ├── view/
    │   └── Main.view.xml            # Main XML view — ObjectPageLayout with header KPIs, stats table, chart, activity list
    ├── controller/
    │   └── Main.controller.js       # All app logic: data loading, normalisation, filtering, stats, Chart.js rendering, dialog
    └── fragment/
        └── AddFillup.fragment.xml   # Dialog fragment for adding a new fuel/service/repair entry
```

## Backend API (`server.js`)

| Endpoint | Method | Description |
|----------|--------|-------------|
| `/api/log` | GET | Returns all CSV rows as JSON |
| `/api/fillup` | POST | Appends a new row to the CSV; auto-assigns next ID |

CSV source: `../MyCar/MyCarLog.csv` (shared with the Streamlit app — never deleted by the server).

## Frontend Data Flow

`GET /api/log` → `_normalise()` → `_applyPeriod()` → `_renderAll()` → header KPIs + stats table + Chart.js chart + activity list

### Key Controller Methods

| Method | Purpose |
|--------|---------|
| `_normalise(records)` | Maps raw CSV columns to typed JS objects; computes `Unit_Price`, `L100km`, `Cost_per_km` |
| `_filterByPeriod(data, period)` | Filters by AllTime / ThisMonth / LastMonth / ThisYear / Custom date range |
| `_computeOverview(data)` | Avg efficiency (L/100km), fuel cost/km, running cost/km for header KPIs |
| `_computeTableStats(data)` | 8-row stats table (avg efficiency, fill-up distance, qty, price, frequency, costs) |
| `_computeTrend(data)` | Per-fill-up series data for Chart.js line/bar charts |
| `_computeMonthly(data)` | Monthly aggregates (fill-up count, total cost) for bar charts |
| `_renderChart(rowIdx)` | Destroys and recreates Chart.js instance based on selected stats table row |

### Chart Row Config (`ROW_CHART_CONFIG`)

Selecting a row in the stats table drives the chart. The 8 rows map to:
1. Fuel Consumption (L/100km) — line
2. Distance Between Fill-ups (km) — line
3. Quantity Per Fill-up (L) — line
4. Fuel Price Per Litre ($/L) — line
5. Fill-ups Per Month — bar (monthly data)
6. Fuel Cost Per km ($/km) — line
7. Fill-up Cost Over Time ($) — line
8. Fuel Cost Per Month ($) — bar (monthly data)

Colours follow Rabobank palette: Orange `#FF6200`, Dark Blue `#003D7C`, Mid Blue `#0065BD`.

## CSV Schema

Same source file as MyCar Streamlit app. Raw columns used:

| Raw Column | Used As |
|------------|---------|
| `ODO` | Odometer (km) |
| `QTY` | Quantity (L) |
| `TOTAL COST` | Total_Cost ($) |
| `DISTANCE` | Distance (km since last fill) |
| `CONSUMPTION` | km/L — authoritative efficiency |
| `PARTIAL_FILL` | 1 = partial fill |
| `MISSED_FILL` | 1 = missed fill |
| `DAY`/`MONTH`/`YEAR` | Combined into JS Date |
| `SERVICE_TYPE` | Mapped: "Fuel Record"→"Fuel", "Service Record"→"Service", "Repair Record"→"Repair" |
| `OCTANE`, `FUEL BRAND`, `FILLING STATION`, `NOTES`, `VEHICLE` | Displayed / stored as-is |

## Key Libraries

- **express** — HTTP server and REST API
- **csv-parse** — Parse CSV to JSON (sync)
- **csv-stringify** — Serialise records back to CSV (sync)
- **SAPUI5 1.108+** — UI framework (loaded from CDN in index.html)
- **Chart.js** — Trend/bar charts (loaded from CDN in index.html)

## Git Workflow

All changes are committed with descriptive messages and pushed to:
`https://github.com/sridhar-kannepalli/MyCarUI5`

Always commit and push after meaningful changes.
