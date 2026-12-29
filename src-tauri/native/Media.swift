import AVFoundation
import SwiftUI
import UniformTypeIdentifiers

struct Catalog: Decodable {
  struct Show: Decodable {
    let title: String
    let pairs: [[String]]
  }
  struct Movie: Decodable { let titel, text, stil: String }
  struct Article: Decodable { let name, zweck, bedienung, ergebnis: String }
  struct News: Decodable { let datum, titel, text, produkt: String }
  let shows: [Show], films: [Movie], help: [Article], news: [News]
  static let bundled: Catalog? = {
    let data = Embedded.Catalog
    return try? JSONDecoder().decode(Catalog.self, from: data)
  }()
}
struct MediaPanel: View {
  @EnvironmentObject var m: Desktop
  @Environment(\.accessibilityReduceMotion) var reduced
  let index: Int
  @State private var campaign: Package?
  @State private var loading = false
  @State private var invalid = false
  @State private var movie = 0
  @State private var elapsed = 0.0
  @State private var playing = false
  @State private var search = ""
  @State private var player: AVAudioPlayer?
  @State private var failed = false
  var names: [String] {
    m.state.english
      ? ["Story", "Program", "Films", "Help", "News", "Extras"]
      : ["Story", "Programm", "Filme", "Hilfe", "News", "Extras"]
  }
  var body: some View {
    VStack(spacing: 8) {
      Workspace(desktop: m).panel(index == 0 ? "links" : "rechts",
        index == 0 ? m.state.left : m.state.right)
      if index == 0 ? m.leftMedia : m.rightMedia {
        LazyVGrid(
          columns: Array(repeating: GridItem(.flexible(), spacing: 5), count: 3), spacing: 5
        ) {
          ForEach(0..<6) { i in
            Button {
              m.tabs[index] = i
            } label: {
              Text(names[i]).frame(maxWidth: .infinity).lineLimit(1)
            }
            .buttonStyle(Outline(selected: m.tabs[index] == i))
          }
        }
        if let c = Catalog.bundled {
          ScrollView {
            VStack(alignment: .leading, spacing: 12) {
              switch m.tabs[index] {
              case 0: story(c)
              case 1:
                if let campaign { CampaignPlayer(pack: campaign).id(campaign.temp) }
                Button(m.t("Kampagne laden", "Load campaign")) {
                  let panel = NSOpenPanel()
                  panel.allowedContentTypes = [.zip]
                  guard panel.runModal() == .OK, let url = panel.url else { return }
                  loading = true
                  let side = index == 0 ? "links" : "rechts"
                  DispatchQueue.global(qos: .userInitiated).async {
                    let loaded = try? Package(url: url, side: side)
                    DispatchQueue.main.async {
                      loading = false
                      invalid = loaded == nil
                      if let loaded { campaign = loaded }
                    }
                  }
                }.disabled(loading)
                if invalid { Text(m.t("ZIP-Paket nicht gültig", "Invalid ZIP package")) }
                Divider()
                ForEach(c.shows.indices, id: \.self) { i in
                  Button(c.shows[i].title) {
                    m.show = i
                    m.pair = 0
                    m.tabs[index] = 0
                  }
                }
              case 2: film(c)
              case 3:
                TextField(m.t("Hilfe durchsuchen", "Search help"), text: $search)
                ForEach(c.help.indices, id: \.self) { i in
                  let a = c.help[i]
                  if search.isEmpty || (a.name + a.zweck).localizedCaseInsensitiveContains(search) {
                    DisclosureGroup(a.name) {
                      Text([a.zweck, a.bedienung, a.ergebnis].joined(separator: "\n"))
                    }
                  }
                }
              case 4:
                ForEach(c.news.indices, id: \.self) { i in
                  let a = c.news[i]
                  Text(a.datum + " · " + a.produkt).foregroundColor(accent)
                  Text(a.titel).bold()
                  Text(a.text)
                  Divider()
                }
              default: audio
              }
            }.frame(maxWidth: .infinity, alignment: .leading).padding(6)
          }
        } else {
          Text(m.t("Medien fehlen", "Media unavailable"))
        }
      } else {
        Text(m.t("Anzeige", "Display")).font(.headline)
        Toggle(m.t("Automatisch abspielen", "Autoplay"), isOn: $m.auto)
        Toggle("Shuffle", isOn: $m.shuffle)
        Button(m.t("Showbox öffnen", "Show Showbox")) {
          m.send(index == 0 ? "links-media" : "rechts-media")
        }
      }
      Spacer(minLength: 0)
    }.padding(.horizontal, 16).padding(.top, 6)
      .onChange(of: m.tabs[index]) { _ in stop() }
      .onChange(of: index == 0 ? m.leftMedia : m.rightMedia) { _ in stop() }
      .onDisappear { stop() }
  }
  private func stop() {
    player?.stop()
    player = nil
    playing = false
  }
  func story(_ c: Catalog) -> some View {
    let show = c.shows[m.show]
    return VStack(alignment: .leading, spacing: 14) {
      Text(show.title + " · \(m.pair+1) / \(show.pairs.count)").font(.caption).foregroundColor(
        accent)
      Image(systemName: index == 0 ? "questionmark.circle" : "lock.shield").font(.largeTitle)
        .foregroundColor(accent)
      Text(show.pairs[m.pair][index]).font(.title3.bold()).fixedSize(
        horizontal: false, vertical: true
      ).frame(minHeight: 145, alignment: .top)
      HStack {
        Button("‹") { m.pair = (m.pair + show.pairs.count - 1) % show.pairs.count }
        Button(m.auto ? "Pause" : "Play") { m.auto.toggle() }
        Button("›") { m.pair = (m.pair + 1) % show.pairs.count }
      }
    }.padding(14).frame(maxWidth: .infinity, alignment: .leading).background(
      accent.opacity(0.06), in: RoundedRectangle(cornerRadius: 12))
  }
  func film(_ c: Catalog) -> some View {
    let film = c.films[movie]
    return VStack(alignment: .leading, spacing: 12) {
      Film(style: film.stil, time: elapsed.truncatingRemainder(dividingBy: 6) / 6).frame(
        width: 242, height: 242
      ).clipped()
      Text(film.titel).bold()
      Text(film.text)
      HStack {
        Button("‹") {
          movie = (movie + c.films.count - 1) % c.films.count
          elapsed = 0
        }
        Button(playing ? "Pause" : "Play") { playing.toggle() }
        Button("›") { next(c) }
      }
    }.task(id: playing && !reduced) {
      guard playing && !reduced else { return }
      while !Task.isCancelled {
        do { try await Task.sleep(nanoseconds: 66_666_667) } catch { return }
        elapsed += 1.0 / 15
        if elapsed >= 60 { next(c) }
      }
    }
  }
  func next(_ c: Catalog) {
    movie = m.shuffle ? Int.random(in: 0..<c.films.count) : (movie + 1) % c.films.count
    elapsed = 0
  }
  var audio: some View {
    VStack(alignment: .leading, spacing: 12) {
      Button(m.t("Eigene MP3 abspielen", "Play local MP3")) {
        let panel = NSOpenPanel()
        panel.allowedContentTypes = [.mp3]
        if panel.runModal() == .OK, let url = panel.url, url.isFileURL {
          player?.stop()
          player = try? AVAudioPlayer(contentsOf: url)
          failed = player?.play() != true
        }
      }
      if player != nil {
        Button("Stop") {
          player?.stop()
          player = nil
        }
      }
      if failed { Text(m.t("Wiedergabe fehlgeschlagen", "Playback failed")) }
    }
  }
}
