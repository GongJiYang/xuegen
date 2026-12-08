/** 术语阅读层的「上一个 / 下一个」：同一门课的术语之间翻页（总控 feed 与课程会话阅读层共用）。 */
export interface ReaderNav {
  /** 「离散术语 3 / 12」. */
  position: string;
  onPrev: (() => void) | null;
  onNext: (() => void) | null;
}
