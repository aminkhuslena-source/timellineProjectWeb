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

In a Supabase database that only signed-in company accounts can open. **Цэс → Өгөгдөл татах** downloads a copy, without attached files.

With `config.js` set to `null`, the page needs no sign-in, shows a sample project, and keeps everything in each person's own browser.

## Sharing data between people

On when `config.js` is filled in, as it is here. To set it up for another project:

1. Create a Supabase project and run `supabase.sql` in its SQL Editor, with your company's domain filled in.
2. In Google Cloud, create a Web application client and add the site's full address under Authorized redirect URIs. In Supabase, turn on Google under Authentication and enter that client ID. No client secret is needed.
3. Put the project URL, the publishable key and the client ID in `config.js`. Never put a secret or service_role key there.

People then sign in with their work Google account, and everyone sees the same projects, tasks, notes and files.

## Editing in a Google Sheet

Optional. Run `supabase-sheet.sql`, then let the Google Apps Script in `sheet-script` send a Sheet to the `sync_sheet` function. It needs no secret: add the client ID that its `clientId` function prints to Google in Supabase. From the first send, projects, tasks and people come from the Sheet and this page only shows them. Notes and files are still added here.

## Code

- `index.html`: the whole page, no build step
- `local.js`: saves data in the browser (localStorage, and IndexedDB for files)
- `cloud.js`: saves data in Supabase instead, when `config.js` is filled in
- `menu.js`: import and download
- `supabase.sql`: the database and who may use it
- `supabase-sheet.sql`: optional, takes tasks from a Google Sheet
- Every push to `main` deploys the site

To run it locally: `python -m http.server`, then open http://localhost:8000.

Do not commit project data, contracts, salaries, ID numbers or client secrets. This repository is public.
