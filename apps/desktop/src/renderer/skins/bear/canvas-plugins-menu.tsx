import { useContext, useEffect, useRef, useState, type JSX } from "react";
import {
  Content as PopoverContent,
  Portal as PopoverPortal,
  Root as Popover,
  Trigger as PopoverTrigger,
} from "@animate-ui/react/primitives/radix-ui/popover";
import type { CanvasPatch } from "@shared/canvas-doc.js";
import { learningValue, normalizeLearning } from "@shared/learning-flow/settings.js";
import {
  PLUGINS,
  allCanvasPluginsOff,
  clearCanvasPlugins,
  type CanvasPluginChoices,
  type CanvasPluginId,
  type PluginInfo,
} from "@shared/plugins.js";
import { CanvasPluginsContext } from "../../core/canvas/plugins-context.js";
import { pluginsStrings } from "../../core/canvas/plugins-strings.js";
import { useLearning } from "../../core/settings/learning-context.js";

function PluginRow({
  plugin,
  checked,
  locked,
  onToggle,
}: {
  plugin: PluginInfo;
  checked: boolean;
  locked: boolean;
  onToggle: (id: CanvasPluginId, value: boolean) => void;
}): JSX.Element {
  const toggle = (): void => {
    if (locked) return;
    onToggle(plugin.id, !checked);
  };
  return (
    <div
      className="bear-plugins-row"
      aria-disabled={locked ? true : undefined}
      onClick={toggle}
    >
      <span className="bear-plugins-row-text">
        <span className="bear-plugins-row-name">{plugin.name}</span>
        <span className="bear-plugins-row-desc">
          {locked ? pluginsStrings.autoLinkLocked : plugin.description}
        </span>
      </span>
      <button
        type="button"
        className="bear-switch"
        role="switch"
        aria-checked={checked}
        aria-label={plugin.name}
        disabled={locked}
        onClick={(event) => {
          event.stopPropagation();
          toggle();
        }}
      />
    </div>
  );
}

export function CanvasPluginsMenu({
  choices,
  subject,
  apply,
}: {
  choices?: CanvasPluginChoices | undefined;
  subject?: string | null | undefined;
  apply: (patch: CanvasPatch) => void;
}): JSX.Element {
  const state = useContext(CanvasPluginsContext);
  const hasSubject = typeof subject === "string" && subject.length > 0;
  const plugins = hasSubject ? PLUGINS : PLUGINS.filter((plugin) => plugin.id !== "course");
  const [open, setOpen] = useState(false);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setOpen(false);
      triggerRef.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [open]);
  const learning = useLearning();
  const autoLinkOn = learningValue(normalizeLearning(learning), "autoLink");
  const clear = clearCanvasPlugins(choices);
  const restoreDisabled = Object.keys(clear).length === 0;
  const onlyCanvasDisabled = PLUGINS.every((plugin) => !state[plugin.id]);
  const toggle = (id: CanvasPluginId, value: boolean): void => {
    apply({ plugins: { [id]: value } });
  };
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger ref={triggerRef} className="bear-float-btn bear-plugins-trigger">
        {pluginsStrings.button}
      </PopoverTrigger>
      <PopoverPortal>
        <PopoverContent
          className="bear-pop bear-plugins"
          align="end"
          sideOffset={6}
          exitTransition={{ duration: 0 }}
          aria-label={pluginsStrings.title}
        >
          <h3 className="bear-plugins-title">{pluginsStrings.title}</h3>
          <p className="bear-plugins-sub">{pluginsStrings.subtitle}</p>
          {plugins.map((plugin) => (
            <PluginRow
              key={plugin.id}
              plugin={plugin}
              checked={plugin.id === "link" && !autoLinkOn ? false : state[plugin.id]}
              locked={plugin.id === "link" && !autoLinkOn}
              onToggle={toggle}
            />
          ))}
          <div className="bear-plugins-foot">
            <button
              type="button"
              className="bear-link"
              disabled={onlyCanvasDisabled}
              onClick={() => apply({ plugins: allCanvasPluginsOff() })}
            >
              {pluginsStrings.onlyCanvas}
            </button>
            <button
              type="button"
              className="bear-link"
              disabled={restoreDisabled}
              onClick={() => apply({ plugins: clear })}
            >
              {pluginsStrings.restoreDefault}
            </button>
          </div>
        </PopoverContent>
      </PopoverPortal>
    </Popover>
  );
}
