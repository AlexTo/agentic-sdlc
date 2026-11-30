# AGENTS.md: packages/notes-website (UI rules)

The repository-wide rules are in the root [AGENTS.md](../../AGENTS.md).

These apply to every screen in the website and to the shared components in
`packages/common/shadcn`. They are checks: before opening a pull request that
changes what a user sees, each one that applies must be true. Adapted from
Discava's portal rules; add your own as review keeps finding the same thing.

For anything not covered here, follow the
[Web Interface Guidelines](https://github.com/vercel-labs/web-interface-guidelines).

## Check every changed screen this way

1. At **375px** and at **1440px** wide.
2. In each state it has: loading, empty, error, and long content (a
   90-character title, a 500-character body, a 70-character word with no
   spaces).
3. With the keyboard alone: Tab to every control, use it, and see where focus
   is afterwards.
4. Take the changed screen's screenshots in its e2e scenario with
   `screenshot()`, as the root AGENTS.md says.

## Layout

- The page never scrolls sideways at 375px. A row of controls wraps; a long
  title wraps with `break-words`, and a flex or grid child holding text that
  truncates has `min-w-0`.
- Information is never only on hover: counts, reasons and full titles are
  visible text.

## Pages and navigation

- Every page has exactly one `h1`, and heading levels are not skipped.
- A new page is reachable without typing its address: from the sidebar, or
  from the page it belongs to.
- Navigation is a router `Link`, never an `onClick` on a button or a `div`,
  so it works when opened in a new tab.

## Focus and feedback

- No action leaves focus on `<body>`: the e2e `test` fails a scenario that
  does. Removing an item moves focus to its neighbour or to the form that adds
  one; closing a dialog returns focus to what opened it.
- A result the user waits for (saved, deleted, failed) is announced: a
  `role="status"` region that is always mounted, or an `Alert` for an error.
- A failed load says what went wrong and offers "Try again".
- A button has a text label. An icon-only control has an `aria-label`.

## Components

- Before writing a component, look in `packages/common/shadcn/src/components/`.
  Fix a shared component there, not by overriding it in one place.
