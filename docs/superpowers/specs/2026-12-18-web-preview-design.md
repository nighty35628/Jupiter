# Desktop web preview cards

A deliberate present_preview call delivers a self-contained workspace HTML file. Ordinary writes and external links keep their existing behavior. Store only the title, path and workspace fingerprint in the normal tool result so transcript replay can reconstruct the card. A fresh desktop RPC resolves the current file for each preview. No HTML or temporary server URL enters the model result.

Use a script-disabled scaled frame in the transcript. Explicit opening mounts a separate sandboxed interactive frame in a browser tab in the existing context panel. Resolve the file again on refresh. Limit the prototype to UTF-8 HTML up to 1 MiB with inline CSS, scripts and embedded data images. No privileged bridge, external assets or workspace directory server. This is a local experiment for trusted generated pages, not arbitrary third-party sites. A static frame may differ from the interactive page.

Keep desktop-only behavior isolated from search, CLI, Android and web. Test missing files, traversal, links outside the workspace, cross-workspace replay, grouped results, open and refresh. Evaluate richer screenshot generation and multi-file bundles separately.
