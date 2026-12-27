# @siteping/screenshot-tabcapture

**Internal package**: the `"tabcapture"` screenshot engine of `@siteping/widget`. The visitor shares the tab in the browser's own prompt, and the feedback carries the area around the annotation exactly as they see it. Desktop browsers, on HTTPS or `localhost`.

`private: true`, never published to npm: the widget bundles it (`noExternal` in its tsup config) and loads it on first use.

The widget and the elements masked with `data-siteping-ignore="true"` are hidden while the picture is taken. When a tab can't be captured, or the visitor refuses or shares a window or a screen, the next engine is tried.

With `keepSharing`, the engine keeps the stream for the next picture, until the visitor stops sharing or the widget disposes of the engine.

End-user documentation lives at [siteping.dev/docs/widget/screenshots](https://siteping.dev/docs/widget/screenshots).

## License

[MIT](https://github.com/siteping/siteping/blob/main/LICENSE). The capture is adapted from [FixThisPlz](https://github.com/fixthisplz/fixthisplz) (MIT); its notice ships in the widget's built files.
