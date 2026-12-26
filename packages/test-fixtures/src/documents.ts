export interface SyntheticDocument {
  id: string;
  title: string;
  description: string;
  /** Body markup for the synthetic page (no script tags; original content only). */
  html: string;
  expected: {
    headingCount: number;
    /** Paragraph text that should be present after extraction. */
    mustContainParagraph: string;
    /** Text that must never appear in extracted output. */
    mustExclude: string[];
  };
}

/** Wraps synthetic body markup in a minimal HTML document. */
export function wrapSyntheticDocument(document: SyntheticDocument): string {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${document.title}</title>
</head>
<body>
${document.html}
</body>
</html>`;
}

const ARTICLE_HTML = `
<a class="skip-link" href="#main">Skip to content</a>
<header>
  <nav aria-label="Primary">
    <a href="/">Home</a>
    <a href="/topics">Topics</a>
    <a href="/about">About</a>
  </nav>
  <h1>Tidal Wetlands as Natural Flood Defences</h1>
  <p class="byline">By the LEXION Synthetic Newsroom · 6 minute read</p>
</header>
<main id="main">
  <article>
    <p>Coastal towns are turning to tidal wetlands as a cheaper and more flexible alternative to concrete sea walls.</p>
    <p>Coastal towns are turning to tidal wetlands as a cheaper and more flexible alternative to concrete sea walls.</p>
    <p>Unlike a fixed wall, a salt marsh can rise with the sea by trapping sediment washed in on each high tide. During a storm, the dense stems of marsh grasses slow the water and reduce the height of waves before they reach homes.</p>
    <h2>How the marshes are restored</h2>
    <p>Restoration usually begins with removing old drainage channels so that tides can reach low-lying fields again. Engineers then plant native cordgrass in small clusters and monitor how quickly the sediment settles.</p>
    <div class="ad" style="display:none">Promotional banner: buy concrete blocks today!</div>
    <ul>
      <li>Remove artificial embankments to let tides return.</li>
      <li>Plant native grasses that trap sediment.</li>
      <li>Monitor wave height and wildlife over several years.</li>
    </ul>
    <h2>Costs and trade-offs</h2>
    <table>
      <caption>Estimated ten-year cost per kilometre of coast</caption>
      <thead><tr><th>Approach</th><th>Upfront cost</th><th>Maintenance</th></tr></thead>
      <tbody>
        <tr><td>Concrete sea wall</td><td>High</td><td>High</td></tr>
        <tr><td>Tidal wetland</td><td>Moderate</td><td>Low</td></tr>
        <tr><td>Hybrid wall and marsh</td><td>Moderate</td><td>Moderate</td></tr>
      </tbody>
    </table>
    <p>Landowners must agree to let farmland flood occasionally. In exchange, the marsh offers new habitat for birds and fish as well as protection from storms.</p>
    <h2>Share your view</h2>
    <form>
      <label for="reader-name">Your first name</label>
      <input id="reader-name" type="text" autocomplete="given-name" />
      <label for="reader-email">Email address</label>
      <input id="reader-email" type="email" autocomplete="email" value="reader@example.invalid" />
      <label for="reader-comment">What would you like councils to know?</label>
      <textarea id="reader-comment">Please consider wetlands for our harbour.</textarea>
      <label for="reader-password">Create a password</label>
      <input id="reader-password" type="password" value="super-secret-value" />
    </form>
  </article>
  <aside aria-label="Related">
    <h2>Related reading</h2>
    <a href="/articles/dunes">Sand dunes as flood defences</a>
  </aside>
</main>
<footer>
  <p>© LEXION Synthetic Newsroom. This page is entirely fictional test content.</p>
</footer>
<div class="cookie-banner">We use cookies to personalise your experience.</div>
<span hidden>Hidden tracking label</span>
<div aria-hidden="true">Decorative icon fonts</div>
`;

const FORM_HTML = `
<main>
  <h1>Community Library Membership</h1>
  <p>Complete this form to join the neighbourhood library. Bring proof of address to the front desk.</p>
  <h2>Personal details</h2>
  <form>
    <label for="full-name">Full name</label>
    <input id="full-name" type="text" autocomplete="name" />
    <label for="card-number">Card number</label>
    <input id="card-number" type="text" autocomplete="cc-number" value="4111111111111111" />
    <label for="address">Street address</label>
    <input id="address" type="text" autocomplete="street-address" value="42 Secret Lane" />
    <label for="notes">Anything we should know?</label>
    <textarea id="notes">I prefer large-print books.</textarea>
    <fieldset>
      <legend>Membership type</legend>
      <label><input type="radio" name="membership" value="standard" /> Standard</label>
      <label><input type="radio" name="membership" value="student" /> Student</label>
    </fieldset>
    <button type="submit">Send application</button>
  </form>
  <p data-lexion-private="true">Private note: this paragraph is marked and must not be extracted.</p>
</main>
`;

const DUPLICATE_HTML = `
<main>
  <h1>Repeated Notice Board</h1>
  <p>This notice is repeated in several sections of the synthetic page.</p>
  <p>This notice is repeated in several sections of the synthetic page.</p>
  <section>
    <p>This notice is repeated in several sections of the synthetic page.</p>
    <p>Only this second sentence is unique and should be kept in the extracted text.</p>
  </section>
  <div>${'<div>'.repeat(30)}<p>Deeply nested paragraph with useful plain text.</p>${'</div>'.repeat(30)}</div>
  <p>Zero\u200Bwidth\u200Bcharacters\u200Bshould be cleaned.</p>
  <noscript>Enable JavaScript to view this synthetic message.</noscript>
</main>
`;

const MULTILINGUAL_HTML = `
<main>
  <h1>Language Practice Notice</h1>
  <p>This English paragraph appears next to paragraphs written in other languages for testing only.</p>
  <p lang="fr">Les étudiants révisent leurs notes chaque soir avant le cours.</p>
  <p lang="es">Los estudiantes revisan sus apuntes cada tarde antes de clase.</p>
  <p>This English paragraph appears next to paragraphs written in other languages for testing only.</p>
</main>
`;

export const SYNTHETIC_DOCUMENTS: readonly SyntheticDocument[] = [
  {
    id: 'tidal-wetlands',
    title: 'Tidal Wetlands as Natural Flood Defences — LEXION Synthetic Fixture',
    description:
      'Article fixture with navigation, duplicate paragraph, headings, list, table, form labels, hidden elements and sensitive input values.',
    html: ARTICLE_HTML,
    expected: {
      headingCount: 5,
      mustContainParagraph:
        'Coastal towns are turning to tidal wetlands as a cheaper and more flexible alternative to concrete sea walls.',
      mustExclude: [
        'super-secret-value',
        'reader@example.invalid',
        'Promotional banner',
        'Hidden tracking label',
        'Decorative icon fonts',
        'Skip to content',
        'We use cookies',
      ],
    },
  },
  {
    id: 'library-membership',
    title: 'Community Library Membership — LEXION Synthetic Fixture',
    description:
      'Form-heavy fixture testing label capture, sensitive control skipping and data-lexion-private.',
    html: FORM_HTML,
    expected: {
      headingCount: 2,
      mustContainParagraph:
        'Complete this form to join the neighbourhood library. Bring proof of address to the front desk.',
      mustExclude: [
        '4111111111111111',
        '42 Secret Lane',
        'Private note',
        'I prefer large-print books.',
      ],
    },
  },
  {
    id: 'duplicate-notice',
    title: 'Repeated Notice Board — LEXION Synthetic Fixture',
    description:
      'Duplicate-heavy fixture with deep nesting, zero-width characters and noscript content.',
    html: DUPLICATE_HTML,
    expected: {
      headingCount: 1,
      mustContainParagraph: 'Deeply nested paragraph with useful plain text.',
      mustExclude: ['Enable JavaScript'],
    },
  },
  {
    id: 'multilingual-notice',
    title: 'Language Practice Notice — LEXION Synthetic Fixture',
    description:
      'Mixed-language fixture; language-specific checks must not be applied to the whole page silently.',
    html: MULTILINGUAL_HTML,
    expected: {
      headingCount: 1,
      mustContainParagraph:
        'This English paragraph appears next to paragraphs written in other languages for testing only.',
      mustExclude: [],
    },
  },
];

export function getSyntheticDocument(id: string): SyntheticDocument {
  const found = SYNTHETIC_DOCUMENTS.find((document) => document.id === id);
  if (!found) throw new Error(`Unknown synthetic document: ${id}`);
  return found;
}
