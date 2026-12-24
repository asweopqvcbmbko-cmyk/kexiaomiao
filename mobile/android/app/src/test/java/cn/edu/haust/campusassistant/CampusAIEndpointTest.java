package cn.edu.haust.campusassistant;

import org.junit.Test;
import static org.junit.Assert.*;

public class CampusAIEndpointTest {
    @Test public void onlyPublicAIEndpoints() {
        String path = "/v1/chat/completions";
        for (String blocked : new String[]{"https://cas.haust.edu.cn", "https://jwgl.haust.edu.cn",
                "https://passport2.chaoxing.com", "https://pay.17wanxiao.com", "http://example.org",
                "https://user@example.org", "https://localhost", "https://127.0.0.1"}) {
            assertThrows(IllegalArgumentException.class, () -> CampusAIPlugin.endpoint(blocked + path));
        }
        assertEquals("api.example.org", CampusAIPlugin.endpoint("https://api.example.org" + path).getHost());
    }
}
