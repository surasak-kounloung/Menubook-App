import fs from 'node:fs'
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { parse } from 'node-html-parser'

import { LOCALES, type Locale } from '@/lib/urls'
import { makeImage } from './images'

/** `root` is the fake legacy site; `wpUploads` is the fake local copy of the WordPress uploads folder. */
export type LegacyFixture = { root: string; wpUploads: string }

/**
 * Writes a small copy of the legacy static site under `targetDir`: 34 pages in three books, with the
 * markup patterns of the real pages, and a local copy of the WordPress uploads its reviews point at.
 * Any earlier fixture in `targetDir` is replaced. Images are tiny and generated; every file has its
 * own content except where the tests need identical files.
 */
export async function buildLegacyFixture(targetDir: string): Promise<LegacyFixture> {
  const root = path.join(targetDir, 'legacy')
  const wpUploads = path.join(targetDir, 'wp-uploads')
  await rm(root, { recursive: true, force: true })
  await rm(wpUploads, { recursive: true, force: true })

  const site = new FixtureSite()
  buildMainBook(site)
  buildCoolyagBook(site)
  buildPicolaserBook(site)
  site.files.set('assets/css/home.css', HOME_CSS)
  site.images.set('assets/images/bg-home.jpg', 'assets/images/bg-home.jpg')
  site.files.set('assets/css/promotion.css', PROMOTION_CSS)

  await Promise.all([...site.files].map(([file, content]) => writeText(path.join(root, file), content)))
  const seeds = contentSeeds([...site.images.values(), ...site.wpImages.values()])
  await Promise.all([
    ...[...site.images].map(([file, key]) => writeImage(path.join(root, file), seeds.get(key)!)),
    ...[...site.wpImages].map(([file, key]) => writeImage(path.join(wpUploads, file), seeds.get(key)!)),
  ])
  return { root, wpUploads }
}

export function read(root: string, relFile: string): string {
  return fs.readFileSync(path.join(root, relFile), 'utf8')
}

/** Writes an `index.html` into `dir` (created if needed); by default a page of no known kind. */
export async function writeIndex(dir: string, html = MINIMAL_PAGE): Promise<void> {
  await writeText(path.join(dir, 'index.html'), html)
}

/** Replaces every occurrence of `from`; fails when there is none, so a changed fixture cannot go unnoticed. */
export async function replaceInFile(root: string, relFile: string, from: string, to: string): Promise<void> {
  const file = path.join(root, relFile)
  const content = await readFile(file, 'utf8')
  if (!content.includes(from)) throw new Error(`"${from}" not found in ${relFile}`)
  await writeFile(file, content.replaceAll(from, to))
}

/** Cuts the last shown review item out of a review page. */
export async function removeLastReviewItem(root: string, relFile: string): Promise<void> {
  await editLastReviewItem(root, relFile, () => '')
}

/** Comments out the last shown review item of a review page, as the legacy pages hide a review. */
export async function hideLastReviewItem(root: string, relFile: string): Promise<void> {
  await editLastReviewItem(root, relFile, (item) => `<!-- ${item} -->`)
}

async function editLastReviewItem(root: string, relFile: string, edit: (item: string) => string): Promise<void> {
  const file = path.join(root, relFile)
  const html = await readFile(file, 'utf8')
  const last = parse(html).querySelectorAll('.review-beforeafter-list > .review-beforeafter-item').at(-1)
  if (!last) throw new Error(`no review item in ${relFile}`)
  await writeFile(file, html.slice(0, last.range[0]) + edit(html.slice(last.range[0], last.range[1])) + html.slice(last.range[1]))
}

// ---------------------------------------------------------------------------------------------
// Site-wide values

const SITE_TITLE = 'V Square Clinic คลินิกเสริมความงาม'
const SITE_DESCRIPTION = 'คำอธิบายเว็บ'
const SITE_URL = 'https://menubook.example.com/'
const WP_UPLOADS = 'https://www.example.com/wp-content/uploads/'
const WP = `${WP_UPLOADS}2024/04/`
const FORM_URL = 'https://docs.google.com/forms/d/FORM_ID/viewform'
const FORM_ACTION = 'https://docs.google.com/forms/u/0/d/e/FORM_KEY/formResponse'
const MINIMAL_PAGE = '<!DOCTYPE html>\n<html><head><title>x</title></head><body></body></html>\n'

/** Images the pages point at that deliberately do not exist. */
const MISSING = new Set(['assets/images/th/promotion/gone.webp', `${WP}review-sculptra-card.jpg`])

type NavEntry = [label: string, href: string]
type Book = { dir: string | null; nav: Record<Locale, NavEntry[]> }

/** URL path of a page: `url('coolyag', 'en', 'position', 'back')` is `/coolyag/en/position/back/`. */
function url(book: string | null, locale: Locale, ...page: string[]): string {
  const segments = [...(book ? [book] : []), ...(locale === 'th' ? [] : [locale]), ...page]
  return segments.length ? `/${segments.join('/')}/` : '/'
}

const fileOf = (urlPath: string) => `${urlPath.slice(1)}index.html`
const perLocale = <T>(make: (locale: Locale) => T): Record<Locale, T> => ({ th: make('th'), en: make('en'), cn: make('cn') })
const localeTag = { th: 'TH', en: 'EN', cn: 'CN' } as const satisfies Record<Locale, string>

/** Collects the files of the fixture; images are recorded with a content key (same key, same bytes). */
class FixtureSite {
  readonly files = new Map<string, string>()
  readonly images = new Map<string, string>()
  readonly wpImages = new Map<string, string>()

  /** Records an image shown by the page `pageFile` and returns the reference the page writes for it. */
  ref(pageFile: string, target: string, contentKey = target): string {
    if (target.startsWith(WP_UPLOADS)) {
      if (!MISSING.has(target)) this.wpImages.set(target.slice(WP_UPLOADS.length), contentKey)
      return target
    }
    if (!MISSING.has(target)) this.images.set(target, contentKey)
    return path.posix.relative(path.posix.dirname(`/${pageFile}`), `/${target}`)
  }
}

// ---------------------------------------------------------------------------------------------
// Markup shared by every page (copied from the real pages)

type Frame = {
  book: Book
  locale: Locale
  urlPath: string
  /** The same page in each language, for the language buttons. */
  switcher: Record<Locale, string>
  stylesheets: string[]
  scripts: string[]
  commentedScript?: string
  inlineScript?: string
}

function writePage(site: FixtureSite, frame: Frame, main: string): void {
  const file = fileOf(frame.urlPath)
  const assets = `${'../'.repeat(file.split('/').length - 1)}assets`
  const logo = site.ref(file, 'assets/images/logo-vsq.png')
  const favicon = site.ref(file, 'assets/images/favicon.jpg')
  const ogImage = site.ref(file, 'assets/images/thumbnail_cover.jpg')
  const scripts = [
    ...(frame.commentedScript ? [`    <!-- <script src="${assets}/js/${frame.commentedScript}"></script> -->`] : []),
    ...frame.scripts.map((name) => `    <script src="${assets}/js/${name}"></script>`),
  ]
  site.files.set(
    file,
    `<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <title>${SITE_TITLE}</title>
    <meta name="description" content="${SITE_DESCRIPTION}"/>
    <link rel="canonical" href="${SITE_URL}" />
    <meta property="og:type" content="website" />
    <meta property="og:title" content="${SITE_TITLE}" />
    <meta property="og:description" content="${SITE_DESCRIPTION}" />
    <meta property="og:url" content="${SITE_URL}" />
    <meta property="og:site_name" content="${SITE_TITLE}" />
    <meta property="og:image" content="${ogImage}" />
    <meta property="og:image:secure_url" content="${ogImage}" />
    <meta property="og:image:width" content="370" />
    <meta property="og:image:height" content="277" />
    <meta name="twitter:card" content="summary_large_image" />

    <link rel="icon" href="${favicon}" sizes="32x32" />
    <link rel="icon" href="${favicon}" sizes="192x192" />
    <link rel="apple-touch-icon" href="${favicon}" />

${frame.stylesheets.map((name) => `    <link rel="stylesheet" href="${assets}/css/${name}" />`).join('\n')}

    <script src="${assets}/js/jquery.min.js"></script>

</head>
<style>

</style>
<body>

    <header class="header">
        <div class="header-logo">
            <a href="${url(frame.book.dir, frame.locale)}">
                <img src="${logo}">
            </a>
        </div>
        <div class="header-menu">
            <div class="header-menu-language">
${LOCALES.map((l) => `                <a href="${frame.switcher[l]}" class="btn-language${l === frame.locale ? ' active' : ''}">${localeTag[l]}</a>`).join('\n')}
            </div>
            <button class="header-navigation-toggle-icon">
                <span></span>
            </button>
        </div>
        <ul class="header-navigation">
${frame.book.nav[frame.locale].map(([label, href]) => `            <li>${navLink(label, href, href === frame.urlPath)}</li>`).join('\n')}
        </ul>
    </header>

${main}

${scripts.join('\n')}
${frame.inlineScript ?? ''}
</body>
</html>
`,
  )
}

function navLink(label: string, href: string, active: boolean): string {
  if (href.startsWith('https://')) return `<a href="${href}" target="_blank">${label}</a>`
  return `<a href="${href}"${active ? ' class="active"' : ''}>${label}</a>`
}

// ---------------------------------------------------------------------------------------------
// Home pages: one layout per book

type ImageButton = { image: string; href: string }
type LabelButton = { icon: string; href: string; label: string; accent: string; space: boolean }

function writeMainHome(site: FixtureSite, book: Book, locale: Locale, banners: string[], buttons: ImageButton[]): void {
  const file = fileOf(url(book.dir, locale))
  writePage(
    site,
    homeFrame(book, locale, ['fonts.css', 'flickity.min.css', 'main.css', 'home.css'], ['home.js']),
    `    <main class="main bg-home">

        <section class="section-banner-slide">
            <div class="banner-slide-list">
${banners
  .map(
    (banner) => `                <div class="banner-slide-item">
                    <div class="banner-slide-img">
                        <img src="${site.ref(file, banner)}">
                    </div>
                </div>`,
  )
  .join('\n')}
            </div>
        </section>

        <section class="section-menu">
${buttons.map((button) => imageButton(site, file, button)).join('\n')}
        </section>

    </main>`,
  )
}

function writeCoolyagHome(site: FixtureSite, book: Book, locale: Locale, background: string, buttons: ImageButton[]): void {
  const file = fileOf(url(book.dir, locale))
  writePage(
    site,
    homeFrame(book, locale, ['fonts.css', 'main.css', 'home-yag.css'], []),
    `    <main class="main">

        <section class="section-menu">
            <div class="menu-wrapper">
                <img src="${site.ref(file, background)}">
            </div>
${buttons.map((button) => imageButton(site, file, button)).join('\n')}
        </section>

    </main>`,
  )
}

function writePicolaserHome(site: FixtureSite, book: Book, locale: Locale, background: string, buttons: LabelButton[]): void {
  const file = fileOf(url(book.dir, locale))
  // The translated pages add the language as a class on the button link.
  const linkClass = locale === 'th' ? 'menu-item-btn' : `menu-item-btn ${locale}`
  writePage(
    site,
    homeFrame(book, locale, ['fonts.css', 'main.css', 'home-picolaser.css'], []),
    `    <main class="main">

        <section class="section-menu">
            <div class="menu-bg">
                <img src="${site.ref(file, background)}">
            </div>
            <div class="menu-wrapper">
${buttons
  .map(
    (button) => `                <div class="menu-item">
                    <a href="${button.href}" class="${linkClass}">
                        <div class="menu-item-img">
                            <img src="${site.ref(file, button.icon)}">
                        </div>
                        <p>${button.label}${button.space ? ' ' : ''}<span>${button.accent}</span></p>
                    </a>
                </div>`,
  )
  .join('\n')}
            </div>
        </section>

    </main>`,
  )
}

function homeFrame(book: Book, locale: Locale, stylesheets: string[], scripts: string[]): Frame {
  return {
    book,
    locale,
    urlPath: url(book.dir, locale),
    switcher: perLocale((l) => url(book.dir, l)),
    stylesheets,
    scripts: ['flickity.min.js', 'main.js', ...scripts],
  }
}

function imageButton(site: FixtureSite, file: string, button: ImageButton): string {
  const target = button.href.startsWith('https://') ? ' target="_blank"' : ''
  return `            <div class="menu-item">
                <a href="${button.href}" class="menu-img"${target}>
                    <img src="${site.ref(file, button.image)}">
                </a>
            </div>`
}

// ---------------------------------------------------------------------------------------------
// Slide pages (promotions and knowledge); hotspots are links laid over a slide

type Slide = { image: string; hidden?: boolean; hotspots?: Array<[name: string, href: string]> }

function writeSlidesPage(site: FixtureSite, book: Book, slug: string, locale: Locale, slides: Slide[]): void {
  const file = fileOf(url(book.dir, locale, slug))
  const item = (cls: string, slide: Slide, withHotspots: boolean) => {
    const links = withHotspots && slide.hotspots?.length
      ? `
                    <div class="promotion-link">
${slide.hotspots.map(([name, href]) => `                        <a href="${href}" class="promotion-link-item ${name}"></a>`).join('\n')}
                    </div>`
      : ''
    const html = `<div class="${cls}">
                    <img src="${site.ref(file, slide.image)}">${links}
                </div>`
    return slide.hidden ? `                <!-- ${html} -->` : `                ${html}`
  }
  writePage(
    site,
    {
      book,
      locale,
      urlPath: url(book.dir, locale, slug),
      switcher: perLocale((l) => url(book.dir, l, slug)),
      stylesheets: ['fonts.css', 'flickity.min.css', 'main.css', 'promotion.css'],
      commentedScript: 'turn.min.js',
      scripts: ['flickity.min.js', 'main.js', 'promotion.js'],
    },
    `    <main class="main">

        <section class="section-promotion">

            <div class="promotion-list">
${slides.map((slide) => item('promotion-item', slide, true)).join('\n')}
            </div>

            <div class="promotion-nav">
${slides.map((slide) => item('promotion-nav-item', slide, false)).join('\n')}
            </div>

        </section>

    </main>`,
  )
}

// ---------------------------------------------------------------------------------------------
// Review pages

type FilterGroup = { label: string; twoColumn: boolean; options: Array<[code: string, label: string]> }
type ReviewTexts = { heading: string; clear: string; submit: string; groups: FilterGroup[] }
type ReviewItem = {
  classes: string
  card: string
  alt: string
  tags: string[]
  popup: string
  hidden?: boolean
  asyncDecoding?: boolean
  /** Content keys, for per-language copies of the same file. */
  cardKey?: string
  popupKey?: string
}

function writeReviewsPage(site: FixtureSite, book: Book, locale: Locale, texts: ReviewTexts, items: ReviewItem[]): void {
  const file = fileOf(url(book.dir, locale, 'reviews'))
  const group = (g: FilterGroup) => `                    <label class="review-beforeafter-filter-label">${g.label}</label>
                    <div class="review-beforeafter-filter-list${g.twoColumn ? ' two-column' : ''}">
${g.options
  .map(
    ([code, label]) => `                        <div class="review-beforeafter-filter-item">
                            <input type="checkbox" class="review-beforeafter-filter-input" name="" placeholder="" value=".${code}">
                            <div class="review-beforeafter-filter-checkbox">
                                <span>${label}</span>
                            </div>
                        </div>`,
  )
  .join('\n')}
                    </div>`
  const item = (i: ReviewItem) => {
    const html = `<div class="review-beforeafter-item ${i.classes}">
                        <div class="review-beforeafter-item-img">
                            <img ${i.asyncDecoding ? 'decoding="async" ' : ''}src="${site.ref(file, i.card, i.cardKey)}" alt="${i.alt}" />
                        </div>
                        <div class="review-beforeafter-item-detail">
                            <div class="review-beforeafter-item-tag">
${i.tags.map((tag) => `                                <div class="review-beforeafter-item-tag-item">${tag}</div>`).join('\n')}
                            </div>
                            <button class="review-beforeafter-btn" data-popup="${site.ref(file, i.popup, i.popupKey)}"></button>
                        </div>
                    </div>`
    return i.hidden ? `                    <!-- ${html} -->` : `                    ${html}`
  }
  writePage(
    site,
    {
      book,
      locale,
      urlPath: url(book.dir, locale, 'reviews'),
      switcher: perLocale((l) => url(book.dir, l, 'reviews')),
      stylesheets: ['fonts.css', 'main.css', 'reviews.css'],
      scripts: ['isotope.pkgd.js', 'main.js', 'reviews.js'],
    },
    `    <main class="main">

        <div class="loading-ajax">
            <svg version="1.1" id="loader-1" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" x="0px" y="0px" width="40px" height="40px" viewBox="0 0 40 40" enable-background="new 0 0 40 40" xml:space="preserve">
                <path opacity="0.2" fill="#000" d="M20.201,5.169c-8.254,0-14.946,6.692-14.946,14.946c0,8.255,6.692,14.946,14.946,14.946s14.946-6.691,14.946-14.946C35.146,11.861,28.455,5.169,20.201,5.169z"></path>
            </svg>
        </div>
        <section class="section-review-beforeafter">
            <div class="review-beforeafter-title-content">
                <h1 class="review-beforeafter-title">${texts.heading}</h1>
            </div>
            <div class="review-beforeafter-filter-content">
                <div class="review-beforeafter-filter-wrapper">
${texts.groups.map(group).join('\n')}
                </div>
                <div class="review-beforeafter-filter-btn-wrapper">
                    <button id="btn-clear" class="review-beforeafter-filter-btn">${texts.clear}</button>
                    <button id="btn-filter" class="review-beforeafter-filter-btn">${texts.submit}</button>
                </div>
            </div>
            <div class="review-beforeafter-content">
                <div class="review-beforeafter-search-wrapper">
                    <button class="review-beforeafter-bth-filter"></button>
                    <input class="review-beforeafter-search search-field" name="" type="text" value="" placeholder="" />
                    <button class="review-beforeafter-search-btn search-submit"></button>
                </div>
                <div class="review-beforeafter-tags-filter-wrapper"></div>
                <div class="review-beforeafter-list">
${items.map(item).join('\n')}
                </div>
            </div>
        </section>
        <div class="review-beforeafter-popup">
            <div class="review-beforeafter-popup-wrapper">
                <a class="review-beforeafter-popup-close-btn"></a>
                <div class="review-beforeafter-popup-img"></div>
            </div>
        </div>

    </main>`,
  )
}

// ---------------------------------------------------------------------------------------------
// Position pages and the evaluation form

function writePositionPage(site: FixtureSite, book: Book, slug: string, locale: Locale, image: string, backLabel: string): void {
  const urlPath = url(book.dir, locale, 'position', slug)
  writePage(
    site,
    {
      book,
      locale,
      urlPath,
      switcher: perLocale((l) => url(book.dir, l, 'position', slug)),
      stylesheets: ['fonts.css', 'main.css', 'position.css'],
      scripts: ['flickity.min.js', 'main.js'],
    },
    `    <main class="main">

        <section class="section-position">
            <div class="position-wrapper">
                <div class="position-back">
                    <button onclick="history.back()" class="position-back-btn">${backLabel}</button>
                </div>
                <div class="position-img">
                    <img src="${site.ref(fileOf(urlPath), image)}">
                </div>
            </div>
        </section>

    </main>`,
  )
}

/** Thai only; the language buttons lead to the book's home pages, as on the real site. */
function writeFormPage(site: FixtureSite, book: Book, slug: string): void {
  writePage(
    site,
    {
      book,
      locale: 'th',
      urlPath: url(book.dir, 'th', slug),
      switcher: perLocale((l) => url(book.dir, l)),
      stylesheets: ['fonts.css', 'main.css'],
      scripts: ['flickity.min.js', 'main.js'],
      inlineScript: `
    <script>
        document.getElementById('googleForm').addEventListener('submit', function(e) {
            e.preventDefault();
            const form = e.target;
            const data = new FormData(form);
            const action = '${FORM_ACTION}';

            fetch(action, {
                method: 'POST',
                body: data,
                mode: 'no-cors'
            }).then(response => {
                console.log('Response:', response);
                alert('Your response has been recorded.');
                form.reset();
            }).catch(error => {
                console.error('Error:', error);
                alert('There was an error submitting your response.');
            });
        });
    </script>
`,
    },
    `    <main class="main" style="padding-top: 160px;">

        <section class="evaluation">
            <h1 class="evaluation-title">รบกวนประเมินความประทับใจ</h1>
            <form id="googleForm">
                <label for="hn">HN:</label>
                <input type="text" id="hn" name="entry.657383325">

                <label>พนักงานด้านหน้า</label>
                <select name="entry.1891674279">
                    <option value="1">1</option>
                    <option value="2">2</option>
                    <option value="3">3</option>
                </select>

                <button type="submit">Submit</button>
            </form>
        </section>

    </main>`,
  )
}

// ---------------------------------------------------------------------------------------------
// The root book (`main`): home, promotion and reviews

function buildMainBook(site: FixtureSite): void {
  const book: Book = {
    dir: null,
    nav: {
      th: [['หน้าแรก', '/'], ['โปรโมชั่น', '/promotion/'], ['รีวิว Before - After', '/reviews/']],
      en: [['Home', '/en/'], ['Promotion', '/en/promotion/'], ['Reviews Before - After', '/en/reviews/']],
      cn: [['主页', '/cn/'], ['促销活动', '/cn/promotion/'], ['前后对比图 Before - After', '/cn/reviews/']],
    },
  }
  for (const l of LOCALES) {
    writeMainHome(
      site,
      book,
      l,
      [`assets/images/${l}/banner-1.jpg`, `assets/images/${l}/banner-2.jpg`],
      [
        { image: `assets/images/${l}/btn-promotion.png`, href: url(null, l, 'promotion') },
        { image: `assets/images/${l}/btn-review.png`, href: url(null, l, 'reviews') },
      ],
    )
  }

  writeSlidesPage(site, book, 'promotion', 'th', [
    { image: 'assets/images/th/promotion/01_Cover_TH.webp' },
    { image: 'assets/images/th/promotion/02_ซ่อน_TH.webp', hidden: true },
    { image: 'assets/images/th/promotion/03_โปร&ฟิลเลอร์_TH.webp' },
    { image: 'assets/images/th/promotion/gone.webp' },
  ])
  for (const l of ['en', 'cn'] as const) {
    const tag = localeTag[l]
    writeSlidesPage(site, book, 'promotion', l, [
      { image: `assets/images/${l}/promotion/01_Cover_${tag}.webp` },
      { image: `assets/images/${l}/promotion/02_Filler_${tag}.webp` },
    ])
  }

  const texts: Record<Locale, ReviewTexts> = {
    th: {
      heading: 'รีวิว จากผู้รับบริการจริง',
      clear: 'ล้างข้อมูล',
      submit: 'ตกลง',
      groups: [
        {
          label: 'โปรแกรมฉีดฟิลเลอร์',
          twoColumn: true,
          options: [['filler-undereye', 'ฟิลเลอร์ใต้ตา'], ['filler-marionette-line', 'ฟิลเลอร์ร่องน้ำหมาก']],
        },
        { label: 'วิตามิน', twoColumn: false, options: [['vitamin', 'ดริปวิตามิน']] },
      ],
    },
    en: {
      heading: 'Customer Reviews',
      clear: 'Clear',
      submit: 'Submit',
      groups: [
        {
          label: 'Filler Programs',
          twoColumn: true,
          options: [['filler-undereye', 'Under eye filler'], ['filler-marionette-line', 'Marionette line filler']],
        },
        { label: 'Vitamins', twoColumn: false, options: [['vitamin', 'IV Vitamin Drip']] },
      ],
    },
    cn: {
      heading: '真实案例分享',
      clear: '清除',
      submit: '确认',
      groups: [
        { label: '玻尿酸项目', twoColumn: true, options: [['filler-undereye', '眼下玻尿酸'], ['filler-marionette-line', '口周玻尿酸']] },
        { label: '维生素', twoColumn: false, options: [['vitamin', '美白维生素点滴']] },
      ],
    },
  }
  const tags = {
    vitamin: { th: 'ดริปวิตามิน', en: 'IV Vitamin Drip', cn: '美白维生素点滴' },
    undereye: { th: 'ฟิลเลอร์ใต้ตา', en: 'Under eye filler', cn: '眼下玻尿酸' },
    marionette: { th: 'ฟิลเลอร์ร่องน้ำหมาก', en: 'Marionette line filler', cn: '口周玻尿酸' },
    sculptra: { th: 'สคัลป์ทรา', en: 'Sculptra', cn: '塑然雅' },
  } satisfies Record<string, Record<Locale, string>>
  for (const l of LOCALES) {
    writeReviewsPage(site, book, l, texts[l], [
      {
        classes: 'vitamin',
        card: `${WP}review_ดริปวิตามิน-06.jpg`,
        alt: 'รีวิว ดริปวิตามิน',
        tags: [tags.vitamin[l]],
        popup: l === 'cn' ? 'assets/images/reviews/cn/review-vitamin-CH.jpg' : `${WP}review_ดริปวิตามิน-06-full.jpg`,
        asyncDecoding: true,
      },
      {
        // The legacy class misspells the filter code `filler-marionette-line`.
        classes: 'filler-undereye filler-marionetteline',
        card: `${WP}review-filler-02.jpg`,
        alt: 'รีวิว ฟิลเลอร์ใต้ตา + ร่องน้ำหมาก',
        tags: [tags.undereye[l], tags.marionette[l]],
        popup: `${WP}review-filler-02-full.jpg`,
      },
      {
        classes: 'filler-undereye',
        card: `${WP}review-filler-03.jpg`,
        alt: 'รีวิว ฟิลเลอร์ใต้ตา',
        tags: [tags.undereye[l]],
        popup: `${WP}review-filler-03-full.jpg`,
        hidden: true,
      },
      {
        // `sculptra` is in no filter group, and the card image is missing from the WordPress copy.
        classes: 'sculptra',
        card: `${WP}review-sculptra-card.jpg`,
        alt: 'รีวิว สคัลป์ทรา',
        tags: [tags.sculptra[l]],
        popup: `${WP}review-sculptra-full.jpg`,
      },
      {
        // The Chinese page has a garbled class here, as the real site does.
        classes: l === 'cn' ? 'filler-嘴唇-undereye' : 'filler-undereye',
        card: `${WP}review-filler-05.jpg`,
        alt: 'รีวิว ฟิลเลอร์ใต้ตา',
        tags: [tags.undereye[l]],
        popup: `${WP}review-filler-05-full.jpg`,
      },
    ])
  }
}

// ---------------------------------------------------------------------------------------------
// `coolyag`: home with an external form button, promotion, knowledge with hotspots, positions, form

function buildCoolyagBook(site: FixtureSite): void {
  const dir = 'coolyag'
  const book: Book = {
    dir,
    // The Chinese pages use the English labels, as on the real site.
    nav: {
      th: [
        ['หน้าแรก', '/coolyag/'],
        ['โปรโมชั่น พิเศษ', '/coolyag/promotion/'],
        ['แบบประเมิน', FORM_URL],
        ['ความรู้เรื่องเลเซอร์ขน', '/coolyag/knowledge/'],
      ],
      en: [
        ['Home', '/coolyag/en/'],
        ['Special Promotion', '/coolyag/en/promotion/'],
        ['Questionnaire', FORM_URL],
        ['Laser Hair Removal Knowledge', '/coolyag/en/knowledge/'],
      ],
      cn: [
        ['Home', '/coolyag/cn/'],
        ['Special Promotion', '/coolyag/cn/promotion/'],
        ['Questionnaire', FORM_URL],
        ['Laser Hair Removal Knowledge', '/coolyag/cn/knowledge/'],
      ],
    },
  }
  for (const l of LOCALES) {
    writeCoolyagHome(site, book, l, `coolyag/images/${l}/bg-home.jpg`, [
      { image: `coolyag/images/${l}/btn-promotion.jpg`, href: url(dir, l, 'promotion') },
      { image: `coolyag/images/${l}/btn-evaluation-form.jpg`, href: l === 'th' ? FORM_URL : `${FORM_URL}?edit_requested=true` },
      { image: `coolyag/images/${l}/btn-knowledge.jpg`, href: url(dir, l, 'knowledge') },
    ])
  }

  const promotions: Record<Locale, string[]> = {
    th: ['01_ตารางเลเซอร์ขน-TH.webp', '02_โปรโมชั่นเลเซอร์ขน-TH.webp'],
    en: ['01_ตารางเลเซอร์ขน-EN.webp', '02_โปรโมชั่นเลเซอร์ขน-EN.webp'],
    cn: ['01_ตารางเลเซอร์ขน-CN.webp'],
  }
  for (const l of LOCALES) {
    writeSlidesPage(site, book, 'promotion', l, promotions[l].map((name) => ({ image: `coolyag/images/${l}/promotion/${name}` })))
  }

  for (const l of LOCALES) {
    writeSlidesPage(site, book, 'knowledge', l, [
      { image: `coolyag/images/${l}/knowledge/laser-result-${localeTag[l]}.webp` },
      {
        image: `coolyag/images/${l}/knowledge/รวมจุดเลเซอร์ยอดฮิต-${localeTag[l]}.webp`,
        hotspots: [['armpits', url(dir, l, 'position', 'armpits')], ['back', url(dir, l, 'position', 'back')]],
      },
    ])
  }

  const positions = { armpits: 'รักแร้', back: 'หลัง' }
  const prefix = { th: '[Th]', en: '[En]', cn: '[Cn]' } satisfies Record<Locale, string>
  for (const [slug, name] of Object.entries(positions)) {
    for (const l of LOCALES) {
      const image = `coolyag/images/${l}/position/${prefix[l]}-TB-ตำแหน่ง-${name}.webp`
      writePositionPage(site, book, slug, l, image, l === 'th' ? 'ย้อนกลับ' : 'Go Back')
    }
  }

  writeFormPage(site, book, 'evaluation-form')
}

// ---------------------------------------------------------------------------------------------
// `picolaser`: home with shared icons and two-part labels, promotion, reviews with local images

function buildPicolaserBook(site: FixtureSite): void {
  const dir = 'picolaser'
  const book: Book = {
    dir,
    nav: {
      th: [['หน้าแรก', '/picolaser/'], ['โปรโมชั่น พิเศษ', '/picolaser/promotion/'], ['รีวิว Before-After', '/picolaser/reviews/']],
      en: [['Home', '/picolaser/en/'], ['Special Promotion', '/picolaser/en/promotion/'], ['Reviews Before-After', '/picolaser/en/reviews/']],
      cn: [['主页', '/picolaser/cn/'], ['特别优惠', '/picolaser/cn/promotion/'], ['前后对比图 Before-After', '/picolaser/cn/reviews/']],
    },
  }
  const labels: Record<Locale, Array<[label: string, accent: string, space: boolean]>> = {
    th: [['โปรโมชั่น', 'พิเศษ', false], ['รีวิว', 'Before-After', true]],
    en: [['Special', 'Promotion!', true], ['Reviews', 'Before-After', true]],
    cn: [['特别', '优惠', false], ['前后对比图', 'Before-After', true]],
  }
  for (const l of LOCALES) {
    const [promotion, review] = labels[l]
    writePicolaserHome(site, book, l, `picolaser/images/home/${l}/bg-home.jpg`, [
      { icon: 'picolaser/images/home/btn-promotion.png', href: url(dir, l, 'promotion'), label: promotion[0], accent: promotion[1], space: promotion[2] },
      { icon: 'picolaser/images/home/btn-review.png', href: url(dir, l, 'reviews'), label: review[0], accent: review[1], space: review[2] },
    ])
  }

  for (const l of LOCALES) {
    writeSlidesPage(site, book, 'promotion', l, [{ image: `picolaser/images/promotion/${l}/PicoSure_${localeTag[l]}.webp` }])
  }

  const group = (label: string): FilterGroup => ({ label, twoColumn: false, options: [['sylfirm-xtra', 'Sylfirm Xtra']] })
  const texts: Record<Locale, ReviewTexts> = {
    th: { heading: 'รีวิว จากผู้รับบริการจริง', clear: 'ล้างข้อมูล', submit: 'ตกลง', groups: [group('โปรแกรมเลเซอร์')] },
    en: { heading: 'Customer Reviews', clear: 'Clear', submit: 'Submit', groups: [group('Laser Programs')] },
    cn: { heading: '真实案例分享', clear: '清除', submit: '确认', groups: [group('激光项目')] },
  }
  const tag = { th: 'Sylfirm Xtra 1 ครั้ง', en: 'Sylfirm Xtra 1 session', cn: 'Sylfirm Xtra 1次' } satisfies Record<Locale, string>
  for (const l of LOCALES) {
    // Each language has its own copy of the images, with the same content.
    writeReviewsPage(
      site,
      book,
      l,
      texts[l],
      [1, 2].map((n) => ({
        classes: 'sylfirm-xtra',
        card: `picolaser/images/reviews/${l}/BA-thumbnail-${n}.jpg`,
        cardKey: `picolaser-review-card-${n}`,
        alt: 'Sylfirm Xtra',
        tags: [tag[l]],
        popup: `picolaser/images/reviews/${l}/BA-${n}.jpg`,
        popupKey: `picolaser-review-popup-${n}`,
      })),
    )
  }
}

// ---------------------------------------------------------------------------------------------
// Stylesheets (the rules the migration reads, among others copied from the real files). The real
// files end with a source-map comment; it is left out because Vite would try to load the map.

const HOME_CSS = `.bg-home {
  background-image: url(../images/bg-home.jpg);
  background-repeat: no-repeat;
  background-position: center top;
  background-size: 100% auto;
}

.section-banner-slide {
  position: relative;
  width: 100%;
  max-width: 1028px;
  margin: 161px auto 0;
}

.menu-img {
  display: block;
  width: 100%;
  height: 376px;
  overflow: hidden;
  border-radius: 46px;
  border: 4px solid #fff;
}

@media (max-width: 1199px) {
  .section-banner-slide {
    max-width: 85.6666666667vw;
    margin: 13.4166666667vw auto 0;
  }
  .menu-img {
    height: 31.3333333333vw;
    border-radius: 3.8333333333vw;
    border: 0.3333333333vw solid #fff;
  }
}
`

const PROMOTION_CSS = `.promotion-list {
  width: 100%;
  height: 1920px;
}

.promotion-link {
  position: absolute;
  top: 0;
  left: 0;
  width: 100%;
  height: 100%;
  z-index: 99;
}

.promotion-link-item {
  position: absolute;
  top: 0;
  left: 0;
  width: 282px;
  height: 282px;
  z-index: 9;
}

.promotion-link-item.armpits {
  top: 180px;
  left: 102px;
}

.promotion-link-item.back {
  top: 1556px;
  left: 102px;
}

@media (max-width: 1199px) {
  .promotion-list {
    height: 160vw;
  }
  .promotion-link-item {
    width: 23.5vw;
    height: 23.5vw;
  }
  .promotion-link-item.armpits {
    top: 15vw;
    left: 8.5vw;
  }
  .promotion-link-item.back {
    top: 129.6666666667vw;
    left: 8.5vw;
  }
}
`

// ---------------------------------------------------------------------------------------------
// Files

async function writeText(file: string, content: string): Promise<void> {
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, content)
}

/** One seed per content key, in order of first use; seeds below 256 all give different bytes. */
function contentSeeds(keys: string[]): Map<string, number> {
  const seeds = new Map<string, number>()
  for (const key of keys) if (!seeds.has(key)) seeds.set(key, seeds.size + 1)
  if (seeds.size > 255) throw new Error('too many distinct fixture images for makeImage seeds')
  return seeds
}

const FORMATS = new Map<string, 'jpeg' | 'png' | 'webp'>([['.jpg', 'jpeg'], ['.png', 'png'], ['.webp', 'webp']])
// Repeated builds (one per test in some files) reuse the encoded images.
const encoded = new Map<string, Promise<Buffer>>()

async function writeImage(file: string, seed: number): Promise<void> {
  const format = FORMATS.get(path.extname(file).toLowerCase())
  if (!format) throw new Error(`no image format for ${file}`)
  const key = `${format}:${seed}`
  if (!encoded.has(key)) encoded.set(key, makeImage({ width: 40, height: 40, format, seed }))
  await mkdir(path.dirname(file), { recursive: true })
  await writeFile(file, await encoded.get(key)!)
}
