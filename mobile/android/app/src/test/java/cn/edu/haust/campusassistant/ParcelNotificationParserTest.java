package cn.edu.haust.campusassistant;

import org.junit.Test;

import java.util.ArrayList;
import java.util.Arrays;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

public class ParcelNotificationParserTest {
    private static void check(String message, String... expected) {
        assertEquals(message, Arrays.asList(expected), new ArrayList<>(ParcelNotificationParser.codes(message)));
    }

    @Test public void exactPackageOnly() {
        assertEquals("cainiao", ParcelNotificationParser.source("com.cainiao.wireless"));
        assertEquals("taobao", ParcelNotificationParser.source("com.taobao.taobao"));
        assertNull(ParcelNotificationParser.source("com.taobao.taobao.fake"));
        assertNull(ParcelNotificationParser.source("cn.luoyangcampus.hekehui"));
        assertNull(ParcelNotificationParser.source("com.android.mms"));
    }

    @Test public void handlesRealisticFormsAndMultipleCodes() {
        check("菜鸟驿站｜包裹已到乾园商业街，取件码 12-3-4088、12-3-4089，请尽快领取", "12-3-4088", "12-3-4089");
        check("淘宝物流\n包裹已到站，请凭 8-2-3041 取件。", "8-2-3041");
        check("取件码：\n【８５２６３１】", "852631");
        check("包裹待取件\n已送到菜鸟驿站，A2-15-08", "A2-15-08");
        check("您的取件码为sf6829，取件码 SF6829", "SF6829");
        check("快递柜开柜码 008621", "008621");
        check("手机尾号1234，取件码 6—2—1095。电话 13800138000", "6-2-1095");
        check("取件码 1-2-3456，取件码 3-4-1234", "1-2-3456", "3-4-1234");
    }

    @Test public void rejectsLoginPaymentMarketingAndCollectedParcels() {
        check("淘宝登录验证码 381245，请勿泄露。");
        check("取件码 888888，支付验证码 123456");
        check("限时领取红包，凭 123456 领取");
        check("快递已取件，原取件码 8-2-3041");
        check("包裹已签收，取件码 852631");
        check("寄件码 826310");
        check("淘宝消息：通用优惠券 8-2-3041");
        check("菜鸟驿站待取件，请点击查看取件码，订单号 12-3-4088");
    }

    @Test public void rejectsTruncationDatesAndNumbersWithoutContext() {
        check("淘宝物流：尾号 8345，包裹已到站，点击查看取件码");
        check("取件码 123456789012345");
        check("取件码 13800138000");
        check("取件码 138-0013-8000");
        check("取件码 2026-12-25");
        check("取件码 1234****");
        check("取件码 12-3-40…");
        check("取件码 12-3-40...");
        check("取件码 1234-");
        check("取件码 13:30");
        check("取件码 1234.56 元");
        check("取件码 12-25");
        check("取件码查看详情，客服电话 95533");
    }

    @Test public void stationCluesAreFixedLabels() {
        assertEquals("乾园", ParcelNotificationParser.station("同学你好，包裹已到乾园商业街菜鸟驿站"));
        assertEquals("菁园11", ParcelNotificationParser.station("菁园11号楼快递点"));
        assertEquals("西苑北院", ParcelNotificationParser.station("西苑北院49号快递点"));
        assertEquals("", ParcelNotificationParser.station("请到校外自提点，联系收件人 13800138000"));
    }
}
