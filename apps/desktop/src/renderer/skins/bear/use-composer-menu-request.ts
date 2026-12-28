import { useCallback, useState } from "react";

export interface ComposerMenuRequest {
  menuRequest: number;
  requestMenu: () => void;
  handledMenuRequest: number;
  onMenuRequestHandled: (request: number) => void;
}

export function useComposerMenuRequest(): ComposerMenuRequest {
  const [menuRequest, setMenuRequest] = useState(0);
  const [handledMenuRequest, setHandledMenuRequest] = useState(0);
  const requestMenu = useCallback(() => setMenuRequest((count) => count + 1), []);
  const onMenuRequestHandled = useCallback((request: number) => {
    setHandledMenuRequest((previous) => (request > previous ? request : previous));
  }, []);
  return { menuRequest, requestMenu, handledMenuRequest, onMenuRequestHandled };
}
