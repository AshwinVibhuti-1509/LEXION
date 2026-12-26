# LEXION 1.0.0-rc.3 installation

```powershell
npm.cmd ci
npm.cmd run verify:public
```

Build and serve the Laboratory with `npm.cmd run build:laboratory` and
`npm.cmd run preview:laboratory`; open `http://localhost:4173/`.

Build the extension with `npm.cmd run build:extension`, then load
`apps/extension/dist` unpacked from Chrome/Edge developer mode. Use the popup
or side panel on a regular page. Deterministic mode needs neither Ollama nor a
microphone. Ollama is an explicit loopback-only option; recognition is
disabled by default.
