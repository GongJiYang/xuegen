/**
 * 多学 / 补课的重排预览弹框（subject-page-1206 ⑥）：a table of 课次 / 原来 / 改后
 * per course, a 往前排 / 日期不动 pick, and 确认 / 取消. Every label comes from
 * `core/course-compact/strings.ts`.
 */

import type { ReactElement } from "react";
import { Dialog as RadixDialog } from "radix-ui";
import { compactStrings } from "../../core/course-compact/strings.js";
import type { CompactDialogView } from "../../core/course-compact/use-compact-preview.js";
import type { CompactSectionView } from "../../core/course-compact/view.js";

function Rows({ section }: { section: CompactSectionView }): ReactElement {
  return (
    <>
      {section.rows.map((row) => (
        <tr key={row.id}>
          <td>{`${row.id} ${row.content}`}</td>
          <td>{row.before}</td>
          <td>
            <b>{row.after}</b>
          </td>
        </tr>
      ))}
      {section.folded !== null && (
        <tr className="is-folded">
          <td colSpan={3}>{section.folded}</td>
        </tr>
      )}
      {section.tail.map((row) => (
        <tr key={row.id}>
          <td>{`${row.id} ${row.content}`}</td>
          <td>{row.before}</td>
          <td>
            <b>{row.after}</b>
          </td>
        </tr>
      ))}
    </>
  );
}

function Section({ section, pending, view }: { section: CompactSectionView; pending: boolean; view: CompactDialogView }): ReactElement {
  return (
    <section className="bear-cmp-sec" data-slug={section.slug}>
      {view.sections.length > 1 && <h4 className="bear-cmp-course">{section.title}</h4>}
      <table className="bear-cmp-table">
        <thead>
          <tr>
            <th>{compactStrings.colLesson}</th>
            <th>{compactStrings.colBefore}</th>
            <th>{compactStrings.colAfter}</th>
          </tr>
        </thead>
        <tbody>
          {section.keepDates ? (
            <tr className="is-folded">
              <td colSpan={3}>{compactStrings.keepNote}</td>
            </tr>
          ) : (
            <Rows section={section} />
          )}
        </tbody>
      </table>
      {section.end !== null && <p className="bear-cmp-end">{section.end}</p>}
      <div className="bear-cmp-pick" role="radiogroup">
        <label>
          <input
            type="radio"
            name={`cmp-${section.slug}`}
            checked={!section.keepDates}
            disabled={pending}
            onChange={() => view.onKeepDates(section.slug, false)}
          />
          {compactStrings.forward}
        </label>
        <label>
          <input
            type="radio"
            name={`cmp-${section.slug}`}
            checked={section.keepDates}
            disabled={pending}
            onChange={() => view.onKeepDates(section.slug, true)}
          />
          {section.keepLabel}
        </label>
      </div>
    </section>
  );
}

export function CompactDialog({ view }: { view: CompactDialogView }): ReactElement {
  return (
    <RadixDialog.Root open onOpenChange={(next) => !next && view.onCancel()}>
      <RadixDialog.Portal>
        <RadixDialog.Overlay className="bear-dlg-overlay" />
        <RadixDialog.Content className="bear-dlg bear-cmp">
          <RadixDialog.Title className="bear-dlg-title">
            {view.nothing ? compactStrings.nothing : compactStrings.title}
          </RadixDialog.Title>
          {!view.nothing &&
            view.sections.map((section) => (
              <Section key={section.slug} section={section} pending={view.pending} view={view} />
            ))}
          {view.error !== null && (
            <p className="bear-cmp-error" role="status">
              {view.error}
            </p>
          )}
          <div className="bear-sr-actions">
            {view.nothing ? (
              <button type="button" className="bear-btn bear-btn-primary" autoFocus onClick={view.onConfirm}>
                {compactStrings.ok}
              </button>
            ) : (
              <>
                <button type="button" className="bear-btn bear-btn-ghost" onClick={view.onCancel}>
                  {compactStrings.cancel}
                </button>
                <button
                  type="button"
                  className="bear-btn bear-btn-primary"
                  autoFocus
                  disabled={view.pending}
                  onClick={view.onConfirm}
                >
                  {view.pending ? compactStrings.applying : compactStrings.confirm}
                </button>
              </>
            )}
          </div>
        </RadixDialog.Content>
      </RadixDialog.Portal>
    </RadixDialog.Root>
  );
}
