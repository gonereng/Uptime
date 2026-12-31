import { Children, cloneElement, isValidElement, type ReactElement, type ReactNode } from "react";

type El = ReactElement<{ children?: ReactNode; [prop: string]: unknown }>;

const isTag = (node: ReactNode, tag: string): node is El => isValidElement(node) && node.type === tag;

function textOf(node: ReactNode): string {
  if (typeof node === "string" || typeof node === "number") return String(node);
  if (Array.isArray(node)) return node.map(textOf).join("");
  return isValidElement(node) ? textOf((node as El).props.children) : "";
}

const mapTag = (children: ReactNode, tag: string, fn: (el: El, index: number) => ReactNode) => {
  let index = 0;
  return Children.map(children, (child) => (isTag(child, tag) ? fn(child, index++) : child));
};

/**
 * A table that fits small screens. Up to 820px each row becomes a card: the `title` column is its heading and the
 * other cells are labelled with their column header. Tables without a header wrap their cells instead. Use
 * `layout="scroll"` for comparisons, where columns must stay side by side: they scroll with the first column pinned.
 *
 * Rows and cells must be plain <tr>, <th> and <td> elements, because the labels are added by walking the children.
 * The explicit roles keep the table semantics that browsers drop once CSS changes `display`.
 */
export function Table({ children, title = 0, layout = "cards" }: { children: ReactNode; title?: number; layout?: "cards" | "scroll" }) {
  const labels: string[] = [];
  Children.forEach(children, (section) => {
    if (!isTag(section, "thead")) return;
    mapTag(section.props.children, "tr", (row) => mapTag(row.props.children, "th", (th) => void labels.push(textOf(th.props.children).trim())));
  });
  const variant = layout === "scroll" ? "table-scroll" : labels.length ? "table-cards" : "table-plain";

  const section = (el: El) =>
    cloneElement(
      el,
      { role: "rowgroup" },
      mapTag(el.props.children, "tr", (row) =>
        cloneElement(
          row,
          { role: "row" },
          mapTag(
            mapTag(row.props.children, "th", (th) => cloneElement(th, { role: "columnheader" })),
            "td",
            (td, i) =>
              cloneElement(td, {
                role: "cell",
                "data-label": labels[i] || undefined,
                "data-cell": labels.length ? (i === title ? "title" : labels[i] ? undefined : "actions") : undefined,
              }),
          ),
        ),
      ),
    );

  return (
    <div className={`table-wrap ${variant}`}>
      <table role="table">{Children.map(children, (c) => (isTag(c, "thead") || isTag(c, "tbody") ? section(c) : c))}</table>
    </div>
  );
}
