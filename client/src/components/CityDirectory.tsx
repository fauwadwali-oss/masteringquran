import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { countryName, loadCities, type Place } from "@/lib/prayer";

// Links to every city that has its own page, the same lists the prerendered hubs and
// city pages carry, so they survive once the app takes over the page.

function useCityPages() {
    const [cities, setCities] = useState<Place[]>([]);
    useEffect(() => {
        let cancelled = false;
        loadCities()
            .then((all) => !cancelled && setCities(all.filter((c) => c.hasPage && c.slug)))
            .catch(() => undefined);
        return () => {
            cancelled = true;
        };
    }, []);
    return cities;
}

const linkClass = "text-slate-700 underline-offset-4 hover:underline dark:text-slate-300";

/** Every city page, grouped by country, countries with the most cities first. */
export function CityDirectory({ base, heading }: { base: "/ramadan" | "/prayer-times"; heading: string }) {
    const cities = useCityPages();
    if (!cities.length) return null;
    const byCountry = new Map<string, Place[]>();
    for (const c of cities) {
        const cc = c.countryCode ?? "";
        if (!byCountry.has(cc)) byCountry.set(cc, []);
        byCountry.get(cc)!.push(c);
    }
    const countries = Array.from(byCountry.entries()).sort(
        (a, b) => b[1].length - a[1].length || countryName(a[0]).localeCompare(countryName(b[0])),
    );
    return (
        <section aria-labelledby="city-directory" className="rounded-3xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900 md:p-6">
            <h2 id="city-directory" className="text-lg font-semibold text-slate-900 dark:text-white">{heading}</h2>
            <div className="mt-4 space-y-4">
                {countries.map(([cc, list]) => (
                    <div key={cc}>
                        <h3 className="text-sm font-semibold text-slate-900 dark:text-white">{countryName(cc)}</h3>
                        <p className="mt-1 text-sm leading-relaxed">
                            {list.map((c, i) => (
                                <span key={c.slug}>
                                    {i > 0 && <span className="text-slate-400"> · </span>}
                                    <Link to={`${base}/${c.slug}`} className={linkClass}>{c.name}</Link>
                                </span>
                            ))}
                        </p>
                    </div>
                ))}
            </div>
        </section>
    );
}

/** Up to ten other cities with pages in the same country. */
export function NearbyCities({ base, place, heading }: { base: "/ramadan" | "/prayer-times"; place: Place; heading: string }) {
    const cities = useCityPages();
    const list = cities.filter((c) => c.countryCode === place.countryCode && c.slug !== place.slug).slice(0, 10);
    if (!list.length) return null;
    return (
        <section aria-labelledby="nearby-cities">
            <h2 id="nearby-cities" className="text-sm font-semibold text-slate-900 dark:text-white">{heading}</h2>
            <p className="mt-1 text-sm leading-relaxed">
                {list.map((c, i) => (
                    <span key={c.slug}>
                        {i > 0 && <span className="text-slate-400"> · </span>}
                        <Link to={`${base}/${c.slug}`} className={linkClass}>{c.name}</Link>
                    </span>
                ))}
            </p>
        </section>
    );
}

/** Visible breadcrumb trail; the last item is the current page. */
export function Breadcrumbs({ items }: { items: { label: string; to?: string }[] }) {
    return (
        <nav aria-label="Breadcrumb" className="text-sm text-slate-500 dark:text-slate-400">
            {items.map((it, i) => (
                <span key={it.label}>
                    {i > 0 && <span aria-hidden> / </span>}
                    {it.to ? <Link to={it.to} className="hover:underline">{it.label}</Link> : <span aria-current="page">{it.label}</span>}
                </span>
            ))}
        </nav>
    );
}
