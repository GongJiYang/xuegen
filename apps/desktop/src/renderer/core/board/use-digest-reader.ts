/**
 * The 总控 reader plus the 读书重设计「看要点」 actions: a stored 代读 digest and
 * a paper's 要点. Lives beside `use-control-planbook` so that assembly stays
 * within the file-size guard.
 */

import type { ShelfResource } from "./use-shelf.js";
import type { PapersResource } from "./use-papers.js";
import { useReader, type Reader } from "./use-reader.js";
import { shelfReadingStrings } from "../shelf-reading/strings.js";

export interface DigestReader {
  reader: Reader;
  /** Open the stored digest of segment `index`, then record that it was seen. */
  viewDigest(slug: string, short: string, index: number): void;
  /** Open a paper's digest, read back through `papers.show`. */
  viewPaper(slug: string, title: string): void;
}

export function useDigestReader(
  shelf: Pick<ShelfResource, "digestShow" | "digestSeen">,
  papers: Pick<PapersResource, "show">,
): DigestReader {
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
          null,
        );
        void shelf.digestSeen(slug, index);
      });
    },
    viewPaper: (slug, title) => {
      void papers.show(slug).then((paper) => {
        if (paper === null) return;
        reader.openMarkdown(title, shelfReadingStrings.paperDigestSub, paper.digest, null);
      });
    },
  };
}
