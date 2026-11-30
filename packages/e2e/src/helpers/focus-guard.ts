import { type BrowserContext, test as base } from '@playwright/test';

// Annotation type a scenario uses to opt out of a known case: the open issue
// that tracks it, then the button names it excuses, as the description:
// { type: KNOWN_FOCUS_LOSS, description: '#12 Delete, Save' }.
export const KNOWN_FOCUS_LOSS = 'known-focus-loss';

type FocusLoss = { action: string; element: string; url: string };

const REPORT = '__agentFocusLoss';
// True in a page while an action's check is still waiting for it to settle.
const PENDING = '__agentFocusPending';

// Runs in every page. After a key press or a click on something focusable,
// once the DOM has settled, focus must not be on <body>. Not counted: focus
// already on <body> when the key was pressed, clicks on the page background,
// and anything that navigated (the new page decides where focus goes).
const installFocusWatcher = ([report, pending]: [string, string]) => {
  const flags = window as unknown as Record<string, boolean>;
  const FOCUSABLE =
    'a[href],button,input,select,textarea,summary,[tabindex],[role=button],[role=menuitem],[role=tab],[role=checkbox],[role=switch],[role=option]';
  const KEYS = new Set(['Enter', ' ', 'Escape', 'Delete', 'Backspace']);
  const describe = (element: Element) => {
    const label = (
      element.getAttribute('aria-label') ??
      element.textContent ??
      ''
    )
      .trim()
      .replace(/\s+/g, ' ')
      .slice(0, 40);
    const id = element.id ? `#${element.id}` : '';
    return `<${element.tagName.toLowerCase()}${id}> "${label}"`;
  };
  const onBody = () =>
    !document.activeElement ||
    document.activeElement === document.body ||
    document.activeElement === document.documentElement;
  let token = 0;
  const watch = (action: string, element: Element) => {
    const mine = ++token;
    flags[pending] = true;
    const url = location.href;
    const description = describe(element);
    const check = () => {
      // A later action's check supersedes this one, and is still pending.
      if (mine !== token) {
        return;
      }
      flags[pending] = false;
      if (location.href !== url || !onBody()) {
        return;
      }
      (window as unknown as Record<string, (loss: unknown) => void>)[report]?.({
        action,
        element: description,
        url,
      });
      token++;
    };
    // Settled: the DOM has been quiet for a moment and nothing is animating
    // (a closing dialog hands focus back only when its exit animation ends).
    // A request still running counts as settled once the page stops changing.
    const QUIET = 400;
    const LIMIT = 5000;
    const started = performance.now();
    let timer = 0;
    const observer = new MutationObserver(() => arm());
    const arm = () => {
      clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (
          document.getAnimations().some((a) => a.playState === 'running') &&
          performance.now() - started < LIMIT
        ) {
          arm();
          return;
        }
        observer.disconnect();
        check();
      }, QUIET);
    };
    observer.observe(document, {
      attributes: true,
      childList: true,
      subtree: true,
    });
    arm();
  };
  document.addEventListener(
    'click',
    (event) => {
      const target = event.target instanceof Element ? event.target : null;
      const focusable = target?.closest(FOCUSABLE);
      if (focusable && focusable !== document.body) {
        watch('click', focusable);
      }
    },
    true,
  );
  document.addEventListener(
    'keydown',
    (event) => {
      const active = document.activeElement;
      if (KEYS.has(event.key) && active && !onBody()) {
        watch(`key ${event.key === ' ' ? 'Space' : event.key}`, active);
      }
    },
    true,
  );
};

// Every scenario's tests get this automatically (merged into the exported
// `test` of test.ts): after each one, no action may have left
// focus on <body>. Only what the scenario did counts. Contexts made with
// `browser.newContext()` are watched too. The last action's check is waited
// for, so a scenario that ends on the action that loses focus still fails.
export const test = base.extend<{ focusGuard: void }>({
  focusGuard: [
    async ({ browser, context }, use, testInfo) => {
      const losses: FocusLoss[] = [];
      const contexts: BrowserContext[] = [];
      const watched = async (watchedContext: BrowserContext) => {
        contexts.push(watchedContext);
        await watchedContext.exposeFunction(REPORT, (loss: FocusLoss) => {
          losses.push(loss);
        });
        await watchedContext.addInitScript(installFocusWatcher, [
          REPORT,
          PENDING,
        ] as [string, string]);
      };
      await watched(context);
      const newContext = browser.newContext.bind(browser);
      browser.newContext = async (options) => {
        const created = await newContext(options);
        await watched(created);
        return created;
      };
      await use();
      browser.newContext = newContext;
      if (testInfo.status !== testInfo.expectedStatus) {
        return;
      }
      // A check settles within a few seconds (see installFocusWatcher); a
      // page or context the scenario already closed has nothing left to say.
      await Promise.all(
        contexts
          .flatMap((watchedContext) => watchedContext.pages())
          .filter((page) => !page.isClosed())
          .map((page) =>
            page
              .waitForFunction(
                (key) => !(window as unknown as Record<string, boolean>)[key],
                PENDING,
                { timeout: 10_000 },
              )
              .catch(() => undefined),
          ),
      );
      // Each annotation excuses only the actions it names, so a new loss in
      // the same scenario still fails it.
      const excused: string[] = [];
      for (const annotation of testInfo.annotations) {
        if (annotation.type !== KNOWN_FOCUS_LOSS) {
          continue;
        }
        const [, actions] =
          /^#\d+\s+(\S.*)$/.exec(annotation.description ?? '') ?? [];
        if (!actions) {
          throw new Error(
            `The ${KNOWN_FOCUS_LOSS} annotation must name its open issue and the actions it excuses, e.g. { type: '${KNOWN_FOCUS_LOSS}', description: '#12 Delete, Save' }`,
          );
        }
        excused.push(
          ...actions.split(',').map((action) => `"${action.trim()}"`),
        );
      }
      const unexcused = losses.filter(
        (loss) => !excused.some((action) => loss.element.includes(action)),
      );
      if (unexcused.length === 0) {
        return;
      }
      const lines = [
        ...new Set(
          unexcused.map(
            (loss) => `${loss.action} on ${loss.element} at ${loss.url}`,
          ),
        ),
      ];
      throw new Error(
        `The scenario left focus on <body> after:\n${lines.map((line) => `  - ${line}`).join('\n')}\nMove focus somewhere sensible, or annotate the scenario with { type: '${KNOWN_FOCUS_LOSS}', description: '#<open issue> <action>' } while it is tracked.`,
      );
    },
    { auto: true },
  ],
});
