# Soundtracker

Soundtracker is an app for developing your own soundtracks or analyzing other people's soundtracks.

Web app URL: [soundtracker.maxmiller.workers.dev](https://soundtracker.maxmiller.workers.dev)

## What you can do

### Accounts and profiles

- Create an account and sign in with Supabase Auth.
- Edit your username, profile description, and profile icon color; signed-in users can view other users' profiles.
- Change or reset your password through an email link.
- Delete your account from your profile settings after entering its email address and password again.
- Share soundtracks with specific users using view or edit access.
- Follow creators, browse their public and open soundtracks in a Following feed, and manage follower/following lists from Profile settings.
- View soundtrack contributions on their own page and see an individual story item, leitmotif, or track’s history from its detail page, with entries such as “Max added a character Jeff” or “Max edited a leitmotif Jeff’s Theme.”
- Set a profile to public or private. Public profiles accept follows and messages from any signed-in user; private profiles require approval for follow requests and limit messages to accepted followers.
- Send private messages to other signed-in users. Messages opens to existing conversations, and a user search starts only when requested. Blocks prevent new messages and hide blocked creators from discovery.
- Receive notifications for follows, soundtrack shares, comments, replies, mentions, and messages.

### Community and discovery

- Discuss soundtracks you can access with comments and replies. Creators can turn comments off for each soundtrack; users can delete their own comments and report comments, soundtracks, profiles, or messages.
- Moderators can maintain a blocked-word and phrase list. Supabase rejects new comments, messages, profile text, and soundtrack text that matches a listed term, including when it appears inside a longer word or uses case/punctuation changes, spaced-out or repeated letters, symbol masking, or common lookalike substitutions.
- Mention a user with `@username` in a comment to notify them. Limits are 12 comments per user per minute, 20 direct messages per minute, 100 follows per hour, and 10 reports per hour.
- Add up to 12 general tags and structured genre, medium, mood, and project-status values. Explore searches soundtrack details and all tags, offers filters for each category and visibility, and sorts by recent updates or favorites.
- The soundtrack header shows its owner and people with view or edit access, and recent soundtrack updates are attributed to their editor. Sharing remains controlled by the soundtrack owner.

On the web app, visitors without an account can browse open and public soundtracks in **Explore** and use the **About** and **Download** pages. A sign-in is required to create or manage soundtracks, use **My Library**, **Favorites**, and **Shared with me**, view profiles, or use **Following**, **Notifications**, and **Messages**. The offline app can be used without an account.

### Soundtracks

A soundtrack has a title, one or more composers, an optional description, multiple playlist or album links, a visibility setting, and an optional custom color. Owners can create empty album/playlist sections or attach a listening link to each one. Albums and playlists can have a name, composer(s), description, and order; they can be edited, deleted, reordered, and opened on their streaming service. Tracklist sections group tracks by album or playlist, and track numbers are ordered within each section. Tracks can be dragged between sections. When a supported link is entered for a new album or track, Soundtracker can retrieve its name and creator/composer information and offer to fill those fields. Owners can also import a linked album or playlist's track list; supported imports add missing tracks with their title, artist/composer, and individual listening link.

Its contents are organized into four views:

- **Story view:** Characters, settings, themes, and other story items. Each can have a description, custom color, musical key, instruments, and associations with leitmotifs and tracks. Story items have individual detail pages.
- **Leitmotifs:** Musical ideas with descriptions, separate optional sheet-music links and MIDI files, associated story items, and references to other leitmotifs. Users can upload a MIDI file up to 1 MB and set its bar count and time signature; the piano-roll visualizer shows bar lines and beat guides. Detail pages show both **References** and **Referenced by**.
- **Tracklist:** Tracks have a number, title, composer(s), description, optional external listening link, and type: **Score**, **Song**, or **Musical Number**. The track type appears on the track detail page. Tracks sort by number within their album or playlist and can be reordered by dragging, moving them between albums, or changing their track number. New tracks default to the album's composer(s), when set, or the soundtrack's composer(s). A track's play control opens its built-in player when its link supports playback; track detail pages also show the player. Leitmotif appearances can include timestamps and story descriptions, and supported players can seek to an appearance's timestamp.
- **Whiteboard:** A navigable graph of story items, leitmotifs, tracks, and their associations. Nodes can be moved and linked; relationship labels can be edited. Filters show or hide node and relationship types. The board includes zoom, pan, fullscreen, a minimap, and a reset-to-default layout control.

Soundtrack, story item, leitmotif, and track names can have custom colors. Users can drag to reorder their library, story items, and leitmotifs. Soundtrack and item pages include links to related items.

### Visibility and sharing

- **Open:** Anyone can view the soundtrack. Signed-in users can edit it; only its owner can delete it.
- **Public:** Anyone can view it. The owner can assign named users the Viewer, Commenter, or Editor role; only its owner can delete it.
- **Private:** Only its owner and specifically invited users can view it. Invited users can be assigned the Viewer, Commenter, or Editor role; only the owner can delete it.

### Import, export, and offline use

- Export a soundtrack as a readable Markdown (`.md`) file. The file also contains Soundtracker data so importing it creates a new private soundtrack with its internal associations and page links preserved.
- Download a self-contained offline HTML copy of the app. When a signed-in user downloads it, their owned soundtracks are included and loaded into the local app. The offline app does not require an account, stores its library on that device, and does not connect to profiles, follows, comments, messages, notifications, or shared server soundtracks. External listening links still need an internet connection.

## Run locally

Requirements: Node.js and npm.

1. Install the packages:

   ```sh
   npm install
   ```

2. Create a `.env` file in the project root with your Supabase project URL and browser-safe publishable key:

   ```dotenv
   VITE_PUBLIC_SUPABASE_URL=https://your-project-ref.supabase.co
   VITE_PUBLIC_SUPABASE_PUBLISHABLE_KEY=your-publishable-key
   ```

   `VITE_PUBLIC_APP_URL` is optional. If set, it is used for authentication email redirects; otherwise, the app uses the current site origin. Add the deployed URL and local development URLs to Supabase Auth's redirect URL allow list.

3. Start the local development server:

   ```sh
   npm run dev
   ```

   Open the local URL printed by Vite (usually `http://localhost:5173`).

To build and preview the production bundle, run `npm run build` and then `npm run preview`.

Do not put Supabase service-role keys, secret keys, or management tokens in `VITE_` variables or browser code. The app uses only the public project URL and publishable key in the browser.

## Supabase and database design

The deployed website uses Supabase Auth and PostgreSQL. The browser stores each complete soundtrack as JSONB in `soundtracker_soundtrack_documents`; supporting tables store sharing permissions (`soundtracker_document_access`), favorites (`soundtracker_favorites`), and each user's library order (`soundtracker_user_library_order`). Social features add separate tables for follows, blocks, comments, notifications, activity, direct messages, and content reports. The `soundtracker_popular_soundtracks` view exposes aggregate favorite counts for discovery without exposing who favorited a soundtrack. Profile data is stored separately, and the `public_profiles` view exposes profile details without exposing email addresses. Row Level Security controls access to these tables.

For a new Supabase setup, apply the migrations in `supabase/migrations` in timestamp order. If the social features are already installed, apply any newer migrations that are not yet applied. They add the social tables, profile rules, activity history, discussion permissions, rate limits, and blocked-word moderation. To enable the in-app Moderation page for an administrator, add their Supabase Auth user ID to `soundtracker_moderators` from the SQL Editor:

```sql
insert into public.soundtracker_moderators (user_id)
values ('YOUR_AUTH_USER_ID');
```

Moderators can review reports, remove reported comments or messages, change report status, and manage blocked words and phrases. The blocked-term list starts empty; moderators add the terms to enforce from the Moderation page. Matching ignores capitalization and punctuation, catches embedded terms, spaced and repeated letters, symbol masking, and common lookalike substitutions. This is a content filter and report queue, not an automated account suspension system.

The repository's [`soundtracker-schema.sql`](soundtracker-schema.sql) is a normalized relational reference model. It is **not** the schema used by the current website, which stores the soundtrack contents in JSONB. The ERD below illustrates that normalized reference model, not the deployed document tables.

Playlist import uses the `import-playlist` Supabase Edge Function. Deploy it with `supabase functions deploy import-playlist`. Add secrets in the Supabase dashboard or with `supabase secrets set`: Spotify import requires `SPOTIFY_CLIENT_ID` and `SPOTIFY_CLIENT_SECRET`; YouTube playlist import requires `YOUTUBE_DATA_API_KEY`. Apple Music album import uses the public iTunes lookup endpoint and does not need a secret. Track-list imports currently support Spotify albums/playlists, YouTube playlists, and Apple Music albums. Link metadata lookup also supports Spotify, YouTube, SoundCloud, Mixcloud, and Apple Music. Track playback uses embedded players where a provider supports them; other links can still open on their source site.

The repository does not currently include a complete first-time database setup script. It does include:

- [`supabase/functions/delete-account/index.ts`](supabase/functions/delete-account/index.ts), the Supabase Edge Function that verifies the signed-in user, removes their app data and owned soundtracks, then deletes their Auth account. The function runs on Deno and uses a server-only Supabase key.
- [`supabase/functions/import-playlist/index.ts`](supabase/functions/import-playlist/index.ts), the Supabase Edge Function that reads supported public playlist/album track lists from their provider APIs.
- [`supabase/migrations/20261207203000_grant_service_role_account_cleanup_permissions.sql`](supabase/migrations/20261207203000_grant_service_role_account_cleanup_permissions.sql), the database permissions migration required by the deletion function.

Authentication email confirmation and password recovery depend on Supabase Auth email templates, redirect URL settings, and a working SMTP configuration.

![Reference database ERD](./repo_assets/Soundtracker_ERD.webp)

## Tech stack

- React and TypeScript for the interface.
- Vite for local development and production builds.
- Supabase Auth and PostgreSQL for online accounts and soundtrack data.
- Supabase Edge Functions (Deno) for server-side account deletion.
- Cloudflare Workers for the hosted web app.

![System design](./repo_assets/Soundtracker_system_design.png)

## Possible future improvements

- A way to specify when a leitmotif appears in the movie/episode/game. 
- A way to approve or reject changes to open soundtracks, maybe semi-open soundtracks?
- Custom linked images for story items, leitmotifs, and other things not tied to a linked album/playlist. 
- Custom instruments/soundfonts for midi playback. 
- Custom domain with page specific urls. 
- Save a history of previous version for soundtracks.
- More database storage. 
- Make a human-made version. 
