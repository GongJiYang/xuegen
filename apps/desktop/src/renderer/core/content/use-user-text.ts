import { useMemo, type ReactNode } from "react";
import { hastToReact } from "./hast-react.js";
import { userTextHast } from "./user-text.js";

export function useUserText(text: string): ReactNode {
  return useMemo(() => hastToReact(userTextHast(text)), [text]);
}
