import {
  Root as Accordion,
  Content as AccordionContent,
  Item as AccordionItem,
  Trigger as AccordionTrigger,
} from "@animate-ui/react/primitives/radix-ui/accordion";
import type { ModelPickerProps, ToolActivityProps } from "../contract.js";
import { strings } from "../../core/strings.js";
import { statusKey } from "./tool-status.js";

export function ToolActivity({ call }: ToolActivityProps) {
  const summary = `${call.toolName} ${call.argsSummary}`.trim();
  return (
    <Accordion type="single" collapsible className="bear-tool">
      <AccordionItem value="detail">
        <AccordionTrigger className="bear-tool-summary">
          <span aria-hidden="true">▸</span>
          <span>
            {summary} · {strings.tool[statusKey(call.status)]}
          </span>
        </AccordionTrigger>
        <AccordionContent>
          <dl className="bear-tool-detail">
            {call.argsSummary && (
              <>
                <dt>{strings.tool.arguments}</dt>
                <dd>{call.argsSummary}</dd>
              </>
            )}
            {call.resultText && (
              <>
                <dt>{call.status === "error" ? strings.tool.error : strings.tool.result}</dt>
                <dd>{call.resultText}</dd>
              </>
            )}
          </dl>
        </AccordionContent>
      </AccordionItem>
    </Accordion>
  );
}

export function ModelPicker({ models, current, onSelect, disabled }: ModelPickerProps) {
  const value = current ? `${current.provider}::${current.id}` : "";
  const label = current ? current.name : strings.topBar.modelPlaceholder;
  return (
    <select
      className="bear-input bear-model-select"
      aria-label={strings.topBar.modelTitle}
      value={value}
      disabled={disabled || models.length === 0}
      onChange={(event) => {
        const [provider, id] = event.target.value.split("::");
        if (provider && id) onSelect(provider, id);
      }}
    >
      <option value="">{models.length === 0 ? strings.topBar.modelEmpty : label}</option>
      {models.map((model) => (
        <option key={`${model.provider}::${model.id}`} value={`${model.provider}::${model.id}`}>
          {model.name} ({model.provider})
        </option>
      ))}
    </select>
  );
}
