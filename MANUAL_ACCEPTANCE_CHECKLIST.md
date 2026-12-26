# Manual acceptance checklist

This checklist is prepared, not completed. Record browser, version, date, result and notes for each item before making a stable-release claim.

- [ ] Edge: load unpacked Extension ZIP and confirm manifest/version.
- [ ] Chrome: load unpacked Extension ZIP where Chrome is available.
- [ ] Toolbar popup opens and the real `Alt+Shift+L` shortcut opens it.
- [ ] Real `activeTab` authorization works only after the user gesture.
- [ ] Native side-panel docking opens and remains usable.
- [ ] Ordinary webpage selection is extracted correctly.
- [ ] Deterministic language analysis works with Ollama and microphone absent.
- [ ] Theme settings persist across popup/options/Laboratory reload.
- [ ] Optional Ollama endpoint/model selection and connection test use loopback only.
- [ ] Local inference cancellation is visible and returns to deterministic fallback.
- [ ] Microphone permission, stop, cleanup and manual transcript fallback behave correctly.
- [ ] Keyboard-only navigation and visible focus work on all primary surfaces.
- [ ] Browser zoom at 200% and screen-reader smoke review completed.

Automated Chromium smoke is not a substitute for these manual checks. LEX-D003 and LEX-D004 remain open.
