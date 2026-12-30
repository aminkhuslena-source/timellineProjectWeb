# Төслийн явц

A project progress page for construction projects, in Mongolian. It shows deadlines on one timeline, and who is responsible for each task and why it is stuck.

- **Working version:** https://claude.ai/artifact/QZrVD2msM4P5NLnXQzPwcM (you need access to it)
- **This site:** https://aminkhuslena-source.github.io/timellineProjectWeb/

The GitHub Pages site opens empty, with a button to the working version. Projects, tasks, people and files are saved on claude.ai, so nothing loads or saves here.

Every push to `main` deploys the site again.

## What it does

- Timeline by day, week, month or everything, with a step filter and search
- Problem list with assignee, cause and deadline
- Project and task cards, with file attachments
- Calendar, "My tasks" and a free notes page for each project
- Light and dark, computer and phone

Red means late, yellow means 7 days or less left or no progress for 7 days, green means on time.

## Code

Everything is in `index.html`: one file, no build step. It uses the `db`, `assets` and `downloads` features that claude.ai gives to pages.

Do not commit project data, contracts, salaries, ID numbers or client secrets. This repository is public.
