# StudySpot

Find a free study seat on campus. Plain HTML, CSS and JavaScript with Supabase for accounts and data, ready for GitHub and Vercel. Vite builds the site into `dist/`.

**Live site:** https://studyspot-app-seven.vercel.app

Covers the Done cards on the Trello board:

| Card | What it does |
|------|--------------|
| US-01 Account and login | Register with email and password, log in, wrong-password error, duplicate email blocked, logged-in state, log out |
| US-02 Search study spaces | Keyword search over name, type and location; full list when empty; "No study spaces found" message |
| US-11 Update availability | Admin sets open seats (0 to total); students see it within seconds; student access refused by database rules |
| Demo extras | Sign up logs you straight in; students save spaces to a Saved page; admin adds, edits (all details) and deletes spaces |
| Space details and booking | Photo, live seats, opening hours, noise level and facilities for each space; book a 90-minute slot up to 3 days ahead; full and past slots are blocked; share link |
| My bookings | Pass with QR code and booking code, live countdown, cancel before the start, past sessions with Book again |
| Staff portal | Seat counter (-5/-1/+1/+5), open or close a space with a reason, occupancy and bookings-today stats, change log, add/edit dialog with a live student-card preview |
| Find a seat faster | Live campus map with a best-bet pick and "updated Xs ago" label; filter by type, open seats, Wi-Fi and power outlets; sort by most seats, least busy or name |

## Folder structure

```
studyspot/
  index.html              Home: hero, search, study spaces
  pages/                  login, register, saved, space (details + booking), bookings, admin (staff portal)
  css/                    base.css (tokens, forms, buttons), layout.css (header, pages)
  js/
    config.js             Supabase URL, key, optional email domain
    lib/                  supabase.js, auth.js, saved.js, bookings.js, utils.js, spaces.js (filter, sort, hours, slots; tested)
    components/           header.js (hamburger nav + footer), spaceCard.js
    pages/                one script per page
  assets/                 favicon.svg
  supabase/               schema.sql (tables, rules, seed data), 02 to 05 updates
  vercel.json
```

## Setup

1. **Supabase:** create a project. In SQL Editor run `supabase/schema.sql`, then `supabase/02_demo_features.sql` (both can be re-run safely; always keep that order).
2. **Keys:** Project Settings > API. Copy the Project URL and anon key into `js/config.js`.
3. **No email confirmation:** Authentication > Providers > Email > turn "Confirm email" off. (`02_demo_features.sql` also auto-confirms new accounts as a backup.)
4. **Roles:** every sign-up is a **student**. Only SQL can make an admin: run `supabase/04_separate_roles.sql` after editing your admin email in it. The header shows a Student or Admin badge so you always know which account you are in.
5. **Bookings and staff portal:** run `supabase/05_bookings_and_staff.sql`. It adds photos, hours, open/closed and extra facilities to spaces, the bookings table with its rules, and the staff change log. Until it runs, the site is in **demo mode**: spaces use made-up hours, descriptions and directions, slot availability is simulated, and bookings are kept in the browser (localStorage) only.
   Then run `supabase/06_demo_data.sql` for the same made-up content in the database: hours, directions, four extra spaces, fresh seat counts and some staff activity history.
6. **If admin cannot edit:** run `supabase/03_fix_admin.sql`, then log out and back in.
7. **Run locally:** `npm install`, then `npm run dev` and open the printed address. `npm test` checks the filter and sort helpers.
8. **GitHub:** `git init`, commit, push to a new repository.
9. **Vercel:** Add New > Project > import the repository. Vercel reads `vercel.json` (Vite, `npm run build`, output `dist`). Deploy.
10. **Supabase URL settings:** Authentication > URL Configuration. Set Site URL to your Vercel address.

## Test checklist

- Filter to Quiet, tick "Open seats", sort by name; "Clear filters" brings back every space.

- Register (you land logged in, no email step), log in, wrong password shows an error, same email twice is blocked, log out works.
- Search "library", search "xyz" (shows the empty message), clear the box (shows all).
- As a student, press Save on a space; it appears on the Saved page and stays after logging out and back in.
- As admin, add a space, edit its details, delete it. Set open seats above the total (rejected), then a valid number. Open the home page in another tab and watch it change.
- Open a space, pick a day and time, book it; the pass with QR code appears on My bookings. Cancel it; it moves to Past.
- As staff, tap +1 a few times (one save), close a space with a reason (students cannot book it), and add a space with the dialog.
- As a student, the Staff portal link is hidden and `/pages/admin.html` shows "Staff only".
- Resize below 860px: the hamburger menu appears.

Space photos: [Unsplash](https://unsplash.com) (Unsplash License) by Drahomír Hugo Posteby-Mach, Johannes Mändle, Arthur Tseng, Declan Sun, Ilya Semenov, Allen Y, Tim Schmidbauer and CoWomen.
