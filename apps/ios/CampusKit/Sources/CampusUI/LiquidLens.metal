#include <metal_stdlib>
#include <SwiftUI/SwiftUI.h>
using namespace metal;

[[stitchable]] half4 campusLiquidLens(float2 position, SwiftUI::Layer layer, float2 center,
                                     float2 halfSize, float strength, float dark) {
    half4 original = layer.sample(position);
    if (strength <= 0.001 || min(halfSize.x, halfSize.y) < 1.0) return original;

    float2 point = position - center;
    float radius = min(halfSize.x, halfSize.y);
    float2 base = max(halfSize - radius, float2(0.0));
    float2 nearest = clamp(point, -base, base);
    float2 radial = point - nearest;
    float radialLength = length(radial);
    float distanceInside = radius - radialLength;
    if (distanceInside <= -0.75) return original;
    float cover = smoothstep(-0.75, 0.8, distanceInside) * strength;

    float2 normal = radial / max(0.01, radialLength);
    float bevel = 1.0 - smoothstep(0.0, max(5.0, radius * 0.75), distanceInside);
    float bend = bevel * bevel * min(17.0, radius * 0.9);
    float2 uv = center + point * (1.0 - 0.14 * strength) - normal * bend * strength;
    half4 refracted = layer.sample(uv);
    float2 aberration = normal * (1.6 * bevel * strength);
    refracted.r = layer.sample(uv + aberration).r;
    refracted.b = layer.sample(uv - aberration).b;

    half3 mist = mix(half3(0.88h, 0.90h, 0.96h), half3(0.25h, 0.27h, 0.37h), half(dark));
    half3 color = mix(refracted.rgb, mist * refracted.a, 0.16h);
    float rim = exp(-max(0.0, distanceInside) / 1.55);
    float reflection = clamp(dot(normal, normalize(float2(-0.44, 0.90))), 0.0, 1.0);
    float silver = rim * (0.12 + 0.53 * pow(reflection, 0.8));
    color = mix(color, half3(refracted.a), half(silver));
    return mix(original, half4(color, refracted.a), half(cover));
}
