package cn.edu.haust.campusassistant;

import org.junit.Test;

import java.util.Arrays;

import static org.junit.Assert.assertEquals;

public class LiveCourseTimingTest {
    private static final long MINUTE = 60_000L;
    private final LiveCourseController.Session session = new LiveCourseController.Session(
            "课程", "教室", "", 0, 10 * MINUTE, 100 * MINUTE, "test", false,
            Arrays.asList(new LiveCourseController.Segment(10 * MINUTE, 50 * MINUTE),
                    new LiveCourseController.Segment(60 * MINUTE, 100 * MINUTE)));

    @Test public void wakeRecomputesFromWallClockAcrossBreak() {
        assertEquals("40分钟", LiveCourseController.liveDisplay(session, 10 * MINUTE, "countdown").shortChip);
        assertEquals("课间休息 · 还有 10 分钟上课",
                LiveCourseController.liveDisplay(session, 50 * MINUTE, "countdown").statusLine);
        LiveCourseController.LiveDisplay afterSleep =
                LiveCourseController.liveDisplay(session, 98 * MINUTE, "countdown");
        assertEquals("上课中 · 还有 2 分钟下课", afterSleep.statusLine);
        assertEquals("2分钟", afterSleep.shortChip);
        assertEquals(95, afterSleep.progressPercent);
    }

    @Test public void lastTickStopsAtEndEvenForSubsecondRemainder() {
        assertEquals(250L, LiveCourseController.nextRefreshDelayMs(session, session.endAt - 250));
        assertEquals(-1L, LiveCourseController.nextRefreshDelayMs(session, session.endAt));
        assertEquals(LiveCourseController.Phase.FINISHED,
                LiveCourseController.phaseAt(session, session.endAt + 40 * MINUTE));
    }
}
