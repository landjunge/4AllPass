import Foundation

@main struct CampaignTests {
  static func main() throws {
    let video = VideoClock()
    precondition(!video.rewound(to: 0) && !video.rewound(to: 950))
    precondition(video.rewound(to: 0) && !video.rewound(to: 0))
    let url = URL(fileURLWithPath: CommandLine.arguments[1])
    let valid = try Package(url: url, side: "links")
    precondition(valid.project.kampagne == "fixture" && valid.project.ebenen.first??.text == "Demo")
    guard (try? Package(url: url, side: "rechts")) == nil else { throw Package.Invalid.archive }
    print("PASS local Showbox ZIP, wrong panel rejected")
  }
}
