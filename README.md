# LifeTimeStat — Browser Activity Tracker

A Chrome extension that tracks how you spend your time browsing the web, with detailed daily stats, category breakdowns, per-site drill-downs, and historical trends.

## Features

- **Real-time tracking** — Records time spent on every website while the browser is focused and you're active (auto-pauses when idle or window loses focus)
- **Today's popup** — Click the extension icon for an instant summary: total screen time, donut chart by category, and top visited sites with time bars
- **Full dashboard** — A dedicated page with four views:
  - **Overview** — Summary cards, daily activity bar chart, category donut, and top-sites grid
  - **Categories** — Ranked list of categories (Social Media, Entertainment, News, etc.) with one-click drill-down into individual sites per category
  - **Sites** — Full sortable table of every domain visited, with category badge, total time, visits, and avg time per visit; filterable by category
  - **Trends** — Line chart of daily screen time, stacked category trend, and a 90-day activity heatmap calendar
- **Persistent storage** — Data is stored in `chrome.storage.local` and survives browser restarts
- **8 built-in categories** — Social Media, Entertainment, News, Shopping, Productivity, Education, Finance, Gaming (+ Other)
- **No external data** — Everything stays on your device; no accounts, no servers

## Installation

1. Clone or download this repository
2. Open Chrome and navigate to `chrome://extensions`
3. Enable **Developer mode** (toggle in the top-right corner)
4. Click **Load unpacked** and select the folder containing `manifest.json`
5. The LifeTimeStat icon will appear in your toolbar — pin it for easy access

## Project Structure

```
manifest.json          Chrome extension manifest (v3)
background.js          Service worker — tracks active tabs and saves time to storage
categories.js          Website-to-category mapping and shared utilities
popup.html/css/js      Extension popup (today's quick summary)
dashboard.html/css/js  Full dashboard page (opened via "View Full Dashboard")
lib/chart.umd.min.js   Bundled Chart.js v4 (local, no CDN)
icons/                 Extension icons (16×16, 48×48, 128×128)
```

## How Tracking Works

- The background service worker listens for tab activation, URL changes, window focus changes, and idle state transitions
- When you switch to a tab or navigate, a session record `{ url, startTime }` is written to storage
- Every 30 seconds the elapsed time is flushed from memory to storage so data survives a service worker restart
- Time is only counted when the browser window is focused **and** you are not idle (idle threshold: 60 seconds of no input)
- Data is keyed by day (`activity_YYYY-MM-DD`), so trends and historical reports work across multiple days

## Permissions Used

| Permission | Why |
|---|---|
| `tabs` | Read the active tab URL to know which site you're on |
| `storage` | Persist activity data locally |
| `idle` | Detect when the user is idle so we don't count inactive time |
| `alarms` | Periodically flush in-memory time to storage (every 30s) |
