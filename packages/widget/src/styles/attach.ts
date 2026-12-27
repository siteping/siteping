/**
 * Attach a stylesheet to a shadow root, after those it already has, and return
 * the function that writes its CSS. Adopted stylesheets where the browser has
 * them, a `<style>` element otherwise (Safari < 16.4).
 */
export function attachStyles(shadow: ShadowRoot): (css: string) => void {
  if ("adoptedStyleSheets" in ShadowRoot.prototype) {
    const sheet = new CSSStyleSheet();
    shadow.adoptedStyleSheets = [...shadow.adoptedStyleSheets, sheet];
    return (css) => sheet.replaceSync(css);
  }
  const style = document.createElement("style");
  shadow.appendChild(style);
  return (css) => {
    style.textContent = css;
  };
}
