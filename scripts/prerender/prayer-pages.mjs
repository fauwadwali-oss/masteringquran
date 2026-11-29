// Static prayer-time pages: /prayer-times (all cities by country) and one page per
// city flagged in client/public/data/cities.json. Uses the same client code as the
// app (client/src/lib/prayer.ts, bundled for Node) so titles and times match.
//
// The timetable on each page is for the month of the build. The app recalculates
// live on load, so visitors always see today; rebuild monthly to keep crawlers fresh.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { build } from "esbuild";

export async function renderPrayerPages({ ROOT, ORIGIN, template, setHead, setBody, esc, write }) {
    const bundle = path.join(os.tmpdir(), `mq-prayer-lib-${process.pid}.mjs`);
    await build({
        entryPoints: [path.join(ROOT, "client", "src", "lib", "prayer.ts")],
        bundle: true,
        platform: "node",
        format: "esm",
        outfile: bundle,
        logLevel: "silent",
    });
    const P = await import(pathToFileURL(bundle).href);
    fs.rmSync(bundle, { force: true });

    const rows = JSON.parse(fs.readFileSync(path.join(ROOT, "client", "public", "data", "cities.json"), "utf8"));
    const cities = rows.map(([slug, name, region, cc, lat, lon, tz, pop, page]) => ({
        slug, name, region, countryCode: cc, latitude: lat, longitude: lon, timeZone: tz, population: pop, hasPage: page === 1,
    }));
    const paged = cities.filter((c) => c.hasPage);
    const byCountry = new Map();
    for (const c of paged) {
        if (!byCountry.has(c.countryCode)) byCountry.set(c.countryCode, []);
        byCountry.get(c.countryCode).push(c);
    }

    const now = new Date();
    const lastmod = now.toISOString().slice(0, 10); // the timetables are regenerated on every build
    const methodLabel = (id) => P.METHODS.find((m) => m.id === id)?.label ?? id;
    const sitemap = [];

    for (const c of paged) {
        const pathname = `/prayer-times/${c.slug}`;
        const settings = P.defaultSettings(c.countryCode);
        const [y, m] = P.ymdInZone(now, c.timeZone);
        const days = new Date(Date.UTC(y, m, 0)).getUTCDate();
        const monthName = new Date(Date.UTC(y, m - 1, 15)).toLocaleDateString("en-US", { timeZone: "UTC", month: "long", year: "numeric" });
        const t = (d) => P.formatTime(d, c.timeZone, settings.hour12);
        const tableRows = Array.from({ length: days }, (_, i) => {
            const x = P.timesFor(c, settings, [y, m, i + 1]);
            const label = new Date(Date.UTC(y, m - 1, i + 1, 12)).toLocaleDateString("en-US", { timeZone: "UTC", weekday: "short", month: "short", day: "numeric" });
            return `<tr><td>${label}</td>${P.PRAYERS.map((k) => `<td>${t(x[k])}</td>`).join("")}</tr>`;
        }).join("");
        const qibla = P.qiblaBearing(c.latitude, c.longitude);
        const nearby = (byCountry.get(c.countryCode) || []).filter((o) => o.slug !== c.slug).slice(0, 10);

        const body =
            `<nav><a href="/">Mastering Quran</a> / <a href="/prayer-times">Prayer times</a> / ${esc(c.name)}</nav>` +
            `<h1>Prayer times in ${esc(c.name)}</h1>` +
            `<p class="meta">${esc(P.placeLabel(c))} · ${esc(c.timeZone.replace(/_/g, " "))} · ${esc(methodLabel(settings.method))} · ${settings.madhab === "Hanafi" ? "Hanafi Asr" : "Standard Asr"}</p>` +
            `<section><h2>${esc(c.name)} prayer timetable, ${monthName}</h2><div style="overflow-x:auto"><table><thead><tr><th>Date</th>${P.PRAYERS.map((k) => `<th>${P.PRAYER_LABELS[k]}</th>`).join("")}</tr></thead><tbody>${tableRows}</tbody></table></div></section>` +
            `<section><h2>Qibla direction from ${esc(c.name)}</h2><p>${qibla.toFixed(1)}° from true north. <a href="/qibla">Open the Qibla finder</a>.</p></section>` +
            (nearby.length
                ? `<section><h2>More cities in ${esc(P.countryName(c.countryCode))}</h2><p>${nearby.map((o) => `<a href="/prayer-times/${o.slug}">${esc(o.name)}</a>`).join(" · ")}</p></section>`
                : "") +
            `<section><p><a href="/ramadan/${c.slug}">Ramadan Suhoor and Iftar timetable for ${esc(c.name)}</a></p></section>` +
            `<p class="src">Calculated with the open-source adhan library. City data from GeoNames. Your local mosque's timetable may differ by a few minutes.</p>`;

        write(
            `prayer-times/${c.slug}.html`,
            setBody(
                setHead(template, {
                    title: P.cityTitle(c),
                    description: P.cityDescription(c),
                    pathname,
                    jsonLd: {
                        "@context": "https://schema.org",
                        "@type": "BreadcrumbList",
                        itemListElement: [
                            { "@type": "ListItem", position: 1, name: "Prayer times", item: `${ORIGIN}/prayer-times` },
                            { "@type": "ListItem", position: 2, name: c.name, item: `${ORIGIN}${pathname}` },
                        ],
                    },
                }),
                body,
            ),
        );
        sitemap.push(`  <url><loc>${ORIGIN}${pathname}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`);
    }

    // Hub page: every city with a page, grouped by country, biggest countries first.
    const countries = [...byCountry.entries()].sort((a, b) => b[1].length - a[1].length || P.countryName(a[0]).localeCompare(P.countryName(b[0])));
    const hubBody =
        `<nav><a href="/">Mastering Quran</a> / Prayer times</nav>` +
        `<h1>Prayer Times</h1>` +
        `<p class="meta">Fajr, Sunrise, Dhuhr, Asr, Maghrib and Isha for ${paged.length} cities, calculated with the method mosques in each country usually use.</p>` +
        countries
            .map(([cc, list]) => `<section><h2>${esc(P.countryName(cc))}</h2><p>${list.map((o) => `<a href="/prayer-times/${o.slug}">${esc(o.name)}</a>`).join(" · ")}</p></section>`)
            .join("");
    write("prayer-times.html", setBody(setHead(template, { title: P.HUB_TITLE, description: P.HUB_DESCRIPTION, pathname: "/prayer-times" }), hubBody));

    // Ramadan: the upcoming Ramadan (as the app shows by default), a hub page and one page per city.
    const utcToday = P.ymdInZone(now, "UTC");
    const year = P.upcomingRamadanYear(utcToday);
    const rdays = P.ramadanDates(year);
    const fmtDay = ([y, m, d], opts) => new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString("en-US", { timeZone: "UTC", ...opts });
    const span = rdays.length
        ? `expected to begin on ${fmtDay(rdays[0].ymd, { weekday: "long", month: "long", day: "numeric", year: "numeric" })} and end on ${fmtDay(rdays[rdays.length - 1].ymd, { month: "long", day: "numeric" })} (${rdays[0].hijriYear} AH)`
        : "";
    const moonNote = `<p class="src">Dates follow the Umm al-Qura calendar. Ramadan begins with the moon sighting, so your community may start a day earlier or later. Sunni times: Suhoor ends at Fajr and Iftar is at Maghrib, with the method mosques in each country usually use. Shia times use the Jafari method, where Maghrib comes after the redness in the east fades. Calculated with the open-source adhan library.</p>`;

    const fastLen = (f) => P.formatFastLength(f.iftar.getTime() - f.suhoorEnds.getTime());
    for (const c of paged) {
        const pathname = `/ramadan/${c.slug}`;
        const settings = P.defaultSettings(c.countryCode);
        const t = (d) => P.formatTime(d, c.timeZone, settings.hour12);
        const suhoor = P.suhoorWord(c);
        // Sunni and Shia times side by side, as the app shows them before a visitor chooses.
        const rows = rdays
            .map(({ ymd, hijriDay }) => {
                const f = P.fastTimes(c, settings, ymd);
                // An Islamic night begins at Maghrib, so night 21 starts at day 20's Iftar.
                const odd = hijriDay >= 20 && hijriDay % 2 === 0 && hijriDay < 30 ? ` (night ${hijriDay + 1} at Iftar)` : "";
                return `<tr><td>${hijriDay}${odd}</td><td>${fmtDay(ymd, { weekday: "short", month: "short", day: "numeric" })}</td><td>${t(f.sunni.suhoorEnds)}</td><td>${t(f.sunni.iftar)}</td><td>${t(f.shia.suhoorEnds)}</td><td>${t(f.shia.iftar)}</td></tr>`;
            })
            .join("");
        const facts = P.ramadanFacts(c, settings, rdays);
        const day = (ymd) => fmtDay(ymd, { weekday: "short", month: "short", day: "numeric" });
        const factsHtml = facts
            ? `<section><h2>Ramadan ${year} in ${esc(c.name)} at a glance</h2><ul>` +
              `<li>First fast, ${day(facts.first.ymd)}: ${P.formatFastLength(facts.first.sunni)} (Sunni), ${P.formatFastLength(facts.first.shia)} (Shia).</li>` +
              `<li>Last fast, ${day(facts.last.ymd)}: ${P.formatFastLength(facts.last.sunni)} (Sunni), ${P.formatFastLength(facts.last.shia)} (Shia).</li>` +
              `<li>Shortest and longest fast: ${P.formatFastLength(facts.shortest.sunni)} on day ${facts.shortest.hijriDay} and ${P.formatFastLength(facts.longest.sunni)} on day ${facts.longest.hijriDay} (Sunni times).</li>` +
              `<li>Eid al-Fitr: expected ${fmtDay(facts.eid, { weekday: "long", month: "long", day: "numeric", year: "numeric" })}.</li>` +
              (facts.oddNights.length
                  ? `<li>Odd nights of the last ten: ${facts.oddNights.map((n) => `night ${n.night} begins at Maghrib on ${day(n.evening)}`).join("; ")}.</li>`
                  : "") +
              `</ul></section>`
            : "";
        const nearby = (byCountry.get(c.countryCode) || []).filter((o) => o.slug !== c.slug).slice(0, 10);
        const body =
            `<nav><a href="/">Mastering Quran</a> / <a href="/ramadan">Ramadan ${year}</a> / ${esc(c.name)}</nav>` +
            `<h1>Ramadan ${year} in ${esc(c.name)}</h1>` +
            `<p class="meta">${esc(P.placeLabel(c))} · ${esc(c.timeZone.replace(/_/g, " "))} · ${esc(methodLabel(settings.method))}</p>` +
            `<p>Ramadan ${year} is ${span}.</p>` +
            `<section><h2>${suhoor} and Iftar times in ${esc(c.name)}</h2><div style="overflow-x:auto"><table><thead><tr><th>Ramadan</th><th>Date</th><th>${suhoor} ends (Sunni)</th><th>Iftar (Sunni)</th><th>${suhoor} ends (Shia)</th><th>Iftar (Shia)</th></tr></thead><tbody>${rows}</tbody></table></div></section>` +
            factsHtml +
            `<section><p><a href="/prayer-times/${c.slug}">Today's prayer times in ${esc(c.name)}</a> · <a href="/plans?plan=ramadan">Read one juz a day in Ramadan</a></p></section>` +
            (nearby.length
                ? `<section><h2>Ramadan ${year} in more cities in ${esc(P.countryName(c.countryCode))}</h2><p>${nearby.map((o) => `<a href="/ramadan/${o.slug}">${esc(o.name)}</a>`).join(" · ")}</p></section>`
                : "") +
            moonNote;
        write(
            `ramadan/${c.slug}.html`,
            setBody(
                setHead(template, {
                    title: P.ramadanCityTitle(c, year),
                    description: P.ramadanCityDescription(c, year),
                    pathname,
                    jsonLd: {
                        "@context": "https://schema.org",
                        "@type": "BreadcrumbList",
                        itemListElement: [
                            { "@type": "ListItem", position: 1, name: `Ramadan ${year}`, item: `${ORIGIN}/ramadan` },
                            { "@type": "ListItem", position: 2, name: c.name, item: `${ORIGIN}${pathname}` },
                        ],
                    },
                }),
                body,
            ),
        );
        sitemap.push(`  <url><loc>${ORIGIN}${pathname}</loc><lastmod>${lastmod}</lastmod><changefreq>monthly</changefreq><priority>0.6</priority></url>`);
    }

    const ramadanHub =
        `<nav><a href="/">Mastering Quran</a> / Ramadan ${year}</nav>` +
        `<h1>Ramadan ${year}</h1>` +
        `<p>Ramadan ${year} is ${span}. Choose your city for Suhoor and Iftar times for every day of the month.</p>` +
        countries
            .map(([cc, list]) => `<section><h2>${esc(P.countryName(cc))}</h2><p>${list.map((o) => `<a href="/ramadan/${o.slug}">${esc(o.name)}</a>`).join(" · ")}</p></section>`)
            .join("") +
        moonNote;
    write("ramadan.html", setBody(setHead(template, { title: P.ramadanHubTitle(year), description: P.ramadanHubDescription(year), pathname: "/ramadan" }), ramadanHub));

    // Short addresses people type or share (/ramadan/karachi) go to the biggest city with
    // that name. Pages allows 2,000 static redirects, so cap it at 300 names (600 rules) and
    // skip China, where few people search for these pages.
    const slugs = new Set(paged.map((c) => c.slug));
    const byName = new Map([["new-york", "new-york-city-us"]]);
    for (const c of [...paged].filter((c) => c.countryCode !== "CN").sort((a, b) => b.population - a.population)) {
        const short = c.slug.replace(/-[a-z]{2}$/, "");
        if (short !== c.slug && !slugs.has(short) && !byName.has(short)) byName.set(short, c.slug);
    }
    const redirects = [...byName.entries()]
        .slice(0, 300)
        .flatMap(([short, slug]) => [`/ramadan/${short} /ramadan/${slug} 301`, `/prayer-times/${short} /prayer-times/${slug} 301`]);

    return { sitemap, redirects, staticRoutes: new Set(["/prayer-times", "/ramadan"]), count: paged.length, ramadanYear: year };
}
