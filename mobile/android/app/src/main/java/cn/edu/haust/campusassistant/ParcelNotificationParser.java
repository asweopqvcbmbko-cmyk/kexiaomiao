package cn.edu.haust.campusassistant;

import java.text.Normalizer;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/** 只接受来源可信、有明确取件语义的号码。返回值中不包含通知原文。 */
final class ParcelNotificationParser {
    private ParcelNotificationParser() {}

    static String source(String packageName) {
        if ("com.cainiao.wireless".equals(packageName)) return "cainiao";
        if ("com.taobao.taobao".equals(packageName)) return "taobao";
        return null;
    }

    private static final Pattern EXCLUDED = Pattern.compile(
            "验证码|校验码|动态码|登录|支付|密码|退款|退款码|寄件码|寄件凭证|退货码|优惠券|红包|口令|已取走|已取件|已领取|取件成功|已签收|已失效|已过期|已取消|已出库");
    private static final String TOKEN =
            "(?:[A-Z0-9]{1,4}(?:-[A-Z0-9]{1,6}){1,3}|[A-Z]{0,3}[0-9]{4,8}[A-Z]?)"
            + "(?![A-Z0-9*#•…-]|\\.{2}|[.:/]\\d|\\s+\\d{1,3}(?!\\d)|[年月日时分点元])";
    private static final Pattern LABELED = Pattern.compile(
            "(?:取件码|取货码|提货码|取件凭证|快递码|开柜码|开箱码|自提码|取包裹码|包裹码)"
            + "[\\s为是分别:【\\[（(「]*(" + TOKEN + "(?:[、,\\s/]+" + TOKEN + "){0,9})");
    private static final Pattern WITH_CODE = Pattern.compile(
            "(?:请)?凭(?:此码|码)?\\s*[:【\\[]?\\s*(" + TOKEN + ")\\s*[】\\]]?\\s*(?:到[^，,。]{1,24})?(?:取件|取货|领取包裹|开柜|提货)");
    private static final Pattern SHELF = Pattern.compile(
            "(?<![A-Z0-9*-])([A-Z]{0,2}\\d{1,3}-\\d{1,3}-\\d{2,5})(?![A-Z0-9*…-]|\\.{2})");

    static Set<String> codes(String message) {
        Set<String> out = new LinkedHashSet<>();
        if (message == null || message.length() > 4096) return out;
        String text = Normalizer.normalize(message, Normalizer.Form.NFKC).toUpperCase(Locale.ROOT)
                .replaceAll("[–—−_]", "-").replaceAll("[ \\t]*-[ \\t]*", "-");
        if (EXCLUDED.matcher(text).find()) return out;
        Matcher labeled = LABELED.matcher(text);
        while (labeled.find() && out.size() < 10) {
            for (String token : labeled.group(1).split("[、,\\s/]+")) add(out, token);
        }
        Matcher withCode = WITH_CODE.matcher(text);
        while (withCode.find()) add(out, withCode.group(1));
        if (out.isEmpty() && (text.contains("取件") || text.contains("待领取"))
                && (text.contains("驿站") || text.contains("快递柜"))
                && !text.matches("(?s).*(?:运单|订单|尾号|电话|联系|单号|点击查看|\\*).*")) {
            Matcher shelf = SHELF.matcher(text);
            while (shelf.find()) add(out, shelf.group(1));
        }
        return out;
    }

    private static void add(Set<String> out, String code) {
        if (out.size() >= 10 || code.length() < 4 || code.length() > 16 || !code.matches(".*\\d.*")) return;
        String digits = code.replace("-", "");
        if (digits.matches("\\d{9,}") || code.matches("20\\d\\d-\\d{1,2}-\\d{1,2}")
                || code.matches("(?:0?[1-9]|1[0-2])-(?:0?[1-9]|[12]\\d|3[01])")
                || code.matches("95\\d{3,4}") || code.contains("XX")) return;
        out.add(code);
    }

    /** 仅返回取件码中心能在校内地图定位的固定地标，无法确定时不猜地址。 */
    static String station(String text) {
        if (text.contains("西苑")) {
            if (text.contains("南门") || text.contains("体育馆")) return "西苑南门";
            if (text.contains("东北角") || text.contains("网球场")) return "西苑东北角";
            if (text.contains("西侧") || text.contains("10号")) return "西苑西侧";
            if (text.contains("49号") || text.contains("北院")) return "西苑北院";
            return "西苑";
        }
        if (text.contains("嘉园")) return "嘉园";
        if (text.contains("菁园11") || text.contains("菁11")) return "菁园11";
        if (text.contains("菁园6") || text.contains("菁6")) return "菁园6";
        if (text.contains("乾园") || text.contains("乾元")) {
            return text.contains("小木屋") ? "乾园小木屋" : "乾园";
        }
        return text.contains("开元") ? "开元" : "";
    }
}
