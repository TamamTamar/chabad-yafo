import { readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Plugin } from "vite";

type PageMetadata = {
    title: string;
    description: string;
    image: { path: string; width: number; height: number; alt: string };
};

const siteOrigin = "https://chabadyafo.org";

// Add a path here and a corresponding 200 rewrite before Netlify's SPA fallback.
const pages = new Map<string, PageMetadata>([
    ["/daycare-registration", {
        title: "מעון חב״ד יפו | נפתחת קבוצת תינוקות",
        description: "מעון בעל רישיון בצפון יפו, מגיל 3 חודשים עד שנה. פתיחה צפויה בינואר 2027.",
        image: {
            path: "/daycare/daycare-registration-infants-og.jpg",
            width: 1200,
            height: 630,
            alt: "מודעת פתיחת קבוצת תינוקות במעון חב״ד יפו",
        },
    }],
]);

const escape = (value: string) => value.replaceAll("&", "&amp;").replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const pageHtml = (html: string, path: string, { title, description, image }: PageMetadata) => {
    const pageUrl = new URL(path, siteOrigin).href;
    const imageUrl = new URL(image.path, siteOrigin).href;
    const meta = new Map([
        ["description", description],
        ["og:title", title],
        ["og:description", description],
        ["og:image", imageUrl],
        ["og:image:width", String(image.width)],
        ["og:image:height", String(image.height)],
        ["og:image:alt", image.alt],
        ["og:url", pageUrl],
        ["twitter:title", title],
        ["twitter:description", description],
        ["twitter:image", imageUrl],
    ]);

    return html
        .replace(/<title>.*?<\/title>/s, () => `<title>${escape(title)}</title>`)
        .replace(/(<meta\s+(?:name|property)="([^"]+)"\s+content=")[^"]*(")/g,
            (tag, prefix: string, key: string, suffix: string) => {
                const value = meta.get(key);
                return value === undefined ? tag : `${prefix}${escape(value)}${suffix}`;
            })
        .replace(/(<link\s+rel="(?:canonical|alternate)"\s+href=")[^"]*(")/g,
            (_tag, prefix: string, suffix: string) => `${prefix}${escape(pageUrl)}${suffix}`);
};

// Netlify serves the generated HTML via a rewrite, keeping the public route in the address bar.
export const routeMetadata = (): Plugin => {
    let outputDir = "";
    let building = false;
    return {
        name: "route-metadata",
        configResolved(config) {
            building = config.command === "build";
            outputDir = resolve(config.root, config.build.outDir);
        },
        transformIndexHtml(html, context) {
            const path = (context.originalUrl ?? context.path).split("?")[0].replace(/\/+$/, "");
            const metadata = pages.get(path);
            return metadata ? pageHtml(html, path, metadata) : html;
        },
        closeBundle() {
            if (!building) return;
            const html = readFileSync(resolve(outputDir, "index.html"), "utf8");
            for (const [path, metadata] of pages) {
                writeFileSync(resolve(outputDir, `.${path}.html`), pageHtml(html, path, metadata));
            }
        },
    };
};
