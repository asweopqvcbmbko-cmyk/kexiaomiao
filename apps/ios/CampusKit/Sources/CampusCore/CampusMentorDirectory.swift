import Foundation

public struct CampusMentorDirectory: Decodable, Sendable {
    public struct College: Decodable, Identifiable, Sendable {
        public let id: String
        public let name: String
        public let listUrl: URL
        public let shortName: String?
    }

    public struct Mentor: Decodable, Identifiable, Sendable {
        public let id: String
        public let name: String
        public let collegeId: String
        public let collegeName: String
        public let title: String
        public let degreeType: String
        public let directions: [String]
        public let email: String
        public let homepageUrl: String
    }

    public let updatedAt: String?
    public let colleges: [College]
    public let mentors: [Mentor]

    public static func load() throws -> Self {
        guard let url = Bundle.module.url(forResource: "mentors", withExtension: "json") else {
            throw CocoaError(.fileNoSuchFile)
        }
        return try JSONDecoder().decode(Self.self, from: Data(contentsOf: url))
    }
}
