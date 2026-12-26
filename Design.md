# design.md: Atmosphera (atmospheraitaly.com/it)

Design reference based on the Italian home page and outdoor product listing, read on 26 December 2026.

**How to read this file**
- **Observed**: taken from the page's content, structure or asset names.
- **Proposed**: my recommendation. The stylesheet and rendered page were not available, so all hex values, font choices, sizes, spacing, breakpoints and motion are proposed. Check them in browser DevTools before treating them as a match.

---

## 1. Brand

**Observed**
- Italian furniture brand with two lines: **Atmosphera Outdoor** and **Atmosphera Interior** (formerly Capital).
- Central idea: “Soul of Living” and “In and out, the same sense of living”.
- Themes: material, proportion, comfort, Italian craftsmanship, one vision for inside and outside.
- Audiences: private buyers, architects, interior designers, hotel and contract clients.
- Languages: IT, EN, FR, ES, DE.

**Proposed principles**
1. Photography carries the page; the interface stays quiet.
2. Warm neutrals, never cold grey or blue.
3. Generous space and few elements per screen.
4. Indoor and outdoor are equals, with the same components and hierarchy.
5. Professional tools are easy to reach but visually secondary.

---

## 2. Color

**Observed:** icon and logo files use the names `terra`, `panna` (cream) and `ebano` (ebony). **Mocha** is announced as the 2027 color, first shown on the Bliss collection.

**Proposed values**

| Token | Hex | Use |
|---|---|---|
| `--terra` | `#9A5B3F` | Brand accent, text links, logo on light |
| `--panna` | `#F3EEE6` | Page background, text on dark |
| `--ebano` | `#2B231F` | Body text, dark sections, footer |
| `--mocha` | `#7A5C4C` | Seasonal campaign blocks |
| `--sabbia` | `#D9CFC2` | Dividers, image placeholders |
| `--muted` | `#6B5F57` | Secondary text, counts |

`sabbia` and `muted` are additions of mine.

**Contrast (computed)**

| Pair | Ratio |
|---|---|
| ebano on panna | 13.34:1 |
| muted on panna | 5.35:1 |
| mocha on panna | 5.25:1 |
| terra on panna | 4.61:1 |

All pass WCAG AA for normal text. Do not use `sabbia` for text on `panna`.

---

## 3. Typography

**Proposed** (the real typefaces were not identified)

| Role | Font | Fallback |
|---|---|---|
| Display | Cormorant Garamond, 400 | Georgia, serif |
| Body and UI | Manrope, 400 / 500 | system-ui, sans-serif |

| Style | Size | Line height | Notes |
|---|---|---|---|
| Hero | `clamp(3rem, 9vw, 8rem)` | 0.95 | “Soul of / Living”, two lines |
| H1 | `clamp(2.5rem, 5vw, 4rem)` | 1.05 | Page titles |
| H2 | `clamp(1.75rem, 3vw, 2.75rem)` | 1.15 | Editorial statements |
| H3 | 1.375rem | 1.3 | Project and product names |
| Body | 1rem | 1.6 | Max 65 characters per line |
| Small | 0.875rem | 1.4 | Category, counts, legal |

**Observed:** some statements are set in capitals (“DOVE LA BELLEZZA INCONTRA LA PRECISIONE ARTIGIANALE”). Keep capitals for that one editorial moment.

---

## 4. Layout and spacing (proposed)

- Spacing scale: 4, 8, 16, 24, 40, 64, 96, 144 px.
- Grid: 12 columns desktop, 8 tablet, 4 mobile.
- Gutter: 24 px desktop, 16 px mobile.
- Page margin: `clamp(16px, 4vw, 64px)`.
- Section spacing: `clamp(64px, 10vw, 144px)`.
- Text container: 1440 px maximum; hero and campaign images run full width.
- Corners: 0 on images and blocks. Shadows: none.

| Breakpoint | Width |
|---|---|
| Mobile | under 768 px |
| Tablet | 768 to 1199 px |
| Desktop | 1200 px and up |

---

## 5. Site map (observed)

```
Home
├─ Prodotti
│  ├─ Outdoor (14 categories)
│  └─ Interior (25 categories)
├─ Professionisti
│  ├─ Panoramica · Materioteca · Moodboard
│  └─ Area riservata (login)
├─ Progetti
├─ Azienda
│  └─ About · Designers · Headquarter · News & eventi
├─ Download
└─ Contatti
```

---

## 6. Page templates

### 6.1 Home (observed order)

1. Brand announcement overlay for visitors redirected from Capital (IT and EN text, two links).
2. Hero: “Soul of Living”, short intro, “About us” link.
3. “In and out” statement with Outdoor and Interior image links.
4. Materials: two square images, statement, link to Materioteca.
5. “The Italian living”: split headline around the brand story.
6. Projects: six cards tagged Outdoor or Interior, then “Tutti i progetti”.
7. Mocha 2027 campaign with two portraits of the Bliss collection.
8. Professionals area: intro and six tool links.
9. Footer.

```
┌──────────────────────────────────────┐
│ Logo    Nav                 IT  ⌕    │
│                                      │
│ Soul of                              │
│ Living          [full-bleed image]   │
│ intro + About us                     │
├──────────────────────────────────────┤
│ Statement                            │
│ [ Outdoor ]          [ Interior ]    │
├──────────────────────────────────────┤
│ [img]      Materials text     [img]  │
├──────────────────────────────────────┤
│ Progetti: asymmetric image grid      │
├──────────────────────────────────────┤
│ Mocha campaign                       │
├──────────────────────────────────────┤
│ Professionals text + links  | image  │
└──────────────────────────────────────┘
```
The wireframe's arrangement is proposed; only the section order is observed.

### 6.2 Product listing (observed)

- Banner image and H1 (“Outdoor”), with a link to switch to Interior.
- Filter panel: **Categoria** and **Collezioni**, checkboxes with item counts, “Vedi tutti” to expand.
- Result count (145 outdoor products when read), search field, large/small grid toggle.
- Product card: image, name (collection + type), line label, “Salva nella tua moodboard”.

**Proposed:** filters in a 3-column sidebar on desktop and a full-screen drawer on mobile. Large view shows 2 columns, small view 4; mobile shows 1 or 2.

---

## 7. Components

| Component | Observed | Proposed behaviour |
|---|---|---|
| Header | Logo, six links, login, language, search | 80 px; transparent over hero, `panna` after scroll |
| Mega menu | Category lists with a feature image | Full width, 2 to 3 text columns plus image |
| Arrow link | Text + arrow icon in terra, panna or ebano | Arrow moves 4 px on hover |
| Project card | Image, line tag, name, arrow | 4:5 image, scale 1.03 on hover |
| Product card | Image, name, line, save action | 4:3 image on `sabbia`, save icon top right |
| Checkbox | Custom unchecked and checked icons | 20 px icon, 44 px row |
| Language menu | Five languages | Dropdown; current one marked |
| Newsletter | Title and arrow button | Underlined field, visible label |
| Footer | Four link groups, social, address, legal | `ebano` background, `panna` text |

**States (proposed)**
- Hover: underline for text links.
- Focus: 2 px `terra` outline with 3 px offset; use `panna` on dark backgrounds.
- Disabled: 40% opacity.
- Empty results: “Nessun prodotto trovato” with a “Rimuovi filtri” button.

---

## 8. Imagery

**Observed:** furniture collections, material close-ups, completed projects (homes, hotels, cafés) and campaign shots.

**Proposed direction**
- Natural warm light, real architectural settings, calm compositions.
- Ratios: 16:9 hero and banners, 1:1 materials, 4:5 and 3:4 projects.
- Put text over photos only where contrast holds; add a soft `ebano` overlay if needed.
- Serve responsive WebP or AVIF with `srcset`, and lazy-load below the fold.

---

## 9. Motion (proposed)

- Hover: 200 ms ease-out.
- Menus and drawers: 300 ms.
- Image scale: 600 ms.
- One slow reveal in the hero; no repeated entrance effect on every section.
- Respect `prefers-reduced-motion`.

---

## 10. Voice and content

**Observed:** calm, sensory and brief; Italian first, with some English brand lines.

**Proposed rules**
- Short sentences about material, comfort and place.
- Sentence case for buttons and links.
- Name destinations clearly: “Materiali e tessuti”, “Tutti i progetti”.
- Set `lang` on English phrases inside Italian pages.

---

## 11. Accessibility checklist (proposed)

- Descriptive Italian `alt` text on content images; empty `alt` on decorative ones.
- One H1 per page and ordered headings.
- Keyboard access for mega menu, filters and overlay; Escape closes them.
- Focus trapped inside the announcement overlay and returned on close.
- Touch targets of at least 44 × 44 px.

---

## 12. Starter tokens (proposed)

```css
:root {
  --terra: #9A5B3F;
  --panna: #F3EEE6;
  --ebano: #2B231F;
  --mocha: #7A5C4C;
  --sabbia: #D9CFC2;
  --muted: #6B5F57;

  --font-display: "Cormorant Garamond", Georgia, serif;
  --font-body: "Manrope", system-ui, sans-serif;

  --space-1: 4px;  --space-2: 8px;  --space-3: 16px; --space-4: 24px;
  --space-5: 40px; --space-6: 64px; --space-7: 96px; --space-8: 144px;

  --page-margin: clamp(16px, 4vw, 64px);
  --ease: cubic-bezier(.2, .7, .2, 1);
  --duration: 200ms;
}
```

---

## 13. To verify against the live site

- [ ] Hex values for terra, panna, ebano and Mocha
- [ ] Font families and weights
- [ ] Header behaviour and mega menu layout
- [ ] Grid, spacing and breakpoints
- [ ] Animations and hover effects
