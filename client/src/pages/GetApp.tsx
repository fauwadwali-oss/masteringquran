import { Link } from "react-router-dom";
import SEO from "@/components/SEO";
import GetTheApp from "@/components/GetTheApp";
import { isNativePlatform } from "@/lib/api";
import { IOS_ON_APP_STORE } from "@/lib/appLinks";

const link = "text-emerald-700 underline dark:text-emerald-400";

export default function GetApp() {
    const native = isNativePlatform();
    return (
        <div className="min-h-screen bg-slate-50 px-6 py-12 font-sans dark:bg-slate-950">
            <SEO
                title="Get the Mastering Quran App for Android and iPhone"
                description="Download Mastering Quran for Android on Google Play, or join the iPhone beta on TestFlight. Free, no ads, with the same account as the website."
                canonicalPath="/app"
            />
            <div className="mx-auto max-w-3xl space-y-8 leading-relaxed text-slate-700 dark:text-slate-300">
                <div className="space-y-3">
                    <h1 className="text-3xl font-bold text-slate-900 md:text-4xl dark:text-white" style={{ fontFamily: "'Playfair Display', serif" }}>Get the app</h1>
                    <p>
                        {native
                            ? "You are already using the Mastering Quran app."
                            : "Read, listen and study on your phone. Recitation keeps playing with the screen locked, and a home screen widget shows a verse each day. Sign in with the same account you use on this website."}
                    </p>
                </div>
                <GetTheApp />
                {!native && !IOS_ON_APP_STORE && (
                    <section className="space-y-3">
                        <h2 className="text-xl font-semibold text-slate-900 dark:text-white">Installing the iPhone beta</h2>
                        <ol className="list-decimal space-y-2 pl-5">
                            <li>On your iPhone, install TestFlight from the App Store. It is Apple's free app for trying apps before release.</li>
                            <li>Open the beta link on the same iPhone and tap Accept, then Install.</li>
                            <li>Open Mastering Quran from your home screen. Updates arrive through TestFlight.</li>
                        </ol>
                        <p className="text-sm text-slate-500 dark:text-slate-400">
                            The beta is the app we sent to Apple for review. When it is approved, it will be on the App Store and this page will link there. Beta places are limited. If the link says the beta is full, use the <Link className={link} to="/">website</Link> in Safari until the App Store release.
                        </p>
                    </section>
                )}
                <p className="text-sm">
                    Questions or problems? See <Link className={link} to="/support">Support</Link>.
                </p>
            </div>
        </div>
    );
}
