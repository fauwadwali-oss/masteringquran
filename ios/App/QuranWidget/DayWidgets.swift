import SwiftUI
import WidgetKit

// Next prayer and Today's reading. The app works out the times and the portion and leaves them in
// the shared group; the widgets only read them, so they work without a connection.

struct DayData: Decodable {
    struct Times: Decodable {
        let d: String
        let t: [String: Double]
        func at(_ prayer: String) -> Date? { t[prayer].map { Date(timeIntervalSince1970: $0 / 1000) } }
    }
    struct Plan: Decodable {
        let prayers: [String]
        let day: String
        let done: [String]
        let title: String
        let detail: String
    }
    let place: String
    let timeZone: String
    let hour12: Bool
    let times: [Times]
    let plan: Plan?

    static let prayers = ["fajr", "dhuhr", "asr", "maghrib", "isha"]
    static let names = ["fajr": "Fajr", "sunrise": "Sunrise", "dhuhr": "Dhuhr", "asr": "Asr", "maghrib": "Maghrib", "isha": "Isha"]

    static func load() -> DayData? {
        guard let text = UserDefaults(suiteName: "group.com.nusratwaliventures.masteringquran")?.string(forKey: "widgets") else { return nil }
        return try? JSONDecoder().decode(DayData.self, from: Data(text.utf8))
    }

    func clock(_ date: Date, short: Bool = false) -> String {
        let f = DateFormatter()
        f.locale = Locale(identifier: "en_US_POSIX")
        f.timeZone = TimeZone(identifier: timeZone) ?? .current
        f.dateFormat = hour12 ? (short ? "h:mm" : "h:mm a") : "HH:mm"
        return f.string(from: date)
    }

    /// The reading day a moment belongs to. It turns at Fajr, so after midnight is still Isha's day.
    func day(at now: Date) -> Times? { times.last { ($0.at("fajr") ?? .distantFuture) <= now } }

    func next(after now: Date) -> (name: String, at: Date, row: Times)? {
        for row in times {
            for prayer in Self.prayers {
                if let at = row.at(prayer), at > now { return (prayer, at, row) }
            }
        }
        return nil
    }

    /// Every prayer time from now on: the moments the widgets change.
    func moments(after now: Date, limit: Int) -> [Date] {
        Array(times.flatMap { row in Self.prayers.compactMap { row.at($0) } }.filter { $0 > now }.prefix(limit))
    }
}

struct DayEntry: TimelineEntry {
    let date: Date
    let data: DayData?
}

struct DayProvider: TimelineProvider {
    private static let sample: DayData = {
        let start = Calendar.current.startOfDay(for: Date()).timeIntervalSince1970 * 1000
        let hour = 3_600_000.0
        let times = (0...1).map { n in
            DayData.Times(d: "", t: ["fajr": start + (Double(n) * 24 + 5.5) * hour, "dhuhr": start + (Double(n) * 24 + 12.3) * hour, "asr": start + (Double(n) * 24 + 15.5) * hour, "maghrib": start + (Double(n) * 24 + 18) * hour, "isha": start + (Double(n) * 24 + 19.5) * hour])
        }
        return DayData(place: "Your city", timeZone: TimeZone.current.identifier, hour12: true, times: times, plan: .init(prayers: DayData.prayers, day: "", done: ["fajr"], title: "Al-Kahf, 1 to 4", detail: "Page 293"))
    }()

    func placeholder(in context: Context) -> DayEntry { DayEntry(date: Date(), data: Self.sample) }

    func getSnapshot(in context: Context, completion: @escaping (DayEntry) -> Void) {
        completion(DayEntry(date: Date(), data: DayData.load() ?? (context.isPreview ? Self.sample : nil)))
    }

    func getTimeline(in context: Context, completion: @escaping (Timeline<DayEntry>) -> Void) {
        let now = Date()
        let data = DayData.load()
        // One entry for each prayer over the coming days.
        let entries = [now] + (data?.moments(after: now, limit: 25) ?? [])
        // With no times left there is nothing to change until the app is opened.
        completion(Timeline(entries: entries.map { DayEntry(date: $0, data: data) }, policy: entries.count > 1 ? .atEnd : .after(now.addingTimeInterval(6 * 3600))))
    }
}

// MARK: Look

private enum Sky {
    static func colors(for prayer: String?) -> [Color] {
        switch prayer {
        case "fajr": return [Color(red: 0.23, green: 0.33, blue: 0.50), Color(red: 0.60, green: 0.45, blue: 0.48)]
        case "dhuhr": return [Color(red: 0.10, green: 0.40, blue: 0.55), Color(red: 0.16, green: 0.50, blue: 0.58)]
        case "asr": return [Color(red: 0.12, green: 0.36, blue: 0.50), Color(red: 0.55, green: 0.42, blue: 0.28)]
        case "maghrib": return [Color(red: 0.22, green: 0.22, blue: 0.40), Color(red: 0.62, green: 0.32, blue: 0.27)]
        default: return [Color(red: 0.06, green: 0.10, blue: 0.20), Color(red: 0.12, green: 0.20, blue: 0.34)]
        }
    }
    static func now(_ data: DayData?, _ date: Date) -> String? {
        guard let row = data?.day(at: date) else { return nil }
        return DayData.prayers.last { (row.at($0) ?? .distantFuture) <= date }
    }
}

private let mint = Color(red: 0.62, green: 0.88, blue: 0.75)

private extension View {
    @ViewBuilder func dayBackdrop(_ colors: [Color]) -> some View {
        let sky = LinearGradient(colors: colors, startPoint: .top, endPoint: .bottom)
        if #available(iOS 17.0, *) {
            containerBackground(for: .widget) { sky }
        } else {
            padding().frame(maxWidth: .infinity, maxHeight: .infinity).background(sky)
        }
    }
    @ViewBuilder func plainBackdrop() -> some View {
        if #available(iOS 17.0, *) { containerBackground(for: .widget) { Color.clear } } else { self }
    }
}

private struct OpenApp: View {
    let text: String
    var body: some View {
        Text(text).font(.footnote.weight(.semibold)).foregroundColor(.white).multilineTextAlignment(.leading).minimumScaleFactor(0.7)
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottomLeading)
    }
}

// MARK: Next prayer

struct NextPrayerView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    private var empty: String { entry.data?.times.isEmpty ?? true ? "Open the app and choose your city" : "Open the app to refresh the times" }

    var body: some View {
        content.widgetURL(URL(string: "masteringquran://open/prayer-times"))
    }

    @ViewBuilder private var content: some View {
        let data = entry.data
        let next = data?.next(after: entry.date)
        switch family {
        case .accessoryInline:
            if let data, let next { Text("\(DayData.names[next.name]!) \(data.clock(next.at))") } else { Text("Choose your city") }
        case .accessoryCircular:
            VStack(spacing: 0) {
                if let data, let next {
                    Text(DayData.names[next.name]!).font(.caption2.weight(.semibold)).lineLimit(1).minimumScaleFactor(0.5)
                    Text(data.clock(next.at, short: true)).font(.headline).lineLimit(1).minimumScaleFactor(0.6)
                } else { Image(systemName: "moon.stars") }
            }
            .padding(4)
            .plainBackdrop()
        case .accessoryRectangular:
            VStack(alignment: .leading, spacing: 1) {
                if let data, let next {
                    Text("\(DayData.names[next.name]!) at \(data.clock(next.at))").font(.headline).widgetAccentable().lineLimit(1).minimumScaleFactor(0.7)
                    (Text("in ") + Text(next.at, style: .relative)).font(.caption).lineLimit(1)
                    Text(data.place).font(.caption2).lineLimit(1)
                } else { Text(empty).font(.caption) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .plainBackdrop()
        default:
            VStack(alignment: .leading, spacing: 3) {
                if let data, let next {
                    Text(data.place).font(.caption.weight(.semibold)).foregroundColor(.white.opacity(0.85)).lineLimit(1)
                    Spacer(minLength: 0)
                    Text(DayData.names[next.name]!).font(.system(size: 25, weight: .regular, design: .serif)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7)
                    Text(data.clock(next.at)).font(.title3.weight(.semibold)).foregroundColor(.white).lineLimit(1).minimumScaleFactor(0.7)
                    (Text("in ") + Text(next.at, style: .relative)).font(.caption).foregroundColor(mint).lineLimit(1).minimumScaleFactor(0.7)
                    if family == .systemMedium {
                        Spacer(minLength: 2)
                        HStack(spacing: 0) {
                            ForEach(DayData.prayers, id: \.self) { p in
                                VStack(spacing: 1) {
                                    Text(DayData.names[p]!).font(.caption2)
                                    Text(next.row.at(p).map { data.clock($0, short: true) } ?? "").font(.caption)
                                }
                                .fontWeight(p == next.name)
                                .foregroundColor(p == next.name ? mint : .white.opacity(0.88))
                                .frame(maxWidth: .infinity)
                                .lineLimit(1)
                                .minimumScaleFactor(0.7)
                            }
                        }
                    }
                } else { OpenApp(text: empty) }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .dayBackdrop(Sky.colors(for: Sky.now(data, entry.date)))
        }
    }
}

private extension View {
    @ViewBuilder func fontWeight(_ bold: Bool) -> some View { if bold { self.font(.caption.weight(.bold)) } else { self } }
}

struct NextPrayerWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "NextPrayer", provider: DayProvider()) { NextPrayerView(entry: $0) }
            .configurationDisplayName("Next prayer")
            .description("The next prayer for your city and the time left.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular, .accessoryCircular, .accessoryInline])
    }
}

// MARK: Today's reading

private struct Reading {
    let kicker: String
    let title: String
    let detail: String
    let prayers: [String]
    let done: [String]
    let focus: String?

    init?(_ data: DayData?, at now: Date) {
        guard let data, let plan = data.plan else { return nil }
        let row = data.day(at: now)
        // With no times the app takes the portions in order, so today's marks stay as they were.
        let today = row == nil || plan.day == row?.d
        let read = today ? plan.done : []
        var open: String?
        var upcoming: String?
        if let row {
            let passed = DayData.prayers.filter { (row.at($0) ?? .distantFuture) <= now }
            let latest = passed.last { plan.prayers.contains($0) }
            open = latest.flatMap { read.contains($0) ? nil : $0 }
            upcoming = DayData.prayers.first { !passed.contains($0) && plan.prayers.contains($0) }
        } else {
            open = plan.prayers.first { !read.contains($0) }
        }
        let name = { (p: String) in DayData.names[p] ?? "" }
        let complete = open == nil && upcoming == nil
        kicker = complete ? "That’s today’s reading" : row == nil ? "Your reading" : open.map { "A little after \(name($0))" } ?? "Next, after \(name(upcoming!))"
        title = complete ? "Next, \(plan.title)" : plan.title
        detail = plan.detail
        prayers = plan.prayers
        done = read
        focus = open ?? upcoming
    }
}

struct ReadingView: View {
    @Environment(\.widgetFamily) private var family
    let entry: DayEntry

    var body: some View {
        content.widgetURL(URL(string: entry.data?.plan == nil ? "masteringquran://open/today" : "masteringquran://open/continue"))
    }

    @ViewBuilder private var content: some View {
        let reading = Reading(entry.data, at: entry.date)
        if family == .accessoryRectangular {
            VStack(alignment: .leading, spacing: 1) {
                Text(reading?.kicker ?? "Today’s reading").font(.caption2.weight(.semibold)).widgetAccentable().lineLimit(1)
                Text(reading?.title ?? "Choose a daily pace").font(.headline).lineLimit(1).minimumScaleFactor(0.6)
                if let reading { Text(reading.detail).font(.caption2).lineLimit(1) }
            }
            .frame(maxWidth: .infinity, alignment: .leading)
            .plainBackdrop()
        } else {
            VStack(alignment: .leading, spacing: 4) {
                if let reading {
                    Text(reading.kicker).font(.caption.weight(.semibold)).foregroundColor(mint).lineLimit(2).minimumScaleFactor(0.7)
                    Text(reading.title).font(.system(size: family == .systemSmall ? 20 : 25, weight: .regular, design: .serif)).foregroundColor(.white).lineLimit(3).minimumScaleFactor(0.6)
                    Text(reading.detail).font(.caption).foregroundColor(.white.opacity(0.85)).lineLimit(1).minimumScaleFactor(0.7)
                    Spacer(minLength: 0)
                    HStack(spacing: family == .systemSmall ? 6 : 10) {
                        ForEach(reading.prayers, id: \.self) { p in
                            let read = reading.done.contains(p)
                            ZStack {
                                Circle().strokeBorder(read || p == reading.focus ? mint : Color.white.opacity(0.4), lineWidth: 1.5)
                                if read {
                                    Circle().fill(mint)
                                    Image(systemName: "checkmark").font(.system(size: 9, weight: .bold)).foregroundColor(Color(red: 0.06, green: 0.14, blue: 0.11))
                                } else if p == reading.focus { Circle().fill(mint).frame(width: 6, height: 6) }
                            }
                            .frame(width: 19, height: 19)
                            .accessibilityElement()
                            .accessibilityLabel("\(DayData.names[p] ?? "")\(read ? ", read" : "")")
                        }
                    }
                } else { OpenApp(text: "Open the app to choose how much to read after each prayer") }
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .leading)
            .dayBackdrop([Color(red: 0.07, green: 0.21, blue: 0.17), Color(red: 0.05, green: 0.30, blue: 0.22)])
        }
    }
}

struct ReadingWidget: Widget {
    var body: some WidgetConfiguration {
        StaticConfiguration(kind: "TodaysReading", provider: DayProvider()) { ReadingView(entry: $0) }
            .configurationDisplayName("Today’s reading")
            .description("Your portion for this prayer. Tap to open it.")
            .supportedFamilies([.systemSmall, .systemMedium, .accessoryRectangular])
    }
}

@main
struct QuranWidgets: WidgetBundle {
    var body: some Widget {
        NextPrayerWidget()
        ReadingWidget()
        QuranWidget()
    }
}
