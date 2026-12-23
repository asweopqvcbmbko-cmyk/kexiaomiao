import Foundation

public enum CampusFood {
    public enum Category: String, Codable, CaseIterable, Identifiable, Sendable {
        case canteen, offcampus, delivery, drink, wishlist, diy, dessert, fitness, quirky

        public var id: Self { self }
        public var title: String {
            switch self {
            case .canteen: return "校内食堂"
            case .offcampus: return "校外美食"
            case .delivery: return "校园外卖"
            case .drink: return "奶茶饮品"
            case .wishlist: return "宝藏待探"
            case .diy: return "宿舍料理"
            case .dessert: return "冰品甜点"
            case .fitness: return "减脂轻食"
            case .quirky: return "猎奇榜单"
            }
        }
    }

    public struct Item: Codable, Identifiable, Sendable {
        public let id: String
        public let name: String
        public let category: Category
        public let area: String?
        public let campus: String?
        public let price: String?
        public let spicy: String?
        public let recommend: String?
        public let address: String?
        public let photos: [String]?
        public let menu: [String]?
        public let reviews: [String]?
        public let contributor: Contributor?
        public let localPhoto: Data?

        public init(name: String, category: Category, area: String, price: String, spicy: String,
                    recommend: String, address: String, menu: [String], localPhoto: Data?) {
            id = "private-" + UUID().uuidString
            self.name = name
            self.category = category
            self.area = area
            self.price = price
            self.spicy = spicy
            self.recommend = recommend
            self.address = address
            self.menu = menu
            self.localPhoto = localPhoto
            campus = nil
            photos = nil
            reviews = nil
            contributor = nil
        }

        public var photoURLs: [URL] {
            (photos ?? []).compactMap {
                let candidate = $0.hasPrefix("/api/") ? "https://charge.qianze.top" + $0 : $0
                guard let url = URL(string: candidate), url.scheme == "https", url.host != nil else { return nil }
                return url
            }
        }
    }

    public struct Contributor: Codable, Sendable {
        public let name: String?
        public let avatar: String?
    }

    public struct Catalog: Codable, Sendable {
        public let items: [Item]
    }

    public static let endpoint = URL(string: "https://charge.qianze.top/api/v1/food-catalog")!
    public static let submissionEndpoint = URL(string: "https://charge.qianze.top/api/v1/food-submissions")!
    public static let bundled: [Item] = {
        guard let url = Bundle.module.url(forResource: "food-catalog", withExtension: "json"),
              let data = try? Data(contentsOf: url),
              let catalog = try? JSONDecoder().decode(Catalog.self, from: data) else { return [] }
        return catalog.items
    }()

    public static func merged(remote: [Item]) -> [Item] {
        var seen = Set<String>()
        return (remote + bundled).filter { item in
            !item.id.isEmpty && !item.name.isEmpty && seen.insert(item.id).inserted
        }
    }
}
