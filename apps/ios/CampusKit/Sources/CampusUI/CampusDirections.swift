import SwiftUI
import CampusCore

enum CampusDirections: CaseIterable, Hashable {
    case amap, baidu

    var title: String { self == .amap ? "高德导航" : "百度导航" }
    var walkingTitle: String { self == .amap ? "高德步行导航" : "百度步行导航" }

    func open(name: String, campus: String, coordinate: CampusCoordinate?, using openURL: OpenURLAction,
              onFailure: @escaping () -> Void) {
        let qualified = "河南科技大学（\(campus == "xiyuan" ? "西苑校区" : "开元校区")）\(name)"
        let urls = links(name: qualified, coordinate: coordinate)
        guard let web = urls.web else { onFailure(); return }
        guard let app = urls.app else {
            openURL(web) { accepted in if !accepted { onFailure() } }
            return
        }
        openURL(app) { accepted in
            if !accepted { openURL(web) { opened in if !opened { onFailure() } } }
        }
    }

    private func links(name: String, coordinate: CampusCoordinate?) -> (app: URL?, web: URL?) {
        switch self {
        case .amap:
            let search = url("https://uri.amap.com/search", ["keyword": name, "city": "410300", "callnative": "1"])
            guard let coordinate else { return (nil, search) }
            let app = url("iosamap://path", [
                "sourceApplication": "kexiaomiao", "dlat": String(coordinate.lat),
                "dlon": String(coordinate.lng), "dname": name, "dev": "1", "t": "2"
            ])
            // The app accepts WGS-84 with dev=1. Web route parameters use GCJ-02.
            let gcj = gcj02(near: coordinate)
            let web = url("https://uri.amap.com/navigation", [
                "to": "\(gcj.lng),\(gcj.lat),\(name)", "mode": "walk", "src": "kexiaomiao", "callnative": "1"
            ])
            return (app, web ?? search)
        case .baidu:
            guard let coordinate else {
                let app = url("baidumap://map/place/search", ["query": name, "region": "洛阳市", "src": "ios.haust.kexiaomiao"])
                var web = URLComponents(string: "https://map.baidu.com")!
                web.path = "/search/\(name)/"
                return (app, web.url)
            }
            let params = [
                "origin": "我的位置", "destination": "latlng:\(coordinate.lat),\(coordinate.lng)|name:\(name)",
                "coord_type": "wgs84", "mode": "walking", "region": "洛阳市"
            ]
            let app = url("baidumap://map/direction", params.merging(["src": "ios.haust.kexiaomiao"]) { _, new in new })
            let web = url("https://api.map.baidu.com/direction", params.merging([
                "output": "html", "src": "webapp.haust.kexiaomiao"
            ]) { _, new in new })
            return (app, web)
        }
    }

    private func gcj02(near wgs: CampusCoordinate) -> CampusCoordinate {
        var estimate = wgs
        for _ in 0..<2 {
            guard let inverse = ChargeRules.gcj02ToWgs84(lng: estimate.lng, lat: estimate.lat) else { break }
            estimate = (estimate.lng + wgs.lng - inverse.lng, estimate.lat + wgs.lat - inverse.lat)
        }
        return estimate
    }

    private func url(_ base: String, _ parameters: [String: String]) -> URL? {
        var components = URLComponents(string: base)
        components?.queryItems = parameters.keys.sorted().map { URLQueryItem(name: $0, value: parameters[$0]) }
        return components?.url
    }
}
