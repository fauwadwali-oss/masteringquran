// Sitemap <lastmod> values from the date each page's source last changed, so
// crawlers see real change dates instead of every URL stamped with the build day.
//
// A file's date is its last git commit (committer date, YYYY-MM-DD). A file with
// uncommitted edits counts as changed today. Outside a git checkout the file's
// modification time is used instead.
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

export function createLastmod(ROOT) {
    const today = new Date().toISOString().slice(0, 10);
    const cache = new Map();
    const git = args => execFileSync("git", args, { cwd: ROOT, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
    let shallow = false;
    try {
        shallow = git(["rev-parse", "--is-shallow-repository"]) === "true";
    } catch {}
    // In a shallow clone every file looks last changed in the newest commit.
    if (shallow) throw new Error("lastmod: shallow git clone; fetch full history (git fetch --unshallow, or fetch-depth: 0) so sitemap dates are real");

    function dateOf(rel) {
        if (cache.has(rel)) return cache.get(rel);
        const abs = path.join(ROOT, rel);
        if (!fs.existsSync(abs)) throw new Error(`lastmod: ${rel} does not exist`);
        let date;
        try {
            if (git(["status", "--porcelain", "--", rel])) date = today;
            else date = git(["log", "-1", "--format=%cs", "--", rel]) || today;
        } catch {
            date = fs.statSync(abs).mtime.toISOString().slice(0, 10);
        }
        cache.set(rel, date);
        return date;
    }

    // Latest of any mix of repo-relative file paths and YYYY-MM-DD dates.
    const latest = (...items) => items.map(x => (/^\d{4}-\d{2}-\d{2}$/.test(x) ? x : dateOf(x))).sort().at(-1);

    // Content a page shows: the page component plus the pages, data and content
    // modules it imports. Shared UI components are left out so a button restyle
    // doesn't mark every page as changed.
    const SRC = "client/src/";
    const isContent = rel =>
        rel.startsWith(`${SRC}pages/`) ||
        rel.startsWith(`${SRC}data/`) ||
        rel.startsWith(`${SRC}lib/content/`) ||
        (rel.startsWith(`${SRC}lib/`) && /from "@\/data\//.test(fs.readFileSync(path.join(ROOT, rel), "utf8")));
    function resolveImport(fromRel, spec) {
        let base;
        if (spec.startsWith("@/")) base = SRC + spec.slice(2);
        else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromRel), spec);
        else return null;
        for (const ext of ["", ".ts", ".tsx", ".json", "/index.ts", "/index.tsx"]) {
            const f = base + ext;
            if (fs.existsSync(path.join(ROOT, f)) && fs.statSync(path.join(ROOT, f)).isFile()) return f;
        }
        return null;
    }
    function contentFiles(entryRel) {
        const seen = new Set([entryRel]);
        const queue = [entryRel];
        while (queue.length) {
            const rel = queue.shift();
            if (rel.endsWith(".json")) continue;
            const src = fs.readFileSync(path.join(ROOT, rel), "utf8");
            for (const m of src.matchAll(/(?:from\s+|import\()"([^"]+)"/g)) {
                const dep = resolveImport(rel, m[1]);
                if (dep && !seen.has(dep) && isContent(dep)) {
                    seen.add(dep);
                    queue.push(dep);
                }
            }
        }
        return [...seen];
    }

    // Route path -> page component file, read from App.tsx.
    const app = fs.readFileSync(path.join(ROOT, SRC, "App.tsx"), "utf8");
    const componentImport = new Map([...app.matchAll(/const (\w+) = lazy\(\(\) => import\("([^"]+)"\)\)/g)].map(m => [m[1], m[2]]));
    // `isAppShell ? <AppHome /> : <Home />` is a phone-app screen and the website's page; the sitemap wants the page.
    const routeComponent = new Map([...app.matchAll(/<Route path="([^"]+)" element=\{(?:isAppShell \? <\w+[^>]*\/> : )?<(\w+)/g)].map(m => [m[1], m[2]]));

    function pageFiles(pathname) {
        const spec = componentImport.get(routeComponent.get(pathname));
        const entry = spec && resolveImport(`${SRC}App.tsx`, spec);
        if (!entry) throw new Error(`lastmod: no page component found for ${pathname} in App.tsx`);
        return contentFiles(entry);
    }

    return { today, latest, pageFiles, routeDate: (pathname, ...extra) => latest(...pageFiles(pathname), ...extra) };
}
