import React from "react";
import yunhuiLogoUrl from "../assets/yunhui-logo.svg";

export function YunhuiCrest({ size = 44, light = false }) {
  const pad = Math.max(4, Math.round(size * 0.1));
  return (
    <span
      style={{
        display: "inline-flex",
        alignItems: "center",
        justifyContent: "center",
        width: size,
        height: size,
        padding: pad,
        borderRadius: Math.round(size * 0.28),
        background: light ? "rgba(255, 255, 255, 0.96)" : "#FFFFFF",
        boxShadow: light
          ? "0 6px 18px rgba(4, 126, 191, 0.16), 0 0 0 1.5px rgba(255, 255, 255, 0.92)"
          : "0 4px 12px rgba(4, 126, 191, 0.12), 0 0 0 1px rgba(4, 126, 191, 0.14)",
        flexShrink: 0
      }}
      aria-label="杭州市余杭区云会小学校徽"
    >
      <img
        src={yunhuiLogoUrl}
        alt="杭州市余杭区云会小学校徽"
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          display: "block"
        }}
      />
    </span>
  );
}

/**
 * Brand lockup for the Login card header using the official yunhui-logo.svg
 * paired with YHPS VI colors (#047EBF Deep Sea Blue, #89D2F2 Sky Blue, #F8B532 Growth Orange).
 */
export function YunmeiStoryWordmark() {
  return (
    <div
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 13
      }}
      aria-label="云美故事 YUNMEI STORY"
    >
      <YunhuiCrest size={50} />
      <div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, lineHeight: 1.2 }}>
          <span
            className="yh-serif"
            style={{
              fontSize: 22,
              fontWeight: 700,
              letterSpacing: "0.14em",
              color: "#047EBF"
            }}
          >
            云美故事
          </span>
          <span
            style={{
              display: "inline-flex",
              alignItems: "center",
              justifyContent: "center",
              width: 20,
              height: 20,
              borderRadius: 6,
              background: "#F8B532",
              color: "#FFFFFF",
              fontSize: 11,
              fontWeight: 700,
              boxShadow: "0 2px 6px rgba(248, 181, 50, 0.35)"
            }}
          >
            声
          </span>
        </div>
        <div
          style={{
            marginTop: 4,
            fontSize: 10.5,
            fontWeight: 600,
            letterSpacing: "0.2em",
            color: "#3A97C9"
          }}
        >
          YUNMEI STORY · AI
        </div>
      </div>
    </div>
  );
}

/**
 * Playful, sunlit picture-book SVG storytelling illustration for the Login hero
 * crafted with YHPS official VI standard colors:
 * - 云会深海蓝 #047EBF
 * - 云会天际蓝 #89D2F2
 * - 云会成长橙 #F8B532
 */
export function StoryHeroIllustration() {
  return (
    <svg
      viewBox="0 0 380 230"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: "100%", maxWidth: 380, height: "auto", display: "block", margin: "0 auto" }}
      aria-label="云美故事童趣插画"
    >
      {/* Warm sunlit soft halo */}
      <circle cx="190" cy="116" r="96" fill="url(#yhSunHalo)" />

      {/* Sky-blue & Growth-orange soundwave arcs */}
      <path
        className="yh-svg-pulse"
        d="M110 108C110 63.8 145.8 28 190 28C234.2 28 270 63.8 270 108"
        stroke="#89D2F2"
        strokeWidth="2.6"
        strokeDasharray="6 7"
        strokeLinecap="round"
        opacity="0.88"
      />
      <path
        className="yh-svg-pulse"
        d="M132 108C132 76 158 50 190 50C222 50 248 76 248 108"
        stroke="#F8B532"
        strokeWidth="2.4"
        strokeDasharray="4 6"
        strokeLinecap="round"
        opacity="0.78"
      />

      {/* Cheerful smiling sun in YHPS Growth Orange (#F8B532) */}
      <g className="yh-svg-float-slow">
        <circle cx="58" cy="48" r="18" fill="#F8B532" stroke="#E59C18" strokeWidth="1.8" />
        <g stroke="#F8B532" strokeWidth="2.4" strokeLinecap="round">
          <line x1="58" y1="21" x2="58" y2="25.5" />
          <line x1="58" y1="70.5" x2="58" y2="75" />
          <line x1="31" y1="48" x2="35.5" y2="48" />
          <line x1="80.5" y1="48" x2="85" y2="48" />
          <line x1="39" y1="29" x2="42.2" y2="32.2" />
          <line x1="73.8" y1="63.8" x2="77" y2="67" />
          <line x1="77" y1="29" x2="73.8" y2="32.2" />
          <line x1="42.2" y1="63.8" x2="39" y2="67" />
        </g>
        {/* Cute sun face */}
        <circle cx="52.5" cy="46.5" r="1.7" fill="#7C4A05" />
        <circle cx="63.5" cy="46.5" r="1.7" fill="#7C4A05" />
        <path d="M54.5 52C56.2 54.2 59.8 54.2 61.5 52" stroke="#7C4A05" strokeWidth="1.7" strokeLinecap="round" />
        <circle cx="49" cy="50.5" r="2.2" fill="#FFF3D6" opacity="0.75" />
        <circle cx="67" cy="50.5" r="2.2" fill="#FFF3D6" opacity="0.75" />
      </g>

      {/* Fluffy white clouds edged with YHPS Sky Blue (#89D2F2) + cute cartoon faces */}
      <g className="yh-svg-float">
        <path
          d="M28 112C28 106.5 32.5 102 38 102C40.2 102 42.3 102.7 44 104C46 99.6 50.4 96.5 55.6 96.5C62.5 96.5 68.1 102 68.3 108.9C72 109.7 74.6 112.9 74.6 116.7C74.6 121 71.1 124.5 66.8 124.5H36.6C31.8 124.5 28 120.7 28 115.9V112Z"
          fill="#FFFFFF"
          stroke="#89D2F2"
          strokeWidth="2"
        />
        <circle cx="47" cy="113" r="1.4" fill="#047EBF" />
        <circle cx="56" cy="113" r="1.4" fill="#047EBF" />
        <path d="M49.5 116C50.7 117.4 52.3 117.4 53.5 116" stroke="#047EBF" strokeWidth="1.4" strokeLinecap="round" />
        <circle cx="43.5" cy="115.5" r="1.8" fill="#F8B532" opacity="0.55" />
        <circle cx="59.5" cy="115.5" r="1.8" fill="#F8B532" opacity="0.55" />
      </g>
      <g className="yh-svg-float-slow">
        <path
          d="M294 74C294 69 298 65 303 65C305 65 306.8 65.6 308.3 66.7C310.1 63 313.9 60.5 318.3 60.5C324.4 60.5 329.3 65.3 329.5 71.3C332.6 72 335 74.8 335 78.1C335 81.9 331.9 85 328.1 85H301.8C297.5 85 294 81.5 294 77.2V74Z"
          fill="#FFFFFF"
          stroke="#89D2F2"
          strokeWidth="2"
        />
        <circle cx="310.5" cy="74.5" r="1.3" fill="#047EBF" />
        <circle cx="318.5" cy="74.5" r="1.3" fill="#047EBF" />
        <path d="M312.8 77.2C313.8 78.4 315.2 78.4 316.2 77.2" stroke="#047EBF" strokeWidth="1.3" strokeLinecap="round" />
      </g>

      {/* Paper airplane flying with dashed trail */}
      <g className="yh-svg-float">
        <path
          d="M266 56C276 50 284 44 294 38"
          stroke="#89D2F2"
          strokeWidth="1.8"
          strokeDasharray="3 4"
          strokeLinecap="round"
        />
        <path
          d="M296 36L318 28L307 48L302 41L296 36Z"
          fill="#FFFFFF"
          stroke="#047EBF"
          strokeWidth="1.7"
          strokeLinejoin="round"
        />
        <path d="M318 28L302 41" stroke="#047EBF" strokeWidth="1.5" strokeLinecap="round" />
      </g>

      {/* Floating musical notes in VI colors */}
      <g className="yh-svg-float">
        <path d="M107 66V82" stroke="#F8B532" strokeWidth="2.4" strokeLinecap="round" />
        <path d="M107 66C112 65 116 67 117 70" stroke="#F8B532" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="103.5" cy="83" rx="4.5" ry="3.2" transform="rotate(-18 103.5 83)" fill="#F8B532" />
      </g>
      <g className="yh-svg-float-slow">
        <path d="M274 96V111M285 93V108M274 96L285 93" stroke="#047EBF" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="270.8" cy="112" rx="4" ry="2.8" transform="rotate(-16 270.8 112)" fill="#047EBF" />
        <ellipse cx="281.8" cy="109" rx="4" ry="2.8" transform="rotate(-16 281.8 109)" fill="#047EBF" />
      </g>

      {/* Twinkling storybook stars */}
      <path d="M132 34L134.4 40.6L141 43L134.4 45.4L132 52L129.6 45.4L123 43L129.6 40.6L132 34Z" fill="#F8B532" />
      <path d="M248 34L249.8 38.8L254.6 40.6L249.8 42.4L248 47.2L246.2 42.4L241.4 40.6L246.2 38.8L248 34Z" fill="#047EBF" opacity="0.82" />
      <circle cx="96" cy="128" r="3.4" fill="#F8B532" />
      <circle cx="290" cy="126" r="3.4" fill="#89D2F2" />
      <circle cx="256" cy="136" r="2.6" fill="#F8B532" opacity="0.85" />

      {/* Equalizer bars in VI trio */}
      <g strokeWidth="3.2" strokeLinecap="round">
        <line x1="138" y1="96" x2="138" y2="110" stroke="#89D2F2" />
        <line x1="149" y1="88" x2="149" y2="118" stroke="#F8B532" />
        <line x1="160" y1="94" x2="160" y2="112" stroke="#047EBF" />
        <line x1="220" y1="94" x2="220" y2="112" stroke="#047EBF" />
        <line x1="231" y1="88" x2="231" y2="118" stroke="#F8B532" />
        <line x1="242" y1="96" x2="242" y2="110" stroke="#89D2F2" />
      </g>

      {/* Playful rounded kids' storytelling microphone */}
      <rect x="175" y="66" width="30" height="48" rx="15" fill="url(#yhKidsMic)" stroke="#047EBF" strokeWidth="2" />
      <line x1="182" y1="79" x2="198" y2="79" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.95" />
      <line x1="182" y1="87" x2="198" y2="87" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.95" />
      <line x1="182" y1="95" x2="198" y2="95" stroke="#FFFFFF" strokeWidth="2" strokeLinecap="round" opacity="0.95" />
      {/* Growth-orange collar & stand */}
      <path d="M167 99C167 111.7 177.3 122 190 122C202.7 122 213 111.7 213 99" stroke="#F8B532" strokeWidth="3" strokeLinecap="round" />
      <line x1="190" y1="122" x2="190" y2="142" stroke="#F8B532" strokeWidth="3" strokeLinecap="round" />

      {/* Open colorful picture storybook */}
      <path
        d="M78 175C118 160 156 162 190 179C224 162 262 160 302 175L294 191C258 178 222 180 190 195C158 180 122 178 86 191L78 175Z"
        fill="#047EBF"
        stroke="#03659B"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M92 140C126 130 162 134 190 152V186C160 170 124 166 88 176L92 140Z"
        fill="url(#yhPageLeft)"
        stroke="#89D2F2"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path
        d="M288 140C254 130 218 134 190 152V186C220 170 256 166 292 176L288 140Z"
        fill="url(#yhPageRight)"
        stroke="#89D2F2"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <path d="M110 151C132 146 152 149 172 159" stroke="#5EB6E3" strokeWidth="2" strokeLinecap="round" />
      <path d="M108 161C130 156 150 159 170 169" stroke="#9AD7F4" strokeWidth="2" strokeLinecap="round" />
      <path d="M270 151C248 146 228 149 208 159" stroke="#5EB6E3" strokeWidth="2" strokeLinecap="round" />
      <path d="M272 161C250 156 230 159 210 169" stroke="#9AD7F4" strokeWidth="2" strokeLinecap="round" />

      {/* Growth-orange bookmark ribbon */}
      <path d="M185 186L185 212L190 206L195 212V186Z" fill="#F8B532" />

      {/* Little sprouts echoing "满园故事，自由生长" */}
      <g>
        <path d="M72 192C72 184 76 179 81 177" stroke="#047EBF" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="67" cy="182" rx="5" ry="3" transform="rotate(-25 67 182)" fill="#89D2F2" />
        <ellipse cx="77" cy="178" rx="4.5" ry="2.8" transform="rotate(20 77 178)" fill="#F8B532" />
      </g>
      <g>
        <path d="M308 192C308 184 304 179 299 177" stroke="#047EBF" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="313" cy="182" rx="5" ry="3" transform="rotate(25 313 182)" fill="#89D2F2" />
        <ellipse cx="303" cy="178" rx="4.5" ry="2.8" transform="rotate(-20 303 178)" fill="#F8B532" />
      </g>

      <defs>
        <radialGradient id="yhSunHalo" cx="0" cy="0" r="1" gradientUnits="userSpaceOnUse" gradientTransform="translate(190 116) rotate(90) scale(96)">
          <stop stopColor="#FFF4D4" stopOpacity="0.92" />
          <stop offset="0.65" stopColor="#89D2F2" stopOpacity="0.28" />
          <stop offset="1" stopColor="#89D2F2" stopOpacity="0" />
        </radialGradient>
        <linearGradient id="yhKidsMic" x1="175" y1="66" x2="205" y2="114" gradientUnits="userSpaceOnUse">
          <stop stopColor="#89D2F2" />
          <stop offset="1" stopColor="#047EBF" />
        </linearGradient>
        <linearGradient id="yhPageLeft" x1="88" y1="136" x2="190" y2="186" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#FFF9EC" />
        </linearGradient>
        <linearGradient id="yhPageRight" x1="292" y1="136" x2="190" y2="186" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" />
          <stop offset="1" stopColor="#FFF5E0" />
        </linearGradient>
      </defs>
    </svg>
  );
}

export function StoryBadgeIcon({ type = "book" }) {
  if (type === "wave") {
    return (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <line x1="3" y1="8" x2="3" y2="12" stroke="#F8B532" strokeWidth="1.9" strokeLinecap="round" />
        <line x1="7.5" y1="5" x2="7.5" y2="15" stroke="#047EBF" strokeWidth="1.9" strokeLinecap="round" />
        <line x1="12" y1="3" x2="12" y2="17" stroke="#89D2F2" strokeWidth="1.9" strokeLinecap="round" />
        <line x1="16.5" y1="7" x2="16.5" y2="13" stroke="#F8B532" strokeWidth="1.9" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === "seal") {
    return (
      <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
        <rect x="2.5" y="2.5" width="15" height="15" rx="4" stroke="#F8B532" strokeWidth="1.6" />
        <path d="M6.5 10H13.5M10 6.5V13.5" stroke="#047EBF" strokeWidth="1.6" strokeLinecap="round" />
      </svg>
    );
  }
  return (
    <svg width="16" height="16" viewBox="0 0 20 20" fill="none" aria-hidden="true">
      <path
        d="M2.5 5.5C5 4.2 7.8 4.4 10 6C12.2 4.4 15 4.2 17.5 5.5V15C15 13.8 12.2 14 10 15.5C7.8 14 5 13.8 2.5 15V5.5Z"
        fill="rgba(137,210,242,0.28)"
        stroke="#047EBF"
        strokeWidth="1.6"
        strokeLinejoin="round"
      />
      <line x1="10" y1="6" x2="10" y2="15.5" stroke="#F8B532" strokeWidth="1.6" />
    </svg>
  );
}

export function CloudWaveBackdrop() {
  return (
    <svg
      viewBox="0 0 800 180"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: "100%",
        height: 150,
        opacity: 0.78,
        pointerEvents: "none"
      }}
      preserveAspectRatio="none"
    >
      <path
        d="M0 118C105 78 205 136 330 100C455 64 560 132 685 88C740 68 776 80 800 74V180H0V118Z"
        fill="url(#yhPastelHill1)"
      />
      <path
        d="M0 144C140 112 250 162 395 128C540 94 645 154 800 114V180H0V144Z"
        fill="url(#yhPastelHill2)"
      />
      <defs>
        <linearGradient id="yhPastelHill1" x1="0" y1="70" x2="800" y2="180" gradientUnits="userSpaceOnUse">
          <stop stopColor="#89D2F2" stopOpacity="0.55" />
          <stop offset="0.6" stopColor="#CBEBFB" stopOpacity="0.48" />
          <stop offset="1" stopColor="#F8B532" stopOpacity="0.28" />
        </linearGradient>
        <linearGradient id="yhPastelHill2" x1="0" y1="100" x2="800" y2="180" gradientUnits="userSpaceOnUse">
          <stop stopColor="#FFFFFF" stopOpacity="0.88" />
          <stop offset="1" stopColor="#E4F5FD" stopOpacity="0.78" />
        </linearGradient>
      </defs>
    </svg>
  );
}

/**
 * Adorable cartoon storybook banner crafted specifically for mobile screens:
 * Features a plump smiling "小云朵" cartoon mascot holding a golden microphone above an open storybook,
 * chubby smiling sun, puffy clouds, bouncing musical notes, and thick friendly cartoon outlines.
 * Strictly uses YHPS VI colors: #047EBF (Deep Sea Blue), #89D2F2 (Sky Blue), #F8B532 (Growth Orange).
 */
export function MobileStoryScene() {
  return (
    <svg
      viewBox="0 0 360 124"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{ width: "100%", maxWidth: 360, height: "auto", display: "block", margin: "0 auto" }}
      aria-label="云美故事小云朵卡通插画"
    >
      {/* Pastel rainbow arch behind mascot */}
      <path d="M72 104C72 48 120 12 180 12C240 12 288 48 288 104" stroke="#89D2F2" strokeWidth="10" strokeLinecap="round" opacity="0.45" />
      <path d="M88 104C88 57 129 26 180 26C231 26 272 57 272 104" stroke="#F8B532" strokeWidth="8" strokeLinecap="round" opacity="0.35" />
      <path d="M104 104C104 66 138 40 180 40C222 40 256 66 256 104" stroke="#FFFFFF" strokeWidth="7" strokeLinecap="round" opacity="0.7" />

      {/* Chubby cartoon sun (left) */}
      <g className="yh-svg-float-slow">
        <g stroke="#F8B532" strokeWidth="3.2" strokeLinecap="round">
          <line x1="42" y1="11" x2="42" y2="16" />
          <line x1="42" y1="54" x2="42" y2="59" />
          <line x1="18" y1="35" x2="23" y2="35" />
          <line x1="61" y1="35" x2="66" y2="35" />
          <line x1="25" y1="18" x2="28.5" y2="21.5" />
          <line x1="55.5" y1="48.5" x2="59" y2="52" />
          <line x1="59" y1="18" x2="55.5" y2="21.5" />
          <line x1="28.5" y1="48.5" x2="25" y2="52" />
        </g>
        <circle cx="42" cy="35" r="16" fill="#F8B532" stroke="#047EBF" strokeWidth="2.4" />
        {/* Glossy highlight on sun */}
        <path d="M33 27C35 24.5 38.5 23.5 41.5 24" stroke="#FFFFFF" strokeWidth="2.4" strokeLinecap="round" opacity="0.85" />
        {/* Big happy cartoon eyes & smile */}
        <circle cx="36.5" cy="34.5" r="2.1" fill="#045E91" />
        <circle cx="47.5" cy="34.5" r="2.1" fill="#045E91" />
        <circle cx="35.8" cy="33.8" r="0.7" fill="#FFFFFF" />
        <circle cx="46.8" cy="33.8" r="0.7" fill="#FFFFFF" />
        <path d="M38.5 39.5C40.3 42 43.7 42 45.5 39.5" stroke="#045E91" strokeWidth="2" strokeLinecap="round" />
        <ellipse cx="32.5" cy="38" rx="2.6" ry="1.6" fill="#FFF3D4" opacity="0.8" />
        <ellipse cx="51.5" cy="38" rx="2.6" ry="1.6" fill="#FFF3D4" opacity="0.8" />
      </g>

      {/* Bouncing cartoon musical notes & chunky stars */}
      <g className="yh-svg-float">
        <path d="M92 34V50" stroke="#F8B532" strokeWidth="3" strokeLinecap="round" />
        <path d="M92 34C97 32.5 101 35 102 38.5" stroke="#F8B532" strokeWidth="3" strokeLinecap="round" />
        <ellipse cx="88" cy="51.5" rx="5.2" ry="3.8" transform="rotate(-16 88 51.5)" fill="#F8B532" stroke="#047EBF" strokeWidth="1.8" />
      </g>
      <g className="yh-svg-float-slow">
        <path d="M266 32V48M278 29V45M266 32L278 29" stroke="#047EBF" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        <ellipse cx="262.5" cy="49.5" rx="4.6" ry="3.4" transform="rotate(-16 262.5 49.5)" fill="#89D2F2" stroke="#047EBF" strokeWidth="1.8" />
        <ellipse cx="274.5" cy="46.5" rx="4.6" ry="3.4" transform="rotate(-16 274.5 46.5)" fill="#F8B532" stroke="#047EBF" strokeWidth="1.8" />
      </g>
      {/* Paper airplane right */}
      <g className="yh-svg-float">
        <path d="M292 40C301 35 309 30 318 25" stroke="#047EBF" strokeWidth="1.8" strokeDasharray="3 4" strokeLinecap="round" opacity="0.55" />
        <path d="M318 22L340 16L329 36L323.5 29L318 22Z" fill="#FFFFFF" stroke="#047EBF" strokeWidth="2.2" strokeLinejoin="round" />
        <path d="M340 16L323.5 29" stroke="#F8B532" strokeWidth="2" strokeLinecap="round" />
      </g>
      {/* Twinkling cartoon stars */}
      <path d="M114 14L116.5 20.5L123 23L116.5 25.5L114 32L111.5 25.5L105 23L111.5 20.5L114 14Z" fill="#F8B532" stroke="#047EBF" strokeWidth="1.4" strokeLinejoin="round" />
      <path d="M248 14L250 19.2L255.2 21.2L250 23.2L248 28.4L246 23.2L240.8 21.2L246 19.2L248 14Z" fill="#F8B532" stroke="#047EBF" strokeWidth="1.4" strokeLinejoin="round" />

      {/* Center Adorable Cartoon Cloud Mascot ("小云朵讲故事") */}
      <g className="yh-svg-float">
        {/* Little waving cartoon arms */}
        <path d="M138 66C130 62 126 55 129 50" stroke="#047EBF" strokeWidth="3.2" strokeLinecap="round" />
        <circle cx="129" cy="49" r="3.2" fill="#FFFFFF" stroke="#047EBF" strokeWidth="2" />
        <path d="M218 65C226 62 232 58 235 53" stroke="#047EBF" strokeWidth="3.2" strokeLinecap="round" />

        {/* Plump cartoon cloud body */}
        <path
          d="M136 66C136 57.5 142.5 51 151 51C153.8 51 156.4 51.8 158.6 53.2C162 44.8 170.3 39 180 39C190.5 39 199.3 45.8 202.2 55.2C204 54.4 206 54 208 54C216.2 54 222.5 60.4 222.5 68.5C222.5 76.2 216.4 82.5 208.5 82.5H150C142.2 82.5 136 75.2 136 66Z"
          fill="#FFFFFF"
          stroke="#047EBF"
          strokeWidth="2.6"
          strokeLinejoin="round"
        />
        {/* Soft sky-blue belly shadow inside cloud */}
        <path
          d="M144 76.5C156 80 202 80 214 75.5"
          stroke="#89D2F2"
          strokeWidth="4"
          strokeLinecap="round"
          opacity="0.55"
        />
        {/* Big sparkling cartoon eyes */}
        <circle cx="168" cy="61" r="3.4" fill="#045E91" />
        <circle cx="192" cy="61" r="3.4" fill="#045E91" />
        <circle cx="166.8" cy="59.6" r="1.2" fill="#FFFFFF" />
        <circle cx="190.8" cy="59.6" r="1.2" fill="#FFFFFF" />
        {/* Happy open laugh mouth */}
        <path d="M174.5 66.5C176.5 72 183.5 72 185.5 66.5Z" fill="#F8B532" stroke="#045E91" strokeWidth="1.8" strokeLinejoin="round" />
        {/* Rosy orange-peach cartoon cheeks */}
        <ellipse cx="159.5" cy="66.5" rx="4.2" ry="2.4" fill="#F8B532" opacity="0.55" />
        <ellipse cx="200.5" cy="66.5" rx="4.2" ry="2.4" fill="#F8B532" opacity="0.55" />

        {/* Cute golden cartoon microphone held by right hand */}
        <g transform="translate(226, 36) rotate(16)">
          <rect x="0" y="0" width="13" height="19" rx="6.5" fill="#F8B532" stroke="#047EBF" strokeWidth="2.2" />
          <line x1="3.5" y1="6.5" x2="9.5" y2="6.5" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="3.5" y1="11" x2="9.5" y2="11" stroke="#FFFFFF" strokeWidth="1.8" strokeLinecap="round" />
          <line x1="6.5" y1="19" x2="6.5" y2="27" stroke="#047EBF" strokeWidth="2.6" strokeLinecap="round" />
        </g>
      </g>

      {/* Chunky cartoon open storybook at the base */}
      <path
        d="M110 103C136 93 159 95 180 106C201 95 224 93 250 103L244 115C221 106 199 108 180 118C161 108 139 106 116 115L110 103Z"
        fill="#047EBF"
        stroke="#035A8C"
        strokeWidth="2.2"
        strokeLinejoin="round"
      />
      <path
        d="M120 84C142 78 163 81 180 91V112C161 102 139 99 117 105L120 84Z"
        fill="#FFFFFF"
        stroke="#047EBF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M240 84C218 78 197 81 180 91V112C199 102 221 99 243 105L240 84Z"
        fill="#FFFBF0"
        stroke="#047EBF"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M132 92C146 89 158 91 170 96" stroke="#89D2F2" strokeWidth="2.2" strokeLinecap="round" />
      <path d="M228 92C214 89 202 91 190 96" stroke="#89D2F2" strokeWidth="2.2" strokeLinecap="round" />
      {/* Bookmark ribbon */}
      <path d="M176 112L176 123L180 119.5L184 123V112Z" fill="#F8B532" stroke="#047EBF" strokeWidth="1.4" strokeLinejoin="round" />

      {/* Little fluffy side clouds framing the book */}
      <path
        d="M36 108C36 102 41 97 47 97C49.5 97 51.8 97.9 53.6 99.4C56 94.5 61 91 67 91C74.8 91 81 97.2 81.2 105C85 106 88 109.4 88 113.5C88 118.2 84.2 122 79.5 122H45.5C40.2 122 36 117.8 36 112.5V108Z"
        fill="#FFFFFF"
        stroke="#89D2F2"
        strokeWidth="2.2"
      />
      <path
        d="M276 108C276 102 281 97 287 97C289.5 97 291.8 97.9 293.6 99.4C296 94.5 301 91 307 91C314.8 91 321 97.2 321.2 105C325 106 328 109.4 328 113.5C328 118.2 324.2 122 319.5 122H285.5C280.2 122 276 117.8 276 112.5V108Z"
        fill="#FFFFFF"
        stroke="#89D2F2"
        strokeWidth="2.2"
      />
    </svg>
  );
}

/**
 * Cartoon rolling story-garden hills & blooming flowers for the bottom of the mobile login screen,
 * echoing "满园故事，自由生长" and filling the lower canvas with joyful storybook depth.
 */
export function MobileMeadowFooter() {
  return (
    <svg
      viewBox="0 0 390 120"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      style={{
        position: "absolute",
        bottom: 0,
        left: 0,
        width: "100%",
        height: "100%",
        minHeight: 110,
        display: "block",
        pointerEvents: "none"
      }}
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      {/* Back sunlit pastel hill */}
      <path
        d="M0 54C75 24 150 66 230 38C300 14 352 34 390 46V120H0V54Z"
        fill="#FCE6B4"
        opacity="0.72"
      />
      {/* Mid sky-blue rolling hill */}
      <path
        d="M0 72C82 40 165 82 260 56C325 38 362 52 390 62V120H0V72Z"
        fill="#BFE7FA"
        stroke="#89D2F2"
        strokeWidth="2"
      />
      {/* Front bright cloud-hill */}
      <path
        d="M0 90C95 66 195 104 300 76C342 65 370 72 390 80V120H0V90Z"
        fill="#89D2F2"
        opacity="0.65"
      />

      {/* Cute cartoon flower & sprout (left) */}
      <g>
        <path d="M46 96C46 82 48 72 48 64" stroke="#047EBF" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="40" cy="82" rx="6" ry="3.4" transform="rotate(-24 40 82)" fill="#89D2F2" stroke="#047EBF" strokeWidth="1.5" />
        <ellipse cx="55" cy="79" rx="5.5" ry="3.2" transform="rotate(22 55 79)" fill="#89D2F2" stroke="#047EBF" strokeWidth="1.5" />
        {/* 5-petal cartoon flower in white + Growth Orange center */}
        <circle cx="48" cy="56" r="4.5" fill="#FFFFFF" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="54.5" cy="60.5" r="4.5" fill="#FFFFFF" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="52" cy="68" r="4.5" fill="#FFFFFF" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="44" cy="68" r="4.5" fill="#FFFFFF" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="41.5" cy="60.5" r="4.5" fill="#FFFFFF" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="48" cy="62.5" r="4.6" fill="#F8B532" stroke="#047EBF" strokeWidth="1.5" />
      </g>

      {/* Cute cartoon flower & sprout (right) */}
      <g>
        <path d="M342 98C342 84 340 74 340 66" stroke="#047EBF" strokeWidth="2.4" strokeLinecap="round" />
        <ellipse cx="333" cy="83" rx="5.8" ry="3.2" transform="rotate(-22 333 83)" fill="#F8B532" stroke="#047EBF" strokeWidth="1.4" />
        <ellipse cx="348" cy="80" rx="5.5" ry="3" transform="rotate(24 348 80)" fill="#89D2F2" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="340" cy="58" r="4.2" fill="#FFF8E6" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="346" cy="62.2" r="4.2" fill="#FFF8E6" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="343.8" cy="69" r="4.2" fill="#FFF8E6" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="336.2" cy="69" r="4.2" fill="#FFF8E6" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="334" cy="62.2" r="4.2" fill="#FFF8E6" stroke="#047EBF" strokeWidth="1.4" />
        <circle cx="340" cy="64" r="4.4" fill="#F8B532" stroke="#047EBF" strokeWidth="1.5" />
      </g>

      {/* Tiny cheerful cartoon stars & sprouts scattered on hills */}
      <path d="M96 48L97.8 52.2L102 54L97.8 55.8L96 60L94.2 55.8L90 54L94.2 52.2L96 48Z" fill="#F8B532" />
      <path d="M294 36L295.6 39.8L299.4 41.4L295.6 43L294 46.8L292.4 43L288.6 41.4L292.4 39.8L294 36Z" fill="#F8B532" />
      <circle cx="130" cy="96" r="3" fill="#FFFFFF" opacity="0.85" />
      <circle cx="258" cy="94" r="3" fill="#FFFFFF" opacity="0.85" />
      <circle cx="298" cy="86" r="2.5" fill="#F8B532" />
      <circle cx="88" cy="88" r="2.5" fill="#F8B532" />
    </svg>
  );
}
