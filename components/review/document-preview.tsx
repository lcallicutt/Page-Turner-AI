import type {
  AssembledDocument,
  BlockNode,
  DocumentSection,
  TextRun,
} from "@/lib/manuscript/document-types";

export interface PreviewStyle {
  bodyFontFamily: string;
  headingFontFamily: string;
  bodyFontSize: number;
  lineHeight: number;
  paragraphSpacing: number;
  paragraphIndent: number;
  chapterTitleAlignment: string;
  chapterStartStyle: string;
  pageWidth: number | null;
  pageHeight: number | null;
  topMargin: number;
  bottomMargin: number;
  insideMargin: number;
  outsideMargin: number;
  includeTableOfContents: boolean;
  includeHyperlinks: boolean;
}

const FONT_STACKS: Record<string, string> = {
  "serif-default": '"Times New Roman", Times, serif',
  "sans-default": "Helvetica, Arial, sans-serif",
  "mono-default": '"Courier New", Courier, monospace',
};

const stack = (name: string) => FONT_STACKS[name] ?? FONT_STACKS["serif-default"];

/**
 * An on-screen approximation of the exported book.
 *
 * Rendered from the assembled document's typed blocks, never from stored
 * HTML. That is the security property: manuscript content reaches this
 * component as text runs in a data structure, so there is no path by which
 * something an author pasted — or a model produced — can become markup or
 * a script on the page. `dangerouslySetInnerHTML` appears nowhere here,
 * and should not be added.
 *
 * It is an approximation, and says so: a browser is not a PDF engine, so
 * line breaks and page counts will differ from the exported file. What it
 * shows faithfully is order, hierarchy, and what is included.
 */
export function DocumentPreview({
  document,
  style,
  maxSections,
}: {
  document: AssembledDocument;
  style: PreviewStyle;
  maxSections?: number;
}) {
  const sections = maxSections ? document.sections.slice(0, maxSections) : document.sections;
  const truncated = sections.length < document.sections.length;
  const paged = style.pageWidth !== null && style.pageHeight !== null;

  return (
    <div className="space-y-6">
      {sections.map((section) => (
        <PreviewSheet
          key={section.id}
          paged={paged}
          style={style}
          aspect={
            paged && style.pageWidth && style.pageHeight
              ? style.pageWidth / style.pageHeight
              : null
          }
        >
          <SectionBody section={section} style={style} />
        </PreviewSheet>
      ))}

      {truncated ? (
        <p className="text-muted-foreground text-center text-sm">
          Showing the first {sections.length} of {document.sections.length} sections. The
          export contains all of them.
        </p>
      ) : null}
    </div>
  );
}

/** The table of contents, as the export would build it. */
export function PreviewTableOfContents({ document }: { document: AssembledDocument }) {
  if (document.toc.length === 0) {
    return (
      <p className="text-muted-foreground text-sm">
        Nothing is marked for the contents yet.
      </p>
    );
  }
  return (
    <ol className="space-y-1 text-sm">
      {document.toc.map((entry) => (
        <li
          key={entry.id}
          className="flex items-baseline justify-between gap-3"
          style={{ paddingLeft: `${(entry.level - 1) * 16}px` }}
        >
          <span>{entry.title}</span>
          <span className="text-muted-foreground shrink-0 text-xs">
            {entry.role === "chapter"
              ? "Chapter"
              : entry.role === "front-matter"
                ? "Front matter"
                : "Back matter"}
          </span>
        </li>
      ))}
    </ol>
  );
}

function PreviewSheet({
  paged,
  style,
  aspect,
  children,
}: {
  paged: boolean;
  style: PreviewStyle;
  aspect: number | null;
  children: React.ReactNode;
}) {
  if (!paged) {
    return (
      <div className="bg-background rounded-lg border p-6 shadow-sm">{children}</div>
    );
  }
  // Margins are expressed as a percentage of the page width so the sheet
  // stays proportional at any screen size — the same reason the sheet
  // itself uses an aspect ratio rather than fixed pixels.
  const widthPt = style.pageWidth ?? 432;
  const pct = (value: number) => `${(value / widthPt) * 100}%`;
  return (
    <div
      className="mx-auto w-full max-w-[38rem] rounded-sm border bg-white text-black shadow-md dark:bg-neutral-100"
      style={{
        aspectRatio: aspect ?? undefined,
        paddingTop: pct(style.topMargin),
        paddingBottom: pct(style.bottomMargin),
        paddingLeft: pct(style.insideMargin),
        paddingRight: pct(style.outsideMargin),
        overflow: "hidden",
      }}
    >
      {children}
    </div>
  );
}

function SectionBody({
  section,
  style,
}: {
  section: DocumentSection;
  style: PreviewStyle;
}) {
  return (
    <div
      style={{
        fontFamily: stack(style.bodyFontFamily),
        fontSize: `${style.bodyFontSize}pt`,
        lineHeight: style.lineHeight,
      }}
    >
      <h2
        style={{
          fontFamily: stack(style.headingFontFamily),
          fontSize: `${style.bodyFontSize * 1.6}pt`,
          textAlign: style.chapterTitleAlignment as "left" | "center" | "right",
          marginBottom: "1em",
        }}
      >
        {section.number !== null ? `${section.number}. ` : ""}
        {section.title}
      </h2>
      {section.blocks.length === 0 ? (
        <p className="text-sm italic opacity-60">This section is empty.</p>
      ) : (
        section.blocks.map((block, index) => (
          <Block key={index} block={block} style={style} first={index === 0} />
        ))
      )}
    </div>
  );
}

function Block({
  block,
  style,
  first,
}: {
  block: BlockNode;
  style: PreviewStyle;
  first: boolean;
}) {
  switch (block.kind) {
    case "heading": {
      const size = block.level === 1 ? 1.5 : block.level === 2 ? 1.25 : 1.1;
      return (
        <p
          style={{
            fontFamily: stack(style.headingFontFamily),
            fontSize: `${style.bodyFontSize * size}pt`,
            fontWeight: 600,
            marginTop: "1em",
            marginBottom: "0.4em",
          }}
        >
          <Runs runs={block.runs} linked={style.includeHyperlinks} />
        </p>
      );
    }
    case "paragraph":
      return (
        <p
          style={{
            marginBottom: `${style.paragraphSpacing}pt`,
            // The first paragraph after a heading is not indented, which is
            // the convention every typeset book follows.
            textIndent: first ? 0 : `${style.paragraphIndent}pt`,
          }}
        >
          <Runs runs={block.runs} linked={style.includeHyperlinks} />
        </p>
      );
    case "quote":
      return (
        <blockquote
          style={{
            marginLeft: "2em",
            marginBottom: `${style.paragraphSpacing}pt`,
            fontStyle: "italic",
          }}
        >
          <Runs runs={block.runs} linked={style.includeHyperlinks} />
        </blockquote>
      );
    case "list": {
      const items = block.items.map((runs, index) => (
        <li key={index} style={{ marginBottom: `${style.paragraphSpacing / 2}pt` }}>
          <Runs runs={runs} linked={style.includeHyperlinks} />
        </li>
      ));
      return block.ordered ? (
        <ol style={{ marginLeft: "1.5em", listStyle: "decimal" }}>{items}</ol>
      ) : (
        <ul style={{ marginLeft: "1.5em", listStyle: "disc" }}>{items}</ul>
      );
    }
    case "page-break":
      return <hr style={{ margin: "1.5em 0", borderTop: "1px dashed currentColor" }} />;
  }
}

function Runs({ runs, linked }: { runs: TextRun[]; linked: boolean }) {
  return (
    <>
      {runs.map((run, index) => {
        // Emphasis is applied as elements, and the text itself is a React
        // child — so it is escaped, whatever it contains.
        let node: React.ReactNode = run.text;
        if (run.bold) node = <strong>{node}</strong>;
        if (run.italic) node = <em>{node}</em>;
        if (run.href && linked) {
          node = (
            <a
              href={run.href}
              rel="noopener noreferrer nofollow"
              target="_blank"
              className="underline"
            >
              {node}
            </a>
          );
        }
        return <span key={index}>{node}</span>;
      })}
    </>
  );
}
