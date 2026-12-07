/** 书房「打开 →」与书的会话用的文案（shelf-1206 ①②）。 */
export const bookStrings = {
  open: "打开 →",
  ask: (short: string, slug: string): string =>
    `/skill:reading 这是《${short}》的书的会话（书页 wiki/shelf/${slug}.md）。先看书页的「## 分段」或「## 目录」和已写的「## 要点 · 第 N 段」标题，不要整本读；回答只按这本书，每个要点后标书内页码，书里没有的明说是推断。我的问题：\n\n`,
  tag: "书",
  placeholder: (short: string): string => `问《${short}》…`,
} as const;
