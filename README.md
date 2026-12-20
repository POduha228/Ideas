<div align="center">
  <img src="renderer/icon.png" width="72" alt="">
  <h1>Ideas</h1>
  <p><strong>An infinite canvas for sketches, notes and diagrams.</strong><br>
  Works offline on Windows. Your boards stay on your computer.</p>
  <p>
    <a href="https://github.com/POduha228/Ideas/releases/download/v0.9.0-beta.2/Ideas-Setup-0.9.0-beta.2-win-x64.exe"><strong>Download for Windows x64</strong></a> ·
    <a href="https://github.com/POduha228/Ideas/releases/download/v0.9.0-beta.2/Ideas-Portable-0.9.0-beta.2-win-x64.zip">Portable ZIP</a> ·
    <a href="https://github.com/POduha228/Ideas/releases/tag/v0.9.0-beta.2">Beta 2 release notes</a> ·
    <a href="README.ru.md">По-русски</a>
  </p>
</div>

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/dark.png">
  <img alt="Ideas board with a flowchart, sticky notes and freehand annotations" src="docs/images/overview.png" width="100%">
</picture>

## Your first board

1. Run the installer or extract the entire ZIP and open **Ideas.exe**. Both editions use the same local library. The beta builds are unsigned.
2. Open **Ideas → Quick tour** to try the pen and learn how to move around. Hold a tool key to use it temporarily. Press **F1** to see or change shortcuts.
3. Sketch a process, connect the steps with arrows and leave questions on sticky notes. Put annotations on a separate layer so you can hide them before exporting.
4. Press **Ctrl+K** to jump to a word anywhere on the board. Use **Tab** to hide the panels and **Shift+1** to fit the board in the window.

| Find notes on a busy board | Review a proposed graph before applying it |
| :---: | :---: |
| [![Search with matches highlighted on the canvas](docs/images/search.png)](docs/images/search.png) | [![Graph preview in the Russian interface with Apply and Reject controls](docs/images/graph-preview.png)](docs/images/graph-preview.png) |

## Save, recover and share

Ideas saves your work in `%APPDATA%\Ideas\Projects`. Open the library with **Ctrl+L** to return to a closed board or restore a backup as a new tab. Up to eight boards can be open at once.

| What you want to share | How to save it |
| --- | --- |
| An editable copy | **Ctrl+S** saves an `.ideas.json` file. Open it with **Ctrl+O**. |
| A whole board | **Ctrl+Shift+S** saves a PNG. The Ideas menu also offers a single-page raster PDF. |
| Just one diagram | Select its objects and choose **Ideas → Export selection**. |

### Optional AI assistance

Choose **Ideas → AI · MCP → Share this board** to connect a local MCP client over Streamable HTTP. Ask it to *“Turn the selected notes into a flowchart in the free space next to them.”* Preview the result, drag it into position and accept or reject the changes together.

Sharing is off by default. Keep the temporary URL private. The client can read all visible layers, including off-screen content, and may send that data to its provider. Hide sensitive layers first. Switching boards or disconnecting ends the session. No model is included.

## Run from source

Use Node.js 24 and npm on Windows x64. The first launch downloads the Electron runtime.

```powershell
git clone https://github.com/POduha228/Ideas.git
cd Ideas
npm ci
npm start
```

- `npm test` exercises the project library, editor, exports and local MCP session using temporary boards.
- `npm run build:win` uses PowerShell 7 and the Windows .NET Framework x64 compiler. It writes the installer, ZIP, guide and SHA-256 checksums to `../release/`.

The [editor](renderer/js) runs in a sandboxed renderer. [main.js](main.js) handles desktop integration, [vault.js](vault.js) manages recovery and backups, and [mcp.js](mcp.js) serves the optional local endpoint.

Found a bug? [Open an issue](https://github.com/POduha228/Ideas/issues/new) with your Ideas version, Windows version and steps to reproduce it. Please leave out private boards and MCP URLs.
