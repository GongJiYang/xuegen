/**
 * The 总控 reader plus the 读书重设计「看要点」 actions: a stored 代读 digest and
 * a paper's sources page. Lives beside `use-control-planbook` so that assembly
 * stays within the file-size guard.
 */

import type { ShelfResource } from "./use-shelf.js";
import { useReader, type Reader } from "./use-reader.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";

export interface DigestReader {
  reader: Reader;
  /** Open the stored digest of segment `index`, then record that it was seen. */
  viewDigest(slug: string, short: string, index: number): void;
  /** Open a paper's sources page. */
  viewPaper(slug: string, title: string): void;
}

export function useDigestReader(shelf: Pick<ShelfResource, "digestShow" | "digestSeen">): DigestReader {
  const reader = useReader();
  return {
    reader,
    viewDigest: (slug, short, index) => {
      void shelf.digestShow(slug, index).then((digest) => {
        if (digest === null) return;
        reader.openMarkdown(
          shelfReadingStrings.digestTitle(short, index),
          digest.heading,
          digest.text,
          `wiki/shelf/${slug}.md`,
        );
        void shelf.digestSeen(slug, index);
      });
    },
    viewPaper: (slug, title) =>
      reader.openPage(`wiki/knowledge/sources/${slug}.md`, title, shelfReadingStrings.paperDigestSub),
  };
}
