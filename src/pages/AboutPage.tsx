export default function AboutPage() {
  return (
    <div className="content library-page about-page">
      <div className="welcome-row">
        <div>
          <h1>About Soundtracker</h1>
          <p>
            I like writing and listening to movie, tv, and, videogame soundtracks. 
            So I made this app as a better way to keep track of them.
            <br /><br />
            I made this app as a final project for one of my CS classes. 
            Almost all the coding was done by ChatGPT Codex. 
            The app itself contains no AI features.
            <br /><br />
            I'm using the free tier of Supabase and Cloudflare for this so there's 
            not much storage. If this thing gets popular and I can make enough 
            money from it I'd like to upgrade for more storage and album/profile pictures. 
            <br /><br />
            I hope this helps you make something cool :)
          </p>
          <h2>Features</h2>
          <p>
            Soundtracker is a place to develop your own soundtracks or analyze other peoples soundtracks.
            <br /><br />
            Every soundtrack has story items (characters, settings, themes, other), leitmotifs, and a tracklist. 
            Each of these have their own details page with more info and links to other story items they're realted to. 
            For example, a characters page maight have a link to that characers leitmotif. 
            <br /><br />
            Soundtracks and story items can all be color coded. 
            <br /><br />
            Story items can have assocaited key signatures and instruments. 
            <br /><br />
            Leitmotifs can reference and be referenced by other leitmotifs. 
            <br /><br />
            Tracks can specifiy when/how leitmotifs appear. 
            <br /><br />
            Soundtracks can be saved locally by exporting and importing them as .md files. 
          </p>
        </div>
      </div>
    </div>
  );
}
