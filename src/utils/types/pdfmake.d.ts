import "pdfmake/interfaces";

declare module "pdfmake/interfaces" {
  interface Style {
    /**
     * How `lineHeight` is measured. `css` uses `fontSize * lineHeight`,
     * matching CSS line boxes. Available since pdfmake 0.3.16.
     */
    lineHeightMode?: "fontHeight" | "css";
  }
}
