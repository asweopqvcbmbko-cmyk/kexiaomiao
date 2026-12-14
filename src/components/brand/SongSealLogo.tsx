import type { FC } from 'react';

interface SongSealLogoProps {
  size?: number;
  className?: string;
}

/**
 * 纯矢量宋代山水印章 SVG Logo（朱文方印 + 远山层峦 + 云水微纹）
 */
export const SongSealLogo: FC<SongSealLogoProps> = ({ size = 40, className = '' }) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-label="河科汇宋代山水印章"
    >
      {/* 朱文外印框（微圆角仿石刻印边） */}
      <rect
        x="4"
        y="4"
        width="56"
        height="56"
        rx="12"
        fill="#C83E37"
      />
      <rect
        x="8.5"
        y="8.5"
        width="47"
        height="47"
        rx="8"
        stroke="#FDF6EC"
        strokeOpacity="0.92"
        strokeWidth="2"
      />
      {/* 宋画远山层峦剪影 */}
      <path
        d="M12 41C16.5 34 21 25.5 26 25.5C30 25.5 32.2 31.5 35.5 31.5C39 31.5 42.5 21.5 47 21.5C50 21.5 52 25.5 53 29V45.5C53 48 51 50 48.5 50H15.5C13 50 11 48 11 45.5V41H12Z"
        fill="#FDF6EC"
        fillOpacity="0.95"
      />
      {/* 洛水波纹留白 */}
      <path
        d="M14 43.5C19 41.5 24 41.5 29 43.5C34 45.5 39 45.5 44 43.5C47 42.3 49.5 42.2 51 42.7"
        stroke="#C83E37"
        strokeWidth="2.1"
        strokeLinecap="round"
      />
      <path
        d="M16 47.2C20.5 45.6 25 45.6 29.5 47.2C34 48.8 38.5 48.8 43 47.2C45.5 46.3 47.5 46.2 49 46.6"
        stroke="#C83E37"
        strokeWidth="1.7"
        strokeLinecap="round"
        strokeOpacity="0.85"
      />
      {/* 印顶旭日/明月印点 */}
      <circle cx="21" cy="18" r="3.4" fill="#FDF6EC" />
      {/* 右上角微篆印格 */}
      <rect
        x="38"
        y="13"
        width="10"
        height="7"
        rx="1.5"
        stroke="#FDF6EC"
        strokeWidth="1.4"
        strokeOpacity="0.85"
      />
      <path
        d="M40.5 16.5H45.5"
        stroke="#FDF6EC"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
    </svg>
  );
};
