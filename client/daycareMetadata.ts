import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

const title = "נפתחת קבוצת תינוקות במעון חב״ד יפו";
const description = "הרשמה ראשונית לגילאי 3 חודשים עד שנה. פתיחה צפויה במהלך ינואר 2027, יוסי בן יוסי 1, צפון יפו. ללא תשלום או התחייבות.";
const pageUrl = "https://chabadyafo.org/daycare-registration";
const imageUrl = "https://chabadyafo.org/daycare/daycare-registration-logo.png";
const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;");

export const daycareHtml = (html: string) => html
    .replace(/<title>.*?<\/title>/s, `<title>${title}</title>`)
    .replace(/(<meta\s+(?:name|property)="(?:description|og:description|twitter:description)"\s+content=")[^"]*(")/g, `$1${escape(description)}$2`)
    .replace(/(<meta\s+(?:name|property)="(?:og:title|twitter:title)"\s+content=")[^"]*(")/g, `$1${escape(title)}$2`)
    .replace(/(<meta\s+(?:name|property)="(?:og:image|twitter:image)"\s+content=")[^"]*(")/g, `$1${imageUrl}$2`)
    .replace(/(<meta\s+property="og:image:(?:width|height)"\s+content=")[^"]*(")/g, (_match, prefix: string, suffix: string) => `${prefix}1254${suffix}`)
    .replace(/(<meta\s+property="og:image:alt"\s+content=")[^"]*(")/g, '$1לוגו מעון חב״ד יפו$2')
    .replace(/(<meta\s+property="og:url"\s+content=")[^"]*(")/g, `$1${pageUrl}$2`)
    .replace(/(<link\s+rel="(?:canonical|alternate)"\s+href=")[^"]*(")/g, `$1${pageUrl}$2`);

// Serve metadata in the initial HTML, including to crawlers with JavaScript off.
// Production uses an explicit Netlify rewrite before the SPA catch-all.
export const daycareMetadata = (): Plugin => {
    let outputDir = "";
    let building = false;
    return {
        name: "daycare-registration-metadata",
        configResolved(config) { building = config.command === "build"; outputDir = resolve(config.root, config.build.outDir); },
        transformIndexHtml(html, context) {
            return (context.originalUrl ?? context.path).split("?")[0].replace(/\/$/, "") === "/daycare-registration" ? daycareHtml(html) : html;
        },
        closeBundle() {
            if (building) writeFileSync(resolve(outputDir, "daycare-registration.html"), daycareHtml(readFileSync(resolve(outputDir, "index.html"), "utf8")));
        },
    };
};
