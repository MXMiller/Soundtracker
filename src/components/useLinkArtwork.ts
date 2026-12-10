import { useEffect, useState } from "react";
import { getListeningLinkMetadata } from "../utils";

export function useLinkArtwork(url: string | undefined): string {
  const [imageUrl, setImageUrl] = useState("");

  useEffect(() => {
    let cancelled = false;
    setImageUrl("");
    if (!url?.trim()) return;

    void getListeningLinkMetadata(url.trim()).then((metadata) => {
      if (!cancelled) setImageUrl(metadata?.imageUrl || "");
    });

    return () => {
      cancelled = true;
    };
  }, [url]);

  return imageUrl;
}
