/** 领域 copy added 12-01 (domain-merge-1201); the older 领域 strings stay in `core/strings.ts`. */
export const domainMergeStrings = {
  /** 领域按钮上的「新 3」：最近 7 天内那节课存了几页概念页。 */
  fresh: (pages: number): string => `新 ${pages}`,
  /** 领域页左栏最近一组课的标签旁。 */
  freshGroup: "新",
  /** 总控「领域」一行的说明（换掉旧的「忘了的词去这里问；只读，不改计划」）。 */
  stripNote: "每节课存的词都在这里；只读，不改计划",
} as const;
