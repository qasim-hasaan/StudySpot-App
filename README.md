# StudySpot

<a href="https://studyspot-app-seven.vercel.app"><img src="docs/screenshots/home.webp" alt="StudySpot homepage: the headline Find a seat before you leave the lecture hall, a search box, and a live campus map of open seats per study space" width="100%"></a>

Find a free study seat on campus before walking there, and book it.

**Live: [studyspot-app-seven.vercel.app](https://studyspot-app-seven.vercel.app)** · Plain HTML, CSS and JavaScript · Supabase · Vite

## The problem

At busy times students walk from library to library looking for a free desk, and the people who run those spaces have no simple way to say "we're full" or "the atrium has room". StudySpot puts a live open-seat count on every study space, lets students book a seat ahead, and gives staff a quick way to keep the numbers honest.

## Who it's for

- **Students** looking for somewhere to study: quiet or group, with Wi-Fi or power outlets, open now.
- **Staff** who run study spaces and update seat counts, opening hours and closures through the day.

## What it does

**For students**
- Live campus map with open seats per space and a "best bet right now" pick that skips full spaces.
- Keyword search over name, type and location; filter by type, open seats, Wi-Fi and power outlets; sort by most seats, least busy or name.
- Space page with photo, live seat plan, today's hours, noise level, facilities and directions.
- Book a 90-minute slot up to three days ahead. Full and already-started slots are blocked.
- My bookings: a pass with QR code and booking code, a live countdown, cancel before the start, and past sessions with **Book again**.
- Save spaces to a Saved page that persists across log-ins.

**For staff**
- Seat counter (−5, −1, +1, +5) with a single save, open or close a space with a reason, occupancy and bookings-today stats, and a change log.
- Add and edit spaces in a dialog with a live preview of the student card.

**Accounts and access**
- Email and password sign-up (you land logged in), log-in errors, duplicate emails blocked. Sign-up links to the [Terms of use](pages/terms.html).
- Every sign-up is a student. Only SQL can make an account staff, and Supabase row-level security refuses student writes to seat counts and spaces; the staff portal shows "Staff only" to students.

## Booking flow

1. Open a space from the map, the list or a shared link.
2. Pick a day (today and the next two) and a free 90-minute slot.
3. Log in if needed, then confirm. The pass with a QR code and booking code appears on **My bookings**.
4. Show the code at the desk within 15 minutes of the start time (the policy shown to students; check-in itself happens at the desk).
5. Cancel any time before the start; past sessions move to **Past**.

## Screens

<table>
  <tr>
    <td width="50%"><img src="docs/screenshots/home-2.webp" alt="Study spaces list with type, open seats, Wi-Fi and power outlet filters and cards showing seat plans"><br><sub><b>Study spaces</b> · filters, sort and seat plans</sub></td>
    <td width="50%"><img src="docs/screenshots/space.webp" alt="Business School Atrium page with photo and the Book a seat panel with day and time choices"><br><sub><b>Space page</b> · day and 90-minute slot picker</sub></td>
  </tr>
  <tr>
    <td colspan="2"><img src="docs/screenshots/space-2.webp" alt="Space details: live seats, today's hours, noise level, facilities and directions, next to the booking panel"><br><sub><b>Details</b> · live seats, hours, noise, facilities and directions</sub></td>
  </tr>
</table>

<p>
  <img src="docs/screenshots/home-m.webp" alt="Homepage on a phone" width="32%">
  <img src="docs/screenshots/space-m.webp" alt="Space page on a phone" width="32%">
</p>

Screenshots are from the live site (December 2026), logged out.

## Stack

| Layer | Choice |
| --- | --- |
| Pages | Plain HTML, CSS and JavaScript modules, one script per page; no framework |
| Build | Vite (multi-page build into `dist/`) |
| Accounts and data | Supabase: Auth, Postgres, row-level security, Realtime for seat counts |
| Booking pass | `qrcode` |
| Tests | `node:test` on the pure helpers (filter, sort, hours, slots, bookings) |
| Hosting | Vercel, with a strict Content-Security-Policy and anti-framing headers (`vercel.json`) |

## Folder structure

```
index.html              Home: hero, search, study spaces
pages/                  login, register, saved, space (details + booking), bookings, admin (staff portal), terms
css/                    base.css (tokens, forms, buttons), layout.css (header, pages)
js/
  config.js             Supabase URL, anon key, optional email domain
  lib/                  supabase.js, auth.js, saved.js, bookings.js, utils.js, spaces.js (filter, sort, hours, slots; tested)
  components/           header.js (hamburger nav + footer), spaceCard.js
  pages/                one script per page
assets/                 favicon.svg
supabase/               schema.sql (tables, rules, seed data), 02 to 06 updates
vercel.json
```

## Run locally

Needs Node 22 or later.

```bash
npm install
npm run dev      # Vite dev server; open the printed address
npm test         # 14 tests for the filter, sort, slot, booking and seat-update helpers
npm run build    # production build into dist/
npm run preview  # serve the build
```

Without the bookings tables (step 5 below) the site runs in **demo mode**: spaces use made-up hours, descriptions and directions, slot availability is simulated, and bookings are kept in the browser (localStorage) only.

## Supabase setup

1. **Project:** create a Supabase project. In SQL Editor run `supabase/schema.sql`, then `supabase/02_demo_features.sql` (both can be re-run safely; keep that order).
2. **Keys:** Project Settings > API. Copy the Project URL and anon key into `js/config.js`. The anon key is public by design; the row-level security rules in the SQL files are what protect the data. Never put the service role key in this repository. If you use a different Supabase project, also replace its address in the `Content-Security-Policy` header in `vercel.json`, or the browser will block the requests.
3. **No email confirmation:** Authentication > Providers > Email > turn "Confirm email" off. (`02_demo_features.sql` also auto-confirms new accounts as a backup.)
4. **Roles:** every sign-up is a **student**. To make a staff account, edit the admin email in `supabase/04_separate_roles.sql` and run it. The header shows a Student or Admin badge.
5. **Bookings and staff portal:** run `supabase/05_bookings_and_staff.sql` (photos, hours, open/closed, extra facilities, the bookings table with its rules, the staff change log). Then `supabase/06_demo_data.sql` for the same made-up content in the database: hours, directions, four extra spaces, fresh seat counts and some staff activity.
6. **If staff cannot edit:** run `supabase/03_fix_admin.sql`, then log out and back in.
7. **URL settings:** Authentication > URL Configuration. Set Site URL to your deployed address.

## Deploy

Vercel: Add New > Project > import the repository. Vercel reads `vercel.json` (Vite, `npm run build`, output `dist`). Pushes to `main` deploy to production. GitHub Actions runs the tests and the build on every pull request.

## Manual test checklist

- Filter to Quiet, tick "Open seats", sort by name; "Clear filters" brings back every space.
- Register (you land logged in, no email step), log in, a wrong password shows an error, the same email twice is blocked, log out works.
- Search "library", search "xyz" (shows "No study spaces found"), clear the box (shows all).
- As a student, Save a space; it appears on the Saved page and stays after logging out and back in.
- As staff, add a space, edit its details, delete it. Set open seats above the total (rejected), then a valid number. Open the home page in another tab and watch it change.
- Open a space, pick a day and time, book it; the pass with QR code appears on My bookings. Cancel it; it moves to Past.
- As staff, tap +1 a few times (one save), close a space with a reason (students cannot book it), and add a space with the dialog.
- As a student, the Staff portal link is hidden and `/pages/admin.html` shows "Staff only".
- Resize below 860px: the hamburger menu appears.

## Status and known limitations

Working prototype, built against user stories on a Trello board (US-01 accounts, US-02 search, US-11 staff seat updates, plus booking and the staff portal).

- **The live site is in demo mode.** The bookings SQL (step 5) has not been run on its database, so bookings made there are saved in that browser only and slot availability is simulated.
- The campuses, spaces, hours and staff activity are made up for the demo; no institution is involved.
- The demo simulates small, staggered seat-count changes for seeded spaces. After the bookings and staff migration, the site displays the counts and update times recorded by staff.
- Email confirmation is turned off to keep sign-up quick for the demo.

## Credits

Space photos from [Unsplash](https://unsplash.com) (Unsplash License) by Drahomír Hugo Posteby-Mach, Johannes Mändle, Arthur Tseng, Declan Sun, Ilya Semenov, Allen Y, Tim Schmidbauer and CoWomen.
