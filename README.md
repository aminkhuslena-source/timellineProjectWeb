# Төслийн явц

A project progress website for construction projects, in Mongolian. It shows deadlines on one timeline, and who is responsible for each task and why it is stuck.

**Open it:** https://aminkhuslena-source.github.io/timellineProjectWeb/

## What it does

- Timeline by day, week, month or everything, with a step filter and search
- Problem list with assignee, cause and deadline
- Project and task cards, with file attachments
- Calendar, "My tasks" and a free notes page for each project
- Light and dark, computer and phone

Red means late, yellow means 7 days or less left or no progress for 7 days, green means on time.

## Where the data is

Everything you add is saved in your own browser. It is not sent anywhere, and other people and other devices do not see it. Clearing the browser's site data deletes it.

The first visit shows a made-up sample project. To move data to another browser, use **Цэс → Өгөгдөл татах** (download), then **Өгөгдөл оруулах** (import) there. Import replaces what is in that browser. Attached files are not included.

## Code

- `index.html`: the whole page, no build step
- `local.js`: saves data in the browser (localStorage, and IndexedDB for files)
- Every push to `main` deploys the site

To run it locally: `python -m http.server`, then open http://localhost:8000.

Do not commit project data, contracts, salaries, ID numbers or client secrets. This repository is public.
