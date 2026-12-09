---
name: Replit runtime setup
description: Runtime selection and package-install behavior observed during import setup.
---

Use Node.js to execute the Vite app and Vitest suite; Bun can remain the dependency installer.

**Why:** Running this imported suite under Bun produced mock/module failures that disappeared under Node. Installing packages through the Bun package callback also replaced the active Node module with a standalone Bun module. Adding Node alongside it did not restore npm to the active PATH until the standalone Bun module was removed.

**How to apply:** After runtime/package operations, check executable availability and the configured modules before diagnosing application failures. Prefer the Node tools module, which already includes Bun, rather than adding a separate Bun runtime.
