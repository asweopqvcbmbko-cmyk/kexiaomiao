import Testing
@testable import CampusCore

@Test("Location uses the matching map and bounds nearby readings by their stated accuracy")
func campusLocationAtMapBoundary() {
    let kaiyuan = CampusMapData.map(for: "kaiyuan")
    let xiyuan = CampusMapData.map(for: "xiyuan")
    #expect(CampusMapData.campus(forLocation: kaiyuan.center, accuracy: 10) == "kaiyuan")
    #expect(CampusMapData.campus(forLocation: xiyuan.center, accuracy: 10) == "xiyuan")
    let justOutside = (lng: xiyuan.bounds.maxLng + 0.0003, lat: xiyuan.center.lat)
    #expect(CampusMapData.campus(forLocation: justOutside, accuracy: 40) == "xiyuan")
    #expect(CampusMapData.campus(forLocation: justOutside, accuracy: 10) == nil)
    let outside = (lng: xiyuan.bounds.maxLng + 0.002, lat: xiyuan.center.lat)
    #expect(CampusMapData.campus(forLocation: outside, accuracy: 120) == nil)
    #expect(CampusMapData.campus(forLocation: xiyuan.center, accuracy: 1200) == nil)
}

@Test("The bundled mentor directory has valid college references and unique IDs")
func bundledMentorDirectory() throws {
    let directory = try CampusMentorDirectory.load()
    let colleges = Set(directory.colleges.map(\.id))
    #expect(directory.colleges.count == 21)
    #expect(directory.mentors.count == 1181)
    #expect(Set(directory.mentors.map(\.id)).count == directory.mentors.count)
    #expect(directory.mentors.allSatisfy { colleges.contains($0.collegeId) })
}
