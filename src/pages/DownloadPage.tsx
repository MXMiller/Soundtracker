import { useState } from "react";
import { Check, Download, Globe2, HardDrive } from "lucide-react";
import type { Soundtrack } from "../types";
import type { UserProfile } from "../types/supabase";

const OFFLINE_USER_ID = "offline-local-user";

function createWorkspaceId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();
  return `workspace-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

async function getOfflineFontStyles(): Promise<string> {
  const fontLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href*="fonts.googleapis.com"]'));
  if (!fontLinks.length) return "";
  try {
    const styles = await Promise.all(fontLinks.map(async (link) => {
      const response = await fetch(link.href);
      return response.ok ? response.text() : "";
    }));
    const faces = styles.flatMap((css) => css.match(/@font-face\s*\{[^}]*\}/g) || [])
      .filter((face) => /unicode-range:[^}]*U\+0000-00FF/i.test(face) || /unicode-range:[^}]*U\+0100-02BA/i.test(face));
    const urls = Array.from(new Set(faces.flatMap((face) =>
      Array.from(face.matchAll(/url\((?:['"])?(https:\/\/[^)'"\s]+)(?:['"])?\)/g), (match) => match[1]),
    )));
    const embeddedFonts = new Map<string, string>();
    await Promise.all(urls.map(async (url) => {
      try {
        const response = await fetch(url);
        if (!response.ok) return;
        const bytes = new Uint8Array(await response.arrayBuffer());
        let binary = "";
        for (let offset = 0; offset < bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
        }
        embeddedFonts.set(url, `data:font/woff2;base64,${btoa(binary)}`);
      } catch {
        /* Browser fallback fonts still keep the offline app readable. */
      }
    }));
    return faces
      .filter((face) => Array.from(face.matchAll(/url\((?:['"])?(https:\/\/[^)'"\s]+)(?:['"])?\)/g)).every((match) => embeddedFonts.has(match[1])))
      .map((face) => face.replace(/url\((?:['"])?(https:\/\/[^)'"\s]+)(?:['"])?\)/g, (_match, url: string) => `url("${embeddedFonts.get(url)}")`))
      .join("\n");
  } catch {
    return "";
  }
}

export default function DownloadPage({
  soundtracks,
  favoriteIds,
  ownerId,
  profile,
}: {
  soundtracks: Soundtrack[];
  favoriteIds: string[];
  ownerId: string;
  profile: UserProfile;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [downloaded, setDownloaded] = useState(false);
  const ownedSoundtracks = soundtracks
    .filter((soundtrack) => soundtrack.ownerId === ownerId)
    .sort((first, second) =>
      (first.userLibraryOrder ?? first.libraryOrder ?? 0) -
      (second.userLibraryOrder ?? second.libraryOrder ?? 0),
    );

  async function downloadOfflineApp() {
    setBusy(true);
    setError("");
    setDownloaded(false);
    try {
      const appScript = Array.from(document.querySelectorAll<HTMLScriptElement>('script[type="module"][src]'))
        .find((script) => !new URL(script.src).pathname.includes("/src/"));
      const styleLinks = Array.from(document.querySelectorAll<HTMLLinkElement>('link[rel="stylesheet"][href]'))
        .filter((link) => new URL(link.href).origin === window.location.origin);
      let appCode: string;
      let styleSheets: string[];
      const isDevelopmentSource = !appScript || /\.(?:tsx?|mts|cts)$/i.test(new URL(appScript.src).pathname);
      if (isDevelopmentSource) {
        const response = await fetch("/__soundtracker_offline_assets", { cache: "no-store" });
        if (!response.ok) {
          throw new Error("Could not prepare the offline app bundle. Please try again from the published Soundtracker website.");
        }
        const assets = await response.json() as { appCode: string; styleSheets: string[] };
        appCode = assets.appCode;
        styleSheets = assets.styleSheets;
      } else {
        if (!styleLinks.length) {
          throw new Error("The app's styles could not be found. Please try again from the published website.");
        }
        const appUrl = new URL(appScript.src, window.location.href);
        const [appResponse, ...styleResponses] = await Promise.all([
          fetch(appUrl),
          ...styleLinks.map((link) => fetch(new URL(link.href, window.location.href))),
        ]);
        if (!appResponse.ok || styleResponses.some((response) => !response.ok)) {
          throw new Error("Could not prepare the offline app files. Please try again from the published website.");
        }
        [appCode, ...styleSheets] = await Promise.all([
          appResponse.text(),
          ...styleResponses.map((response) => response.text()),
        ]);
      }
      const exportedSoundtracks = ownedSoundtracks.map((soundtrack, index) => ({
        ...soundtrack,
        ownerId: OFFLINE_USER_ID,
        ownerName: profile.username,
        visibility: "private" as const,
        collaborators: {},
        libraryOrder: index + 1,
        userLibraryOrder: index + 1,
      }));
      const exportIds = new Set(exportedSoundtracks.map((soundtrack) => soundtrack.id));
      const bootstrap = {
        version: 1,
        workspaceId: createWorkspaceId(),
        soundtracks: exportedSoundtracks,
        favoriteIds: favoriteIds.filter((id) => exportIds.has(id)),
        profile: {
          ...profile,
          id: OFFLINE_USER_ID,
          profile_image_file_path: null,
        },
      };
      const json = JSON.stringify(bootstrap).replace(/</g, "\\u003c");
      const fontStyles = await getOfflineFontStyles();
      const css = `${styleSheets.join("\n")}\n${fontStyles}`.replace(/<\/style/gi, "<\\/style");
      const inlineApp = appCode
        .replace(/<\/script/gi, "<\\/script")
        .replace(/\n?\/\/# sourceMappingURL=.*$/gm, "");
      const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <meta name="theme-color" content="#f8f7f4" />
    <meta name="description" content="Your Soundtracker library, stored on this device." />
    <title>Soundtracker Offline</title>
    <style>${css}</style>
  </head>
  <body>
    <div id="root"></div>
    <script>window.__SOUNDTRACKER_OFFLINE_BOOTSTRAP__=${json};</script>
    <script type="module">${inlineApp}</script>
  </body>
</html>`;
      const url = URL.createObjectURL(new Blob([html], { type: "text/html;charset=utf-8" }));
      const anchor = document.createElement("a");
      anchor.href = url;
      anchor.download = "soundtracker-offline.html";
      anchor.click();
      window.setTimeout(() => URL.revokeObjectURL(url), 1500);
      setDownloaded(true);
    } catch (downloadError) {
      setError(downloadError instanceof Error ? downloadError.message : "Could not download the offline app.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="content library-page download-page">
      <div className="welcome-row">
        <div>
          <div className="eyebrow muted-eyebrow">TAKE YOUR LIBRARY WITH YOU</div>
          <h1>Download Soundtracker</h1>
          <p>{ownedSoundtracks.length
            ? "Get a self-contained copy of the app with your soundtracks included."
            : "Get a self-contained local copy of Soundtracker and start a library on this device."}</p>
        </div>
      </div>

      <section className="download-card">
        <div className="download-card-copy">
          <div className="download-card-icon"><Download size={22} /></div>
          <div>
            <h2>Offline app</h2>
            <p>
              {ownedSoundtracks.length
                ? `Download one HTML file containing the Soundtracker app and a local copy of your ${ownedSoundtracks.length} soundtrack${ownedSoundtracks.length === 1 ? "" : "s"}. Open it in a modern web browser to import them automatically and use Soundtracker offline.`
                : "Download one HTML file containing Soundtracker. Open it in a modern web browser to create and store soundtracks on this device without an account."}
            </p>
          </div>
        </div>
        <button className="button button-primary download-action" onClick={downloadOfflineApp} disabled={busy}>
          {busy ? <span className="download-spinner" /> : <Download size={16} />}
          {busy ? "Preparing download…" : "Download offline app"}
        </button>
        {downloaded && <p className="download-status" role="status"><Check size={15} /> Offline app downloaded with your soundtracks.</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
      </section>

      <section className="download-differences">
        <h2>Web app and offline app</h2>
        <div className="download-difference-grid">
          <article>
            <Globe2 size={19} />
            <h3>Web app</h3>
            <ul>
              <li>Sign in to sync your soundtracks across devices.</li>
              <li>Explore public soundtracks and view soundtracks shared with you.</li>
              <li>Share your own soundtracks with other people.</li>
            </ul>
          </article>
          <article>
            <HardDrive size={19} />
            <h3>Offline app</h3>
            <ul>
              <li>No account or internet connection needed.</li>
              <li>Soundtracks are stored privately on your device; edits do not sync back to the web app.</li>
              <li>Exploring, opening shared soundtracks, and sharing are unavailable.</li>
              <li>External listening links still need internet.</li>
            </ul>
          </article>
        </div>
      </section>
      <footer className="page-footer">Soundtracker <span>·</span> Your music, connected to the story.</footer>
    </div>
  );
}
