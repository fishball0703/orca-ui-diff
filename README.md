# UI Diff

See what changed in your UI.

<picture>
  <source media="(prefers-reduced-motion: reduce)" srcset="media/slider.png">
  <img src="media/demo.gif" width="1152" height="720" alt="Drag the divider to compare the light and jade versions of a gallery, then select a button change to see both labels side by side.">
</picture>

## Review a change

1. Open **UI Diff** in the Orca sidebar with your local site running. Wait for the first screenshot.
2. Edit your UI and click **Refresh** (刷新). Each changed area gets its own entry. The newest changes appear at the top.
3. Pick an entry to zoom in. Drag the **Slider**, compare both versions side by side, or press Space in **Flip** to switch between them.

Each workspace keeps its own screenshots and review history. Refresh compares the current page with the last successful capture. Click the page title or the baseline heading to switch previews. Press **P** in the comparison view to change project settings or enable automatic refresh on save.

### Connect by port

Enter a bare port such as `3300` for up to 12 pages on one origin. UI Diff starts with the active, verified Orca tab or the home page. It checks other loaded tabs in this workspace, project routes where applicable and visible navigation links on the first successful page. It does not recursively crawl the site. Open a missing page in an Orca tab in the same workspace and refresh.

Select a page from the title menu to inspect its screenshot without changing the connection. Each route has its own baseline. Only visual changes enter the review list. Multi-page comparisons ignore isolated groups of up to 64 pixels that differ by just one RGB level. CSS animations in uncompressed SVG images are paused in the private capture when possible.

Use `3300/` to explicitly open the root or `3300/exploration` for a specific page. You can also enter `localhost:3300` or a full loopback HTTP URL without credentials or query parameters.

Manual selections stay with the workspace. If the selected server goes offline, UI Diff keeps the last comparison. A replacement process or container requires confirmation before capture.

## Give feedback

Say you like the new button shape but want the old label back. Select **Needs work** and leave a note.

> Keep the solid fill and rounded corners. Restore the label “See details”.

![The button changed from an outlined “See details” to a rounded, solid “View study”.](media/focus.png)

**Decisions → Copy for AI** copies your note with the page, the change ID and any available element details. You choose where to paste it. Review decisions stay on your Mac. UI Diff never sends the prompt to a model or edits your code.

## Install on macOS

1. On GitHub, choose **Code → Download ZIP** and unzip the archive.
2. In **Orca 1.4.291** or later, open **Settings → Plugins** and install from the extracted folder containing `orca-plugin.json` (usually `orca-ui-diff-main`).
3. Review the permissions, enable UI Diff and open your local workspace.

UI Diff uses an installed Chromium browser or the system WebKit. Static previews start automatically only for a root `index.html` or `index.htm`. For an app with a development server, install the project's dependencies and start it as usual. If several previews are running, choose the one you want to compare.

## Local data and permissions

For Docker Desktop, UI Diff checks published ports against Compose and source mount locations using your local Docker CLI. When the workspace is ambiguous, enter the published port or local address and confirm the service. For Docker and external services, enter a bare port for multiple pages or a specific URL to stay on one page. No routes are inferred from unrelated checkout files. A replaced container needs confirmation before capture. Update the running app before refreshing. UI Diff does not rebuild images.

UI Diff runs a trusted Node worker with your user account’s access to the Mac. It requests `workspace:read` to identify the active project and its previews. Only enable it for projects you trust. Check the command and scripts before starting a preview from the plugin.

Screenshots, element labels and notes may contain sensitive information. UI Diff stores them under `~/Library/Application Support/Orca UI Diff/data` by default. Treat exported reviews and copied notes as private. Your development server and its scripts may make network requests.

Captures use a separate browser session. Pages behind sign-in, external assets and live data can look different. UI Diff can only compare versions it has captured.

[中文使用说明](README.zh-CN.md) · [Run the tests](tests/README.md)

## License

[MIT](LICENSE). The viewer adapts [jstack UI Diff](vendor/jstack/LICENSE) and uses [Lucide and Feather icons](panel/NOTICE). PNG processing uses [pngjs](vendor/pngjs/LICENSE). See [third-party notices](THIRD_PARTY.md).
