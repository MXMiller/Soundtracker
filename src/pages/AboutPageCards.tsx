import {
  AudioLines,
  BookOpen,
  FileText,
  Link2,
  ListMusic,
  Music2,
  Palette,
  Piano,
  Users,
  MessageCircle,
  Bell,
  Search,
} from "lucide-react";

export default function AboutPageCards() {
  return (
    <div className="content library-page download-page about-card-page">
      <div className="welcome-row">
        <div>
          <div className="eyebrow muted-eyebrow">ABOUT THE PROJECT</div>
          <h1>About Soundtracker</h1>
          <p>A place to keep track of the music and stories you love.</p>
        </div>
      </div>

      <section className="download-card">
        <div className="download-card-copy">
          <div className="download-card-icon"><Music2 size={22} /></div>
          <div>
            <h2>About the project</h2>
            <p>
              I like writing and listening to movie, tv, and, videogame soundtracks. So I made this app as a better way to keep track of them.
            </p>
            <p>
              I made this app as a final project for one of my CS classes. Almost all the coding was done by ChatGPT Codex. The app itself contains NO AI features.
            </p>
            <p>
              I'm using the free tier of Supabase and Cloudflare for this so there's not much storage. If this thing gets popular and I can make enough money from it I'd like to upgrade for more database storage, support for album art/profile pictures, and hopefully hire developers better than me to make a human-made version. 
            </p>
            <p>I hope this helps you make something cool :)</p>
          </div>
        </div>
      </section>

      <section className="download-differences about-features-section">
        <h2>What Soundtracker can do</h2>
        <p className="about-feature-intro">
          Soundtracker is an app for developing your own soundtracks or analyzing other people's soundtracks.
        </p>
        <div className="download-difference-grid">
          <article>
            <BookOpen size={19} />
            <h3>Soundtrack contents</h3>
            <p>Every soundtrack has story items (characters, settings, themes, other), leitmotifs, and a tracklist. Each has its own details page with more information and links to related items.</p>
          </article>
          <article>
            <Palette size={19} />
            <h3>Color coding</h3>
            <p>Soundtracks and story items can all be color coded.</p>
          </article>
          <article>
            <Piano size={19} />
            <h3>Keys and instruments</h3>
            <p>Story items and leitmotifs can have instruments; story items, leitmotifs, and tracks can have key signatures.</p>
          </article>
          <article>
            <Link2 size={19} />
            <h3>Leitmotif references</h3>
            <p>Leitmotifs can reference and be referenced by other leitmotifs.</p>
          </article>
          <article>
            <ListMusic size={19} />
            <h3>Track details</h3>
            <p>Tracks can specify when and how leitmotifs appear, with timestamps that seek to the right moment in compatible players.</p>
          </article>
          <article>
            <ListMusic size={19} />
            <h3>Automatic album and track imports</h3>
            <p>Import supported albums and playlists to add their tracks, composers or artists, and listening links. Importing a track can also fill in its title and album details.</p>
          </article>
          <article>
            <AudioLines size={19} />
            <h3>Built-in media players</h3>
            <p>Play linked songs from track cards and details pages using embedded players for supported services such as YouTube, Spotify, and SoundCloud.</p>
          </article>
          <article>
            <Music2 size={19} />
            <h3>Sheet music and MIDI</h3>
            <p>Leitmotifs can link to sheet music and display uploaded MIDI as a playable piano roll, with adjustable tempo and volume.</p>
          </article>
          <article>
            <Users size={19} />
            <h3>People and following</h3>
            <p>Follow creators, browse a feed of their public soundtracks, and see follower and following lists on profiles.</p>
          </article>
          <article>
            <MessageCircle size={19} />
            <h3>Discussion and messages</h3>
            <p>Comment and reply on soundtracks that allow discussion, mention users, and send private messages to other members.</p>
          </article>
          <article>
            <Bell size={19} />
            <h3>Notifications and safety</h3>
            <p>Get notifications for follows, comments, mentions, shares, and messages. Block users and report concerning profiles or comments.</p>
          </article>
          <article>
            <Search size={19} />
            <h3>Discover soundtracks</h3>
            <p>Search by soundtrack details and tags, filter by genre, medium, mood, progress, and visibility, and sort by recent updates or favorites.</p>
          </article>
          <article>
            <FileText size={19} />
            <h3>Import and export</h3>
            <p>Soundtracks can be saved locally by exporting and importing them as .md files.</p>
          </article>
        </div>
      </section>

      <aside className="about-support-box">
        <p>
          For support, email <a className="about-support-email" href="mailto:soundtrackersupport@gmail.com">soundtrackersupport@gmail.com</a>.
          <br />
          (fyi, I’m not that good at web development, so response time and quality may vary.)
        </p>
      </aside>

      <footer className="page-footer">Soundtracker <span>·</span> Your music, connected to the story.</footer>
    </div>
  );
}
