# @siteping/screenshot-html2canvas

**Internal package**: the `"html2canvas"` screenshot engine of `@siteping/widget`, its default. It rebuilds the area around the annotation from the DOM with [html2canvas-pro](https://github.com/yorickshan/html2canvas-pro). No prompt, in every browser.

`private: true`, never published to npm: the widget bundles it (`noExternal` in its tsup config) and loads it on first use. `createHtml2CanvasEngine(options)` makes the engine from the `options` of `screenshotEngine`.

Elements masked with `data-siteping-ignore="true"` are left out of the image.

End-user documentation lives at [siteping.dev/docs/widget/screenshots](https://siteping.dev/docs/widget/screenshots).
