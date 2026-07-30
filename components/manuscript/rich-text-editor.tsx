"use client";

import * as React from "react";
import { Bold, Heading2, Heading3, Italic, List, ListOrdered, Quote } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * The chapter editing surface.
 *
 * A `contenteditable` region rather than a third-party editor: the stored
 * grammar is seven tags wide, and pulling in an editor framework would add
 * a large dependency whose output we would still have to sanitize on the
 * server. What is here produces exactly the tags the server accepts.
 *
 * Two behaviours are load-bearing:
 *
 * 1. **The DOM is not re-rendered from React state while the author types.**
 *    Writing `innerHTML` on every keystroke destroys the caret. The initial
 *    value is written once, and afterwards the DOM is the source of truth;
 *    React is told about changes, not the other way round.
 * 2. **Paste is intercepted.** Pasting from a word processor drags in
 *    styles, fonts, and comment markup. Only the plain text is taken, and
 *    the server sanitizes whatever arrives regardless — the browser is not
 *    trusted to have produced clean markup.
 */

export interface RichTextEditorHandle {
  /** The current body, as HTML. */
  getHTML: () => string;
  /** Replace the whole body — used when a generation lands. */
  setHTML: (html: string) => void;
  /** The author's current selection, as plain text ("" when nothing). */
  getSelectionText: () => string;
  /** Replace the current selection with rich text. */
  replaceSelection: (html: string) => void;
  focus: () => void;
}

interface RichTextEditorProps {
  initialHTML: string;
  onChange: (html: string) => void;
  onSelectionChange?: (selectionText: string) => void;
  disabled?: boolean;
  placeholder?: string;
  ariaLabel: string;
}

type ToolbarCommand = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  run: () => void;
};

export const RichTextEditor = React.forwardRef<RichTextEditorHandle, RichTextEditorProps>(
  function RichTextEditor(
    { initialHTML, onChange, onSelectionChange, disabled, placeholder, ariaLabel },
    ref,
  ) {
    const editorRef = React.useRef<HTMLDivElement>(null);
    const onChangeRef = React.useRef(onChange);
    onChangeRef.current = onChange;
    const [isEmpty, setIsEmpty] = React.useState(!initialHTML);

    // Written once. Re-running this on every `initialHTML` change would
    // reset the caret whenever the parent re-rendered mid-edit.
    React.useEffect(() => {
      const node = editorRef.current;
      if (!node) return;
      node.innerHTML = initialHTML || "<p><br></p>";
      setIsEmpty(!initialHTML);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const emitChange = React.useCallback(() => {
      const node = editorRef.current;
      if (!node) return;
      const html = node.innerHTML;
      setIsEmpty(node.textContent?.trim().length === 0);
      onChangeRef.current(html);
    }, []);

    const exec = React.useCallback(
      (command: string, value?: string) => {
        if (disabled) return;
        editorRef.current?.focus();
        // `execCommand` is deprecated but is still the only cross-browser
        // way to apply formatting to a selection without reimplementing
        // range splitting. Its output is constrained by the tags we accept.
        document.execCommand(command, false, value);
        emitChange();
      },
      [disabled, emitChange],
    );

    React.useImperativeHandle(
      ref,
      (): RichTextEditorHandle => ({
        getHTML: () => editorRef.current?.innerHTML ?? "",
        setHTML: (html: string) => {
          const node = editorRef.current;
          if (!node) return;
          node.innerHTML = html || "<p><br></p>";
          emitChange();
        },
        getSelectionText: () => {
          const selection = window.getSelection();
          if (!selection || selection.rangeCount === 0) return "";
          const node = editorRef.current;
          // Only a selection *inside* the editor counts. Without this, text
          // the author highlighted elsewhere on the page could be sent to
          // an editing action as if it were manuscript text.
          if (!node || !node.contains(selection.anchorNode)) return "";
          return selection.toString();
        },
        replaceSelection: (html: string) => {
          if (disabled) return;
          editorRef.current?.focus();
          document.execCommand("insertHTML", false, html);
          emitChange();
        },
        focus: () => editorRef.current?.focus(),
      }),
      [disabled, emitChange],
    );

    const handlePaste = React.useCallback(
      (event: React.ClipboardEvent<HTMLDivElement>) => {
        event.preventDefault();
        const text = event.clipboardData.getData("text/plain");
        if (!text) return;
        // Paragraph breaks survive; everything else about the source
        // document does not.
        const html = text
          .split(/\n{2,}/)
          .map((block) => block.trim())
          .filter(Boolean)
          .map((block) => `<p>${escapeHtml(block).replace(/\n/g, "<br>")}</p>`)
          .join("");
        document.execCommand("insertHTML", false, html || "<p></p>");
        emitChange();
      },
      [emitChange],
    );

    const handleSelection = React.useCallback(() => {
      if (!onSelectionChange) return;
      const selection = window.getSelection();
      const node = editorRef.current;
      if (!selection || !node || !node.contains(selection.anchorNode)) {
        onSelectionChange("");
        return;
      }
      onSelectionChange(selection.toString());
    }, [onSelectionChange]);

    const commands: ToolbarCommand[] = [
      { label: "Bold", icon: Bold, run: () => exec("bold") },
      { label: "Italic", icon: Italic, run: () => exec("italic") },
      { label: "Heading", icon: Heading2, run: () => exec("formatBlock", "<h2>") },
      { label: "Subheading", icon: Heading3, run: () => exec("formatBlock", "<h3>") },
      { label: "Bulleted list", icon: List, run: () => exec("insertUnorderedList") },
      { label: "Numbered list", icon: ListOrdered, run: () => exec("insertOrderedList") },
      { label: "Quote", icon: Quote, run: () => exec("formatBlock", "<blockquote>") },
    ];

    return (
      <div className="rounded-lg border bg-background">
        <div
          className="flex flex-wrap items-center gap-1 border-b px-2 py-1.5"
          role="toolbar"
          aria-label="Formatting"
        >
          {commands.map((command) => (
            <button
              key={command.label}
              type="button"
              onClick={command.run}
              disabled={disabled}
              aria-label={command.label}
              title={command.label}
              className="rounded p-1.5 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:pointer-events-none disabled:opacity-40"
            >
              <command.icon className="h-4 w-4" />
            </button>
          ))}
          <span className="ml-auto pr-1 text-xs text-muted-foreground">
            Paste arrives as plain text
          </span>
        </div>

        <div className="relative">
          {isEmpty && placeholder ? (
            <p className="pointer-events-none absolute left-4 top-4 text-muted-foreground">
              {placeholder}
            </p>
          ) : null}
          <div
            ref={editorRef}
            role="textbox"
            aria-multiline="true"
            aria-label={ariaLabel}
            contentEditable={!disabled}
            suppressContentEditableWarning
            onInput={emitChange}
            onBlur={emitChange}
            onPaste={handlePaste}
            onMouseUp={handleSelection}
            onKeyUp={handleSelection}
            className={cn(
              "prose-chapter min-h-[28rem] max-w-none px-4 py-4 focus:outline-none",
              disabled && "cursor-not-allowed opacity-70",
            )}
          />
        </div>
      </div>
    );
  },
);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}
