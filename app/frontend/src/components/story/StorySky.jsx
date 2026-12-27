import React from "react";

export default function StorySky() {
  return (
    <div className="story-sky" aria-hidden="true">
      <svg className="story-plane" viewBox="0 0 360 145" fill="none">
        <path d="M2 139C78 156 166 66 125 53C71 36 47 160 248 55" stroke="white" strokeWidth="3" strokeLinecap="round" strokeDasharray="7 10" />
        <g className="story-plane-wing" strokeLinejoin="round" strokeWidth="2">
          <path d="M229 37L340 9L275 90L265 55Z" fill="white" stroke="white" />
          <path d="M339 10L262 54L276 89Z" fill="#a0d8ff"/>
          <path d="M339 10L276 89L284 60Z" fill="#519fe7"/>
          <path d="M339 10L283 60L330 78Z" fill="white" stroke="white"/>
        </g>
      </svg>
      <svg className="story-balloon" viewBox="0 0 112 152">
        <defs>
          <radialGradient id="balloon-shine" cx=".29" cy=".23" r=".79">
            <stop stopColor="#fff" stopOpacity=".65"/>
            <stop offset=".5" stopColor="white" stopOpacity="0"/>
            <stop offset=".92" stopColor="#b52f23" stopOpacity=".22"/>
            <stop offset="1" stopColor="#982430" stopOpacity=".4"/>
          </radialGradient>
        </defs>
        <g stroke="#925d45" strokeWidth="2.6"><path d="M41 105L47 131M71 105L65 131"/></g>
        <path d="M42 110C30 91 4 77 4 49C4 22 26 4 56 4S108 22 108 49C108 77 82 91 70 110Z" fill="#ff7043"/>
        <path d="M47 110C37 89 19 72 19 46Q19 5 56 4Q93 5 93 46C93 72 75 89 65 110Z" fill="#fff5cf"/>
        <path d="M52 110C48 80 42 73 42 42Q42 5 56 4Q70 5 70 42C70 73 64 80 60 110Z" fill="#ff703b"/>
        <path d="M42 110C30 91 4 77 4 49C4 22 26 4 56 4S108 22 108 49C108 77 82 91 70 110Z" fill="url(#balloon-shine)"/>
        <rect x="40" y="105" width="32" height="9" rx="4" fill="#ff932e"/>
        <rect x="43" y="125" width="26" height="21" rx="6" fill="#db753c"/>
        <rect x="41" y="124" width="30" height="7" rx="3" fill="#ffba4b"/>
      </svg>
      <svg className="story-clouds" width="100%" height="100%">
        <defs>
          <linearGradient id="mist" x2="0" y2="1">
            <stop stopColor="#fff"/><stop offset="1" stopColor="#effbff" stopOpacity=".35"/>
          </linearGradient>
          <symbol id="cloud" viewBox="0 0 235 86">
            <path fill="url(#mist)" d="M12 78Q1 78 5 68Q13 51 39 54C39 38 53 22 76 29C95 -9 156 -4 161 41Q188 30 194 55Q215 52 226 69Q232 78 213 78Z"/>
          </symbol>
        </defs>
        <use href="#cloud" width="17%" height="16%" x="-6%" y="10%"/>
        <use href="#cloud" width="10%" height="10%" x="43%" y="4%"/>
        <use href="#cloud" width="19%" height="17%" x="88%" y="20%"/>
        <use href="#cloud" width="13%" height="14%" x="47%" y="35%"/>
      </svg>
    </div>
  );
}
