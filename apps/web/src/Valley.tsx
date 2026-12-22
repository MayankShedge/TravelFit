// Original vector landscape. Inline geometry keeps the preview asset policy unchanged.
export function Valley() {
  return <svg className="valley" aria-hidden="true" viewBox="0 0 840 550" fill="none">
    <defs>
      <path id="fir" d="M0 0l-11 31 5-3-12 24 8-4-15 26 22-5v16h6V69l22 5-15-26 8 4L6 28l5 3Z"/>
      <g id="woods">
        <use href="#fir" transform="translate(0 32) scale(.6)"/>
        <use href="#fir" x="21"/>
        <use href="#fir" transform="translate(42 19) scale(.8)"/>
        <use href="#fir" transform="translate(61 41) scale(.52)"/>
      </g>
      <g id="coach">
        <rect width="87" height="29" rx="4" fill="#9e4329"/>
        <path d="M0 3q0-6 6-6h75q6 0 6 6" fill="#173e38"/>
        <path fill="#ffdf9d" d="M0 4h87v14H0z"/>
        {[5,18,31,44,57,70].map(x=><rect key={x} x={x} y="6" width="10" height="9" rx="1.5" fill="#225452"/>)}
        <path d="M0 23h87" stroke="#f4b363" strokeWidth="2"/>
      </g>
    </defs>
    <circle cx="529" cy="135" r="87" fill="#ffcb74"/>
    <g fill="#fffcf0">
      <path d="M255 111q12-18 36-13 22-38 53-3 22-3 29 10h57l-12 6Z"/>
      <path d="M550 91q10-10 32-9 12-20 34-12 26-39 56 0 37-4 40 15h44v6Z"/>
      <path d="M445 154h142l-28 4H404Z"/>
    </g>
    <g stroke="#255a4b" strokeWidth="2.6" strokeLinecap="round">
      <path d="M374 66q10-3 17 7 3-11 15-13m-63 21q7-1 11 5 2-8 11-9m54 12q8-2 12 5 2-7 10-9"/>
    </g>
    <path fill="#ccdec1" d="M0 386l157-71 65-62 53-16 90-56 45 14 58-23 20 2 37 39 70-28 77-54 94-4 74-30v453H0Z"/>
    <path fill="#9cc6ae" d="M54 439l255-128 89-65 45 9 127-65 42 4 24-7 55-56 57-14 92-59v492H54Z"/>
    <path fill="#73aa97" d="M351 363l83-80 46-5 80-44 56-4 17-11 24-59 28-5 22-3 17-21 68-12 48-25v456H351Z"/>
    <path fill="#428576" d="M480 341l125-66 58-6 55-46 25-76 47-6 20-19 30-8v436H480Z"/>
    <path fill="#cee5d4" d="M762 145l11-1-14 49-10 33-8 9-12 40h-23l21-41 13-13Z"/>
    <path fill="#f8f7db" d="M766 145h4l-26 80-10 10-13 39h-6l15-42 11-10Z"/>
    <path fill="#578e75" d="M78 378l168-94 25-56 25-4 7-13 55 1 19 56 18 11 59 25 55 53v193H78Z"/>
    <path fill="#397665" d="M178 379l109-75 35-86 36-6-8 31 26 37 58 39 36 41Z"/>
    <path fill="#bed9bc" d="M245 337q133-17 205-9h325v222H113Z"/>
    <path fill="#fef1c3" d="M413 335h199l-78 5 75 3-157 4 46-8Z"/>
    <path fill="#f6ffec" d="M379 365l230-5-123 8 70 3-53 3-165-6Zm52 74 191-6-63 9-149 2Z"/>
    <path d="M464 366q87-59 151-70t225-73v133Z" fill="#276959"/>
    <g fill="#276959">{[593,652,700,774].map((x,i)=><use key={x} href="#woods" transform={`translate(${x} ${257-i*23}) scale(.65)`}/>)}</g>
    <g fill="#7c684f">
      {[220,295,370,445,520,595,670,745].map(x=><path key={x} transform={`translate(${x} 326)`}
        d="M0 0h76v128H64V56a27 31 0 0 0-54 0v72H0Z"/>)}
      <path fill="#a68a65" d="M219 326h606v15H219Z"/>
      <path d="M216 326h606" stroke="#264b40" strokeWidth="6"/>
      <path d="M215 318h600" stroke="#264b40" strokeWidth="5" strokeDasharray="2 6"/>
    </g>
    <g transform="translate(377 290)">
      <path d="M0 29h490" stroke="#1f3e39" strokeWidth="7"/>
      {[0,91,182,273,364,455].map(x=><use key={x} href="#coach" x={x}/>)}
      <path d="M0 0h6v29h-26v-8l9-17Z" fill="#b35030"/>
      <path d="M-9 5H0v11h-15Z" fill="#1c4a43"/><circle cx="-14" cy="23" r="3" fill="#ffdb7e"/>
    </g>
    <path fill="#246552" d="M0 488q70-130 205-146l74-28 62 10 70 68 79 32 48 67L0 550Z"/>
    <g fill="#246552"><use href="#woods" x="178" y="264"/><use href="#woods" x="257" y="246"/><use href="#woods" x="302" y="286"/></g>
    <path fill="#144e43" d="M0 550q140-152 296-136t222 49q125-57 190-119l132-42v248Z"/>
    <g fill="#144e43">
      <use href="#woods" transform="translate(92 317) scale(1.45)"/>
      <use href="#woods" transform="translate(670 250) scale(1.42)"/>
      <use href="#woods" transform="translate(770 158) scale(2.2)"/>
    </g>
    <path fill="#f2d292" d="M400 416q128-16 205 19t-94 60q-145 17-115 55h-80q20-50 198-68 146-18 77-43-51-20-191-23Z"/>
    <path fill="#0c3c35" d="M0 550l62-33q99-68 264-29L178 550Zm493 0q61-43 139-58l119-72 89-13v143Z"/>
    <g fill="#0c3c35"><use href="#woods" transform="translate(602 384) scale(1.7)"/><use href="#woods" transform="translate(743 273) scale(2.65)"/></g>
  </svg>;
}
