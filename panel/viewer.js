// Generated from stablyai/jstack ui-diff by packaging/sync-viewer.mjs.
// The icon notices are embedded in the original Help dialog and included in NOTICE.
"use strict";
window.mountReview = async function({root,DATA,IMAGES,signal,scope,fetch,saveFile,hostTheme,loadImage,openSettings,onPageChange}) {
const listen = (node,type,handler,options)=>node.addEventListener(type,handler,{...options,signal});
root.innerHTML = "\n<div id=\"shell\">\n <aside id=\"nav\" aria-label=\"Review queue\">\n  <header class=\"bar\">\n   <h1>UI Diff</h1>\n   <button id=\"close-nav\" class=\"icon\" data-icon=\"PanelLeftClose\" aria-label=\"Hide sidebar\"></button>\n  </header>\n  <section class=\"controls\">\n   <div class=\"row smallgap\">\n    <div class=\"search\"><span data-icon=\"Search\"></span><input id=\"search\" type=\"text\" placeholder=\"Search or paste an ID\" autocomplete=\"off\" spellcheck=\"false\" aria-label=\"Search all changes\"><kbd>/</kbd><button class=\"icon\" data-icon=\"X\" aria-label=\"Clear search\" id=\"clear\" hidden></button></div>\n    <button class=\"icon bordered\" id=\"filter\" data-icon=\"ListFilter\" aria-label=\"Filter changes\" aria-expanded=\"false\" aria-controls=\"filters\"></button>\n   </div>\n   <div id=\"filters\" hidden>\n    <label>Area<select id=\"area\" aria-label=\"Filter by area\"><option value=\"\">All areas</option></select></label>\n    <label>Type<select id=\"priority\"><option value=\"\">P0 and P1</option><option value=\"p0\">P0 · Layout and UX</option><option value=\"p1\">P1 · Polish</option></select></label>\n    <label>Review<select id=\"status\"><option value=\"\">All decisions</option><option value=\"open\">Unreviewed</option><option value=\"take\">Take</option><option value=\"skip\">Skip</option><option value=\"revise\">Needs work</option><option value=\"notes\">With notes</option></select></label>\n   </div>\n   <div class=\"bar detail\" id=\"match\" hidden><span id=\"matches\"></span><button id=\"reset\" class=\"textlink\">Clear filters</button></div>\n  </section>\n  <nav id=\"queue\" aria-label=\"Changes\"></nav>\n  <footer class=\"aside-bottom\">\n   <label id=\"auto-small\" class=\"toggle\"><input type=\"checkbox\" id=\"auto-mini\"><span>Auto-next after Take or Skip</span></label>\n   <button id=\"progress\" class=\"progress\" aria-label=\"Review progress and decisions\"><span class=\"bar\"><span id=\"total\"></span><span id=\"percent\"></span></span><span class=\"meter\"><span id=\"fill\"></span></span></button>\n  </footer>\n </aside>\n <div id=\"veil\"></div>\n <main id=\"main\">\n  <header id=\"rail\" class=\"bar\">\n   <div class=\"row left\">\n    <button id=\"open-nav\" class=\"icon\" aria-label=\"Show sidebar\" data-icon=\"PanelLeftOpen\"></button>\n    <button id=\"back\" class=\"textlink back\" hidden></button><span id=\"topic\"></span>\n   </div>\n   <div class=\"row utilities\">\n    <button id=\"save\" class=\"inline subtle\" aria-live=\"polite\"></button>\n    <button class=\"icon\" data-icon=\"Undo2\" id=\"undo\" disabled aria-label=\"Undo decision (Ctrl or ⌘ Z)\"></button>\n    <button class=\"icon\" data-icon=\"Keyboard\" id=\"help\" aria-label=\"Keyboard shortcuts and help\"></button>\n    <label class=\"icon theme-control\"><span id=\"theme\" aria-hidden=\"true\"></span>\n     <select id=\"appearance\" aria-label=\"Theme\"><option value=\"system\">System</option><option value=\"light\">Light</option><option value=\"dark\">Dark</option></select>\n    </label>\n    <button class=\"action primary\" id=\"summary\" data-icon=\"ListChecks\">Decisions<span id=\"summary-count\" hidden></span></button>\n   </div>\n  </header>\n  <div id=\"alert\" hidden></div>\n  <div id=\"blank\" hidden>\n   <span class=\"disc\" data-icon=\"Search\"></span><h2 id=\"empty-title\"></h2><p id=\"empty-info\"></p><button class=\"action\" id=\"show-all\">Show all changes</button>\n  </div>\n  <div id=\"reader\">\n   <div id=\"content\">\n    <section id=\"heading\">\n     <div class=\"bar review-meta\">\n      <div class=\"row smallgap\"><button id=\"identifier\" class=\"id inline\"></button><span id=\"kind\"></span></div>\n      <div id=\"estimates\" hidden></div>\n      <span class=\"row\" id=\"indicator\"></span>\n     </div>\n     <h2 id=\"title\" tabindex=\"-1\"></h2>\n     <p id=\"caption\"></p>\n     <div id=\"change-focus\" lang=\"zh-CN\" hidden>\n       <div class=\"tabs\" role=\"group\" aria-label=\"截图范围\">\n         <button id=\"focus-change\" type=\"button\" title=\"聚焦当前变更\" aria-pressed=\"true\"><svg viewBox=\"0 0 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.6\" stroke-linecap=\"round\" stroke-linejoin=\"round\" aria-hidden=\"true\"><path d=\"M7 3H3v4m10-4h4v4M3 13v4h4m6 0h4v-4\"/><circle cx=\"10\" cy=\"10\" r=\"3\"/></svg><span>聚焦变化</span></button>\n         <button id=\"focus-full\" type=\"button\" title=\"查看完整截图 (0)\" aria-pressed=\"false\"><span>全图</span></button>\n       </div>\n     </div>\n\n    </section>\n    <section id=\"compare\" aria-label=\"Before and after screenshots\">\n     <header class=\"bar\" id=\"view-tools\">\n      <div class=\"row\">\n       <button id=\"leave\" class=\"icon\" aria-label=\"Exit full screen (Escape)\" data-icon=\"ArrowLeft\"></button>\n       <div class=\"tabs\" id=\"views\" role=\"group\" aria-label=\"Comparison mode\">\n        <button data-view=\"split\" data-icon=\"Columns2\" aria-label=\"Side by side\" aria-keyshortcuts=\"1\" title=\"Side by side (1)\"><span>Side by side</span><kbd aria-hidden=\"true\">1</kbd></button>\n        <button data-view=\"wipe\" data-icon=\"SquareSplitHorizontal\" aria-label=\"Slider\" aria-keyshortcuts=\"2\" title=\"Slider (2)\"><span>Slider</span><kbd aria-hidden=\"true\">2</kbd></button>\n        <button data-view=\"flip\" data-icon=\"Replace\" aria-label=\"Flip\" aria-keyshortcuts=\"3\" title=\"Flip (3)\"><span>Flip</span><kbd aria-hidden=\"true\">3</kbd></button>\n       </div>\n       <span id=\"wide-id\"></span>\n      </div>\n      <div class=\"row tight\"><button class=\"icon\" id=\"width\" data-icon=\"MoveHorizontal\" aria-label=\"Fit width (W)\"></button>\n       <button class=\"icon\" id=\"minus\" data-icon=\"Minus\" aria-label=\"Zoom out\"></button>\n       <button class=\"scale\" id=\"size\" aria-label=\"Switch between fit and actual pixels\"></button>\n       <button class=\"icon\" id=\"plus\" data-icon=\"Plus\" aria-label=\"Zoom in\"></button>\n       <span class=\"divider\"></span><button class=\"icon\" id=\"expand\" data-icon=\"Maximize2\" aria-label=\"Full screen (F)\"></button>\n      </div>\n     </header>\n     <div id=\"canvas\"></div>\n     <div id=\"wide-foot\" class=\"bar\"><span id=\"wide-result\" aria-live=\"polite\"></span><span id=\"wide-title\"></span><div class=\"row\"><button class=\"icon\" data-go=\"-1\" data-icon=\"ChevronLeft\" aria-label=\"Previous change\"></button><span id=\"wide-index\"></span><button class=\"icon\" data-go=\"1\" data-icon=\"ChevronRight\" aria-label=\"Next change\"></button></div></div>\n    </section>\n   </div>\n   <footer id=\"dock\">\n    <div id=\"note-wrap\" hidden>\n     <label for=\"note\" class=\"bar\"><span id=\"note-label\"></span><span class=\"muted\" id=\"characters\"></span></label>\n     <textarea id=\"note\" maxlength=\"8000\" rows=\"3\" placeholder=\"What would you change?\"></textarea>\n     <div class=\"bar detail\"><span id=\"note-info\"></span><button id=\"done\" class=\"textlink\">Done</button></div>\n    </div>\n    <div class=\"bar\" id=\"actions\">\n     <div class=\"row\" id=\"votes\">\n      <button class=\"action take\" data-choice=\"take\" data-icon=\"Check\">Take<kbd>T</kbd></button>\n      <button class=\"action skip\" data-choice=\"skip\" data-icon=\"X\">Skip<kbd>S</kbd></button>\n      <button class=\"action revise\" data-choice=\"revise\" data-icon=\"PenLine\">Needs work<kbd>R</kbd></button>\n      <button class=\"action\" id=\"feedback\" aria-expanded=\"false\" aria-controls=\"note-wrap\" aria-label=\"Add note (N)\"></button>\n     </div>\n     <div class=\"row advance\">\n      <label class=\"toggle\"><input type=\"checkbox\" id=\"auto\"><span>Auto-next</span></label>\n      <button class=\"action previous\" data-go=\"-1\" data-icon=\"ChevronLeft\" aria-label=\"Previous change (Left)\"></button>\n      <button class=\"action primary\" id=\"next\" data-go=\"1\" aria-label=\"Next change (Right)\"><span>Next</span><span data-icon=\"ChevronRight\"></span></button>\n     </div>\n    </div>\n   </footer>\n  </div>\n </main>\n</div>\n<dialog id=\"dialog\" aria-labelledby=\"dialog-title\">\n <header class=\"bar\"><h2 id=\"dialog-title\" tabindex=\"-1\" autofocus></h2><button data-icon=\"X\" id=\"dismiss\" class=\"icon\" aria-label=\"Close\"></button></header>\n <section id=\"dialog-content\"></section><footer id=\"dialog-foot\"></footer>\n</dialog>\n<div id=\"toast\" hidden role=\"status\"></div>\n<div class=\"sr\" id=\"live\" aria-live=\"polite\" aria-atomic=\"true\"></div>\n<input type=\"file\" id=\"import\" hidden accept=\"application/json,.json\">\n<template id=\"licenses\"><pre>ISC License\n\nCopyright (c) for portions of Lucide are held by Cole Bemis 2013-2026 as part of Feather (MIT). All other copyright (c) for Lucide are held by Lucide Contributors 2026.\n\nPermission to use, copy, modify, and/or distribute this software for any\npurpose with or without fee is hereby granted, provided that the above\ncopyright notice and this permission notice appear in all copies.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\" AND THE AUTHOR DISCLAIMS ALL WARRANTIES\nWITH REGARD TO THIS SOFTWARE INCLUDING ALL IMPLIED WARRANTIES OF\nMERCHANTABILITY AND FITNESS. IN NO EVENT SHALL THE AUTHOR BE LIABLE FOR\nANY SPECIAL, DIRECT, INDIRECT, OR CONSEQUENTIAL DAMAGES OR ANY DAMAGES\nWHATSOEVER RESULTING FROM LOSS OF USE, DATA OR PROFITS, WHETHER IN AN\nACTION OF CONTRACT, NEGLIGENCE OR OTHER TORTIOUS ACTION, ARISING OUT OF\nOR IN CONNECTION WITH THE USE OR PERFORMANCE OF THIS SOFTWARE.\n\n---\n\nThe MIT License (MIT) (for portions derived from Feather)\n\nCopyright (c) 2013-2026 Cole Bemis\n\nPermission is hereby granted, free of charge, to any person obtaining a copy\nof this software and associated documentation files (the \"Software\"), to deal\nin the Software without restriction, including without limitation the rights\nto use, copy, modify, merge, publish, distribute, sublicense, and/or sell\ncopies of the Software, and to permit persons to whom the Software is\nfurnished to do so, subject to the following conditions:\n\nThe above copyright notice and this permission notice shall be included in all\ncopies or substantial portions of the Software.\n\nTHE SOFTWARE IS PROVIDED \"AS IS\", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\nIMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\nFITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\nAUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\nLIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\nOUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\nSOFTWARE.\n</pre></template>\n";
const ICON = {"ArrowRight":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-arrow-right\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path><path d=\"m12 5 7 7-7 7\"></path></svg>","ArrowLeft":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-arrow-left\" aria-hidden=\"true\"><path d=\"m12 19-7-7 7-7\"></path><path d=\"M19 12H5\"></path></svg>","Bot":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-bot\" aria-hidden=\"true\"><path d=\"M12 8V4H8\"></path><rect width=\"16\" height=\"12\" x=\"4\" y=\"8\" rx=\"2\"></rect><path d=\"M2 14h2\"></path><path d=\"M20 14h2\"></path><path d=\"M15 13v2\"></path><path d=\"M9 13v2\"></path></svg>","Check":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-check\" aria-hidden=\"true\"><path d=\"M20 6 9 17l-5-5\"></path></svg>","ChevronRight":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-chevron-right\" aria-hidden=\"true\"><path d=\"m9 18 6-6-6-6\"></path></svg>","ChevronLeft":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-chevron-left\" aria-hidden=\"true\"><path d=\"m15 18-6-6 6-6\"></path></svg>","Filter":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-funnel\" aria-hidden=\"true\"><path d=\"M10 20a1 1 0 0 0 .553.895l2 1A1 1 0 0 0 14 21v-7a2 2 0 0 1 .517-1.341L21.74 4.67A1 1 0 0 0 21 3H3a1 1 0 0 0-.742 1.67l7.225 7.989A2 2 0 0 1 10 14z\"></path></svg>","MessageSquare":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-message-square\" aria-hidden=\"true\"><path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"></path></svg>","MessageSquareText":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-message-square-text\" aria-hidden=\"true\"><path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"></path><path d=\"M7 11h10\"></path><path d=\"M7 15h6\"></path><path d=\"M7 7h8\"></path></svg>","MessageSquarePlus":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-message-square-plus\" aria-hidden=\"true\"><path d=\"M22 17a2 2 0 0 1-2 2H6.828a2 2 0 0 0-1.414.586l-2.202 2.202A.71.71 0 0 1 2 21.286V5a2 2 0 0 1 2-2h16a2 2 0 0 1 2 2z\"></path><path d=\"M12 8v6\"></path><path d=\"M9 11h6\"></path></svg>","Circle":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-circle\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle></svg>","X":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-x\" aria-hidden=\"true\"><path d=\"M18 6 6 18\"></path><path d=\"m6 6 12 12\"></path></svg>","Copy":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-copy\" aria-hidden=\"true\"><rect width=\"14\" height=\"14\" x=\"8\" y=\"8\" rx=\"2\" ry=\"2\"></rect><path d=\"M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2\"></path></svg>","PenLine":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-pen-line\" aria-hidden=\"true\"><path d=\"M13 21h8\"></path><path d=\"M21.174 6.812a1 1 0 0 0-3.986-3.987L3.842 16.174a2 2 0 0 0-.5.83l-1.321 4.352a.5.5 0 0 0 .623.622l4.353-1.32a2 2 0 0 0 .83-.497z\"></path></svg>","Plus":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-plus\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path><path d=\"M12 5v14\"></path></svg>","Minus":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-minus\" aria-hidden=\"true\"><path d=\"M5 12h14\"></path></svg>","ListChecks":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-list-checks\" aria-hidden=\"true\"><path d=\"M13 5h8\"></path><path d=\"M13 12h8\"></path><path d=\"M13 19h8\"></path><path d=\"m3 17 2 2 4-4\"></path><path d=\"m3 7 2 2 4-4\"></path></svg>","ListFilter":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-list-filter\" aria-hidden=\"true\"><path d=\"M2 5h20\"></path><path d=\"M6 12h12\"></path><path d=\"M9 19h6\"></path></svg>","Download":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-download\" aria-hidden=\"true\"><path d=\"M12 15V3\"></path><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"></path><path d=\"m7 10 5 5 5-5\"></path></svg>","Upload":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-upload\" aria-hidden=\"true\"><path d=\"M12 3v12\"></path><path d=\"m17 8-5-5-5 5\"></path><path d=\"M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4\"></path></svg>","CircleDot":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-circle-dot\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><circle cx=\"12\" cy=\"12\" r=\"1\"></circle></svg>","CircleDashed":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-circle-dashed\" aria-hidden=\"true\"><path d=\"M10.1 2.182a10 10 0 0 1 3.8 0\"></path><path d=\"M13.9 21.818a10 10 0 0 1-3.8 0\"></path><path d=\"M17.609 3.721a10 10 0 0 1 2.69 2.7\"></path><path d=\"M2.182 13.9a10 10 0 0 1 0-3.8\"></path><path d=\"M20.279 17.609a10 10 0 0 1-2.7 2.69\"></path><path d=\"M21.818 10.1a10 10 0 0 1 0 3.8\"></path><path d=\"M3.721 6.391a10 10 0 0 1 2.7-2.69\"></path><path d=\"M6.391 20.279a10 10 0 0 1-2.69-2.7\"></path></svg>","RefreshCw":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-refresh-cw\" aria-hidden=\"true\"><path d=\"M3 12a9 9 0 0 1 9-9 9.75 9.75 0 0 1 6.74 2.74L21 8\"></path><path d=\"M21 3v5h-5\"></path><path d=\"M21 12a9 9 0 0 1-9 9 9.75 9.75 0 0 1-6.74-2.74L3 16\"></path><path d=\"M8 16H3v5\"></path></svg>","Undo2":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-undo2 lucide-undo-2\" aria-hidden=\"true\"><path d=\"M9 14 4 9l5-5\"></path><path d=\"M4 9h10.5a5.5 5.5 0 0 1 5.5 5.5a5.5 5.5 0 0 1-5.5 5.5H11\"></path></svg>","Sun":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-sun\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"4\"></circle><path d=\"M12 2v2\"></path><path d=\"M12 20v2\"></path><path d=\"m4.93 4.93 1.41 1.41\"></path><path d=\"m17.66 17.66 1.41 1.41\"></path><path d=\"M2 12h2\"></path><path d=\"M20 12h2\"></path><path d=\"m6.34 17.66-1.41 1.41\"></path><path d=\"m19.07 4.93-1.41 1.41\"></path></svg>","Moon":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-moon\" aria-hidden=\"true\"><path d=\"M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.803a6 6 0 0 0 8.268 8.268c.344-.215.825-.004.803.401\"></path></svg>","Monitor":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-monitor\" aria-hidden=\"true\"><rect width=\"20\" height=\"14\" x=\"2\" y=\"3\" rx=\"2\"></rect><line x1=\"8\" x2=\"16\" y1=\"21\" y2=\"21\"></line><line x1=\"12\" x2=\"12\" y1=\"17\" y2=\"21\"></line></svg>","Smartphone":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-smartphone\" aria-hidden=\"true\"><rect width=\"14\" height=\"20\" x=\"5\" y=\"2\" rx=\"2\" ry=\"2\"></rect><path d=\"M12 18h.01\"></path></svg>","MonitorSmartphone":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-monitor-smartphone\" aria-hidden=\"true\"><path d=\"M18 8V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v7a2 2 0 0 0 2 2h8\"></path><path d=\"M10 19v-3.96 3.15\"></path><path d=\"M7 19h5\"></path><rect width=\"6\" height=\"10\" x=\"16\" y=\"12\" rx=\"2\"></rect></svg>","Keyboard":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-keyboard\" aria-hidden=\"true\"><path d=\"M10 8h.01\"></path><path d=\"M12 12h.01\"></path><path d=\"M14 8h.01\"></path><path d=\"M16 12h.01\"></path><path d=\"M18 8h.01\"></path><path d=\"M6 8h.01\"></path><path d=\"M7 16h10\"></path><path d=\"M8 12h.01\"></path><rect width=\"20\" height=\"16\" x=\"2\" y=\"4\" rx=\"2\"></rect></svg>","Maximize":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-maximize\" aria-hidden=\"true\"><path d=\"M8 3H5a2 2 0 0 0-2 2v3\"></path><path d=\"M21 8V5a2 2 0 0 0-2-2h-3\"></path><path d=\"M3 16v3a2 2 0 0 0 2 2h3\"></path><path d=\"M16 21h3a2 2 0 0 0 2-2v-3\"></path></svg>","Maximize2":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-maximize2 lucide-maximize-2\" aria-hidden=\"true\"><path d=\"M15 3h6v6\"></path><path d=\"m21 3-7 7\"></path><path d=\"m3 21 7-7\"></path><path d=\"M9 21H3v-6\"></path></svg>","Minimize2":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-minimize2 lucide-minimize-2\" aria-hidden=\"true\"><path d=\"m14 10 7-7\"></path><path d=\"M20 10h-6V4\"></path><path d=\"m3 21 7-7\"></path><path d=\"M4 14h6v6\"></path></svg>","Minimize":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-minimize\" aria-hidden=\"true\"><path d=\"M8 3v3a2 2 0 0 1-2 2H3\"></path><path d=\"M21 8h-3a2 2 0 0 1-2-2V3\"></path><path d=\"M3 16h3a2 2 0 0 1 2 2v3\"></path><path d=\"M16 21v-3a2 2 0 0 1 2-2h3\"></path></svg>","Columns2":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-columns2 lucide-columns-2\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"></rect><path d=\"M12 3v18\"></path></svg>","SquareSplitHorizontal":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-square-split-horizontal\" aria-hidden=\"true\"><path d=\"M8 19H5c-1 0-2-1-2-2V7c0-1 1-2 2-2h3\"></path><path d=\"M16 5h3c1 0 2 1 2 2v10c0 1-1 2-2 2h-3\"></path><line x1=\"12\" x2=\"12\" y1=\"4\" y2=\"20\"></line></svg>","MoveHorizontal":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-move-horizontal\" aria-hidden=\"true\"><path d=\"m18 8 4 4-4 4\"></path><path d=\"M2 12h20\"></path><path d=\"m6 8-4 4 4 4\"></path></svg>","TriangleAlert":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-triangle-alert\" aria-hidden=\"true\"><path d=\"m21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3\"></path><path d=\"M12 9v4\"></path><path d=\"M12 17h.01\"></path></svg>","Clock4":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-clock4 lucide-clock-4\" aria-hidden=\"true\"><circle cx=\"12\" cy=\"12\" r=\"10\"></circle><path d=\"M12 6v6l4 2\"></path></svg>","Image":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-image\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\" ry=\"2\"></rect><circle cx=\"9\" cy=\"9\" r=\"2\"></circle><path d=\"m21 15-3.086-3.086a2 2 0 0 0-2.828 0L6 21\"></path></svg>","Images":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-images\" aria-hidden=\"true\"><path d=\"m22 11-1.296-1.296a2.4 2.4 0 0 0-3.408 0L11 16\"></path><path d=\"M4 8a2 2 0 0 0-2 2v10a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2\"></path><circle cx=\"13\" cy=\"7\" r=\"1\" fill=\"currentColor\"></circle><rect x=\"8\" y=\"2\" width=\"14\" height=\"14\" rx=\"2\"></rect></svg>","Search":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-search\" aria-hidden=\"true\"><path d=\"m21 21-4.34-4.34\"></path><circle cx=\"11\" cy=\"11\" r=\"8\"></circle></svg>","PanelLeft":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-panel-left\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"></rect><path d=\"M9 3v18\"></path></svg>","PanelLeftOpen":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-panel-left-open\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"></rect><path d=\"M9 3v18\"></path><path d=\"m14 9 3 3-3 3\"></path></svg>","PanelLeftClose":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-panel-left-close\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"></rect><path d=\"M9 3v18\"></path><path d=\"m16 15-3-3 3-3\"></path></svg>","HardDrive":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-hard-drive\" aria-hidden=\"true\"><path d=\"M10 16h.01\"></path><path d=\"M2.212 11.577a2 2 0 0 0-.212.896V18a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-5.527a2 2 0 0 0-.212-.896L18.55 5.11A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z\"></path><path d=\"M21.946 12.013H2.054\"></path><path d=\"M6 16h.01\"></path></svg>","Square":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-square\" aria-hidden=\"true\"><rect width=\"18\" height=\"18\" x=\"3\" y=\"3\" rx=\"2\"></rect></svg>","Split":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-split\" aria-hidden=\"true\"><path d=\"M16 3h5v5\"></path><path d=\"M8 3H3v5\"></path><path d=\"M12 22v-8.3a4 4 0 0 0-1.172-2.872L3 3\"></path><path d=\"m15 9 6-6\"></path></svg>","Undo":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-undo\" aria-hidden=\"true\"><path d=\"M3 7v6h6\"></path><path d=\"M21 17a9 9 0 0 0-9-9 9 9 0 0 0-6 2.3L3 13\"></path></svg>","Replace":"<svg xmlns=\"http://www.w3.org/2000/svg\" width=\"16\" height=\"16\" viewBox=\"0 0 24 24\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"1.8\" stroke-linecap=\"round\" stroke-linejoin=\"round\" class=\"lucide lucide-replace\" aria-hidden=\"true\"><path d=\"M14 4a1 1 0 0 1 1-1\"></path><path d=\"M15 10a1 1 0 0 1-1-1\"></path><path d=\"M21 4a1 1 0 0 0-1-1\"></path><path d=\"M21 9a1 1 0 0 1-1 1\"></path><path d=\"m3 7 3 3 3-3\"></path><path d=\"M6 10V5a2 2 0 0 1 2-2h2\"></path><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1\"></rect></svg>"};
const $ = (id) => root.querySelector("#" + CSS.escape(id)),
  all = (query, node = root) => Array.from(node.querySelectorAll(query));
const html = (val) =>
  String(val ?? "").replace(
    /[&<>"']/g,
    (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c],
  );
const byId = new Map(DATA.rows.map((row) => [row.id, row])),
  topics = new Map(DATA.topics.map(([key, name]) => [key, name]));
const decisions = {
  take: ["Take", "Check"],
  skip: ["Skip", "X"],
  revise: ["Needs work", "PenLine"],
  open: ["Unreviewed", "CircleDashed"],
  notes: ["Notes", "MessageSquareText"],
};
const blank = Object.freeze({ choice: "", note: "" }),
  mobile = matchMedia("(max-width:675px)"),
  drawerSize = matchMedia("(max-width:1020px)");
const hosted = true;
const storageKey = "orca:review:" + scope + ":" + DATA.key,
  prefsKey = storageKey + ":prefs";
function localRead(key, defaultValue) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? defaultValue;
  } catch {
    return defaultValue;
  }
}
function localWrite(key, value) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}
let prefs = localRead(prefsKey, {});
if (!prefs || typeof prefs !== "object" || Array.isArray(prefs)) prefs = {};
let entries = {},
  queue = [],
  active = null,
  noteOpen = false,
  loaded = false,
  summaryFilter = "",
  keepActive = false;
let view = "",
  side = 1,
  zoom = 0,
  point = [0.5, 0.5],
  wipe = 50,
  noticeTimer,
  dialogKind = "";
const undoStack = [];
const entry = (id) => entries[id] || blank;
const choice = (id) => entry(id).choice || "open";
const voted = () => DATA.rows.filter((x) => entry(x.id).choice);
const reviewed = () => DATA.rows.filter((x) => entry(x.id).choice || entry(x.id).note);
const filled = (id) => !!entry(id).note.trim();
const glyph = (id) => ICON[decisions[choice(id)][1]];
const current = () => byId.get(active);
const hasDialog = () => $("dialog").open;
const isWide = () => $("main").classList.contains("inspect");
const inField = (el) =>
  !!el.closest("input:not([type=checkbox]),textarea,select,[contenteditable]");
function savePrefs() {
  localWrite(prefsKey, prefs);
}
function announce(s) {
  $("live").textContent = s;
}
function toast(s) {
  clearTimeout(noticeTimer);
  $("toast").textContent = s;
  $("toast").hidden = false;
  noticeTimer = setTimeout(() => ($("toast").hidden = true), 2200);
}
function tip(el, label) {
  el.title = label;
  el.setAttribute("aria-label", label);
}
function show(el, visible) {
  el.hidden = !visible;
}
function press(el, checked) {
  el.setAttribute("aria-pressed", String(!!checked));
}
function expand(el, open) {
  el.setAttribute("aria-expanded", String(!!open));
}
const systemTheme = hostTheme;
function drawTheme() {
  const selection = prefs.theme ?? (prefs.dark == null ? "system" : prefs.dark ? "dark" : "light");
  const control = $("appearance");
  control.value = selection;
  document.documentElement.classList.toggle(
    "dark",
    selection === "system" ? systemTheme.matches : selection === "dark",
  );
  $("theme").innerHTML =
    ICON[selection === "system" ? "MonitorSmartphone" : selection === "dark" ? "Moon" : "Sun"];
  control.title = "Theme · " + control.selectedOptions[0].text;
}
listen(systemTheme, "change", drawTheme);
function flashButton(b, label) {
  const old = b.innerHTML;
  b.innerHTML = ICON.Check + html(label);
  setTimeout(() => {
    if (b.isConnected && b.textContent === label) b.innerHTML = old;
  }, 1300);
}
async function copyText(content, success) {
  try {
    await navigator.clipboard.writeText(content);
    success();
    return;
  } catch {}
  const box = document.createElement("textarea");
  box.value = content;
  box.readOnly = true;
  box.className = "sr";
  (hasDialog() ? $("dialog") : document.body).append(box);
  box.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch {}
  box.remove();
  if (ok) success();
  else
    dialog(
      "copy",
      "Copy this text",
      `<textarea readonly aria-label="Review text">${html(content)}</textarea>`,
      "",
      () => document.querySelector("#dialog textarea").select(),
    );
}
function dialog(kind, title, body, foot = "", init = null) {
  dialogKind = kind;
  $("dialog-title").textContent = title;
  $("dialog-content").innerHTML = body;
  $("dialog-foot").innerHTML = foot;
  if (!hasDialog()) $("dialog").showModal();
  $("dialog-title").focus({ preventScroll: true });
  $("dialog-content").scrollTop = 0;
  init?.();
}
function closeDialog() {
  if (hasDialog()) $("dialog").close();
  dialogKind = "";
}
function revealRow() {
  const el = $("queue").querySelector("[aria-current=true]");
  if (!el || !el.getClientRects().length) return;
  const port = $("queue"),
    r = el.getBoundingClientRect(),
    box = port.getBoundingClientRect();
  if (r.top >= box.top + 40 && r.bottom <= box.bottom - 8) return;
  let first = el;
  while (
    first.previousElementSibling?.matches("[data-row]") &&
    r.bottom - first.previousElementSibling.getBoundingClientRect().top < box.height * 0.6
  ) {
    first = first.previousElementSibling;
  }
  let heading = first.previousElementSibling;
  while (heading && heading.tagName !== "H3") heading = heading.previousElementSibling;
  const inset = heading?.offsetHeight || 0;
  port.scrollTop += first.getBoundingClientRect().top - box.top - inset;
}
function drawer(open, focus = true) {
  const small = drawerSize.matches;
  if (open) requestAnimationFrame(revealRow);
  if (small) {
    document.body.classList.toggle("drawer", open);
    $("main").inert = open;
    if (open && focus) $("search").focus();
    if (!open && focus) $("open-nav").focus({ preventScroll: true });
  } else {
    document.body.classList.toggle("folded", !open);
    prefs.folded = !open;
    savePrefs();
    if (focus) $(open ? "close-nav" : "open-nav").focus({ preventScroll: true });
  }
}
function screenSize() {
  document.body.classList.remove("drawer");
  $("main").inert = false;
  document.body.classList.toggle("folded", !drawerSize.matches && !!prefs.folded);
  $("close-nav").innerHTML = drawerSize.matches ? ICON.X : ICON.PanelLeftClose;
  requestAnimationFrame(revealRow);
}

const memoryKey = storageKey + (hosted ? ":cache" : ":offline");
const catalogHeader = { "X-Review-Catalog": DATA.key };
const draftKey = storageKey + (hosted ? ":draft" : ":offline-draft");
const initial = () => ({ revision: 0, entries: {} });
let saved = initial(),
  changes = 0,
  sending = false,
  delayed,
  issue = "",
  collisions = [],
  refreshing = false,
  refreshAgain = false;
// A pending POST can still commit after the reviewer changes a row back to its saved value.
let submitted = {};
const equal = (a = blank, b = blank) => a.choice === b.choice && a.note === b.note;
function sameEntries(a, b) {
  return (
    Object.keys(a).length === Object.keys(b).length &&
    Object.keys(a).every((k) => equal(a[k], b[k]))
  );
}
const needsSave = () => Object.keys(submitted).length > 0 || !sameEntries(entries, saved.entries);
function validate(data) {
  if (
    !data ||
    !Number.isSafeInteger(data.revision) ||
    data.revision < 0 ||
    !data.entries ||
    typeof data.entries !== "object" ||
    Array.isArray(data.entries)
  )
    throw Error("Unexpected review format.");
  const clean = {};
  for (const [key, x] of Object.entries(data.entries)) {
    if (
      !byId.has(key) ||
      !x ||
      !["take", "skip", "revise", ""].includes(x.choice) ||
      typeof x.note !== "string" ||
      x.note.length > 8000
    )
      throw Error("Unknown change or invalid decision.");
    if (x.choice || x.note) clean[key] = { choice: x.choice, note: x.note };
  }
  return { revision: data.revision, entries: clean };
}
function status() {
  const dirty = needsSave();
  const error = issue || collisions.length;
  const name = collisions.length
    ? "Resolve edits"
    : issue
      ? "Save issue"
      : !loaded
        ? "Loading"
        : dirty || sending
          ? "Saving…"
          : hosted
            ? "Saved locally"
            : "This browser";
  const button = $("save");
  button.innerHTML =
    ICON[
      error
        ? "TriangleAlert"
        : dirty || sending || !loaded
          ? "Clock4"
          : hosted
            ? "Check"
            : "HardDrive"
    ] +
    "<span>" +
    name +
    "</span>";
  button.classList.toggle("problem", !!error);
  tip(
    button,
    error
      ? issue || "Review conflicting edits"
      : hosted
        ? "Your review is saved on this computer. View storage details."
        : "Stored in this browser. Export your review to share it.",
  );
  const warning = $("alert");
  show(warning, error);
  if (error)
    warning.innerHTML = collisions.length
      ? `Another tab changed ${collisions.length === 1 ? collisions[0].id : collisions.length + " rows"}. Both versions are available.<button data-command="resolve">Compare edits</button>`
      : `${html(issue)} <button data-command="retry-save">Retry</button><button data-command="export">Download</button>`;
}
function remember() {
  try {
    if (!collisions.length && !needsSave()) sessionStorage.removeItem(draftKey);
    else {
      // A null marker reuses the current edit instead of duplicating potentially long notes.
      const pending = Object.fromEntries(
        Object.entries(submitted).map(([id, x]) => [id, equal(x, entries[id]) ? null : x]),
      );
      sessionStorage.setItem(
        draftKey,
        JSON.stringify({ base: saved, entries, collisions, pending }),
      );
    }
  } catch {}
}
function retrieveDraft() {
  try {
    const cache = JSON.parse(sessionStorage.getItem(draftKey));
    if (!cache) return;
    const base = validate(cache.base),
      local = validate({ revision: base.revision, entries: cache.entries }).entries;
    const pending = {};
    for (const [id, x] of Object.entries(cache.pending || {})) {
      if (byId.has(id))
        pending[id] =
          x === null
            ? local[id] || blank
            : validate({ revision: 0, entries: { [id]: x } }).entries[id] || blank;
    }
    saved = base;
    entries = local;
    submitted = pending;
    if (Array.isArray(cache.collisions))
      collisions = cache.collisions.filter((c) => byId.has(c.id)).map((c) => ({ id: c.id }));
  } catch {}
}
function put(target, id, x) {
  if (!x || (!x.choice && !x.note)) delete target[id];
  else target[id] = { choice: x.choice, note: x.note };
}
function refreshEdits() {
  if (active && $("note").value !== entry(active).note) $("note").value = entry(active).note;
  refreshUI();
}
function reconcile(remote) {
  const merged = { ...remote.entries };
  const problems = new Set(collisions.map((c) => c.id));
  const advanced = remote.revision > saved.revision;
  const acknowledged =
    (DATA.feed ? advanced : remote.revision === saved.revision + 1) &&
    Object.keys(submitted).length > 0 &&
    DATA.rows.every(({ id }) => equal(remote.entries[id], submitted[id] || saved.entries[id]));
  for (const row of DATA.rows) {
    const id = row.id,
      local = entries[id],
      other = remote.entries[id],
      prior = acknowledged ? other : saved.entries[id];
    if (equal(local, other)) {
      problems.delete(id);
      continue;
    }
    if (equal(prior, local) && !submitted[id] && !problems.has(id)) continue;
    if (!equal(other, prior)) problems.add(id);
    put(merged, id, local);
  }
  // If GET raced the old POST, resubmit even a reverted choice to reserve the next revision.
  if (advanced) submitted = {};
  saved = remote;
  const refreshSummary = dialogKind === "summary" && hasDialog() && !sameEntries(entries, merged);
  entries = merged;
  if (refreshSummary) summary(summaryFilter, true);
  collisions = [...problems].map((id) => ({ id }));
  issue = "";
  remember();
  status();
  if (loaded) refreshEdits();
}
async function receipt(r) {
  if (r.status !== 409 && !r.ok) throw Error("Could not save.");
  return validate(await r.json());
}
function browserReview() {
  const raw = localStorage.getItem(memoryKey);
  const latest = raw ? validate(JSON.parse(raw)) : initial();
  if (latest.revision < saved.revision) throw Error("Missing or older review");
  return latest;
}
function saveInBrowser() {
  const latest = browserReview();
  if (latest.revision !== saved.revision || !sameEntries(latest.entries, saved.entries))
    reconcile(latest);
  if (collisions.length || sameEntries(entries, saved.entries)) return;
  const next = { revision: saved.revision + 1, entries: { ...entries } };
  if (!localWrite(memoryKey, next)) throw Error("Storage unavailable");
  saved = next;
}
async function syncRead() {
  if (sending || refreshing) {
    refreshAgain = true;
    return;
  }
  refreshing = true;
  refreshAgain = false;
  try {
    if (hosted) {
      const reply = await fetch("decisions", {
        cache: "no-store",
        headers: catalogHeader,
        signal: AbortSignal.timeout(4600),
      });
      const remote = await receipt(reply);
      if (remote.revision >= saved.revision) {
        reconcile(remote);
        localWrite(memoryKey, remote);
      } else issue = "The saved review is older than this copy. Download your changes first.";
    } else reconcile(browserReview());
  } catch {
    issue = hosted
      ? "The local review file is unavailable. Download a copy to keep your edits."
      : "Browser storage is unavailable. Download a copy to keep your edits.";
  } finally {
    refreshing = false;
    status();
    if (refreshAgain && !issue && !collisions.length) void syncRead();
    else if (loaded && !issue && !collisions.length && needsSave()) scheduleWrite();
  }
}
async function syncWrite() {
  clearTimeout(delayed);
  if (!loaded || sending || refreshing || collisions.length || !needsSave() || issue) return;
  sending = true;
  const start = changes;
  try {
    if (hosted) {
      const next = { revision: saved.revision, entries: { ...entries } };
      for (const { id } of DATA.rows) {
        if (submitted[id] || !equal(next.entries[id], saved.entries[id]))
          submitted[id] = next.entries[id] || blank;
      }
      remember();
      const body = JSON.stringify(next);
      const response = await fetch("decisions", {
        method: "POST",
        headers: { ...catalogHeader, "Content-Type": "application/json" },
        body,
        keepalive: new Blob([body]).size < 60000,
        signal: AbortSignal.timeout(7000),
      });
      const result = await receipt(response);
      if (response.status === 409) {
        if (result.revision <= saved.revision) throw Error("Unexpected save revision");
        reconcile(result);
      } else {
        if ((DATA.feed ? result.revision <= saved.revision : result.revision !== saved.revision + 1) || !sameEntries(result.entries, next.entries))
          throw Error("Invalid save response");
        saved = result;
        submitted = {};
      }
      localWrite(memoryKey, saved);
    } else if (navigator.locks) {
      // Reading a revision and replacing it must be one operation across offline tabs.
      await navigator.locks.request(memoryKey, saveInBrowser);
    } else saveInBrowser();
  } catch {
    issue = hosted
      ? "Couldn’t save to this computer. Your edits are still here."
      : "Couldn’t save in this browser. Download to keep your edits.";
  } finally {
    sending = false;
    remember();
    status();
    if (refreshAgain && !issue && !collisions.length) void syncRead();
    else if (!issue && !collisions.length && (changes !== start || needsSave())) scheduleWrite();
  }
}
function scheduleWrite(wait = 0) {
  clearTimeout(delayed);
  remember();
  status();
  if (!issue && !collisions.length) {
    if (wait && hosted) delayed = setTimeout(syncWrite, wait);
    else void syncWrite();
  }
}
function change(id, data, undo = false, delay = 0) {
  const prev = entry(id),
    next = { ...prev, ...data };
  if (equal(prev, next)) return;
  if (undo) {
    undoStack.push([{ id, before: prev, after: next }]);
    if (undoStack.length > 200) undoStack.shift();
  }
  put(entries, id, next);
  changes++;
  collisions = collisions.filter((c) => !equal(entries[c.id], saved.entries[c.id]));
  scheduleWrite(delay);
}
async function load() {
  try {
    const cache = localRead(memoryKey, null);
    if (cache) {
      saved = validate(cache);
      entries = { ...saved.entries };
    }
  } catch {}
  retrieveDraft();
  await syncRead();
  loaded = true;
  status();
  if (!issue && !collisions.length && needsSave()) scheduleWrite();
}
function undo() {
  const batch = undoStack.at(-1);
  if (!batch) return;
  if (
    batch.some(
      (x) =>
        entry(x.id).choice !== x.after.choice ||
        (x.before.note !== x.after.note && entry(x.id).note !== x.after.note),
    )
  ) {
    toast("A newer edit is already saved for this change.");
    undoStack.pop();
    refreshUI();
    return;
  }
  undoStack.pop();
  for (const item of batch) {
    const updated =
      item.before.note === item.after.note ? { choice: item.before.choice } : item.before;
    put(entries, item.id, { ...entry(item.id), ...updated });
  }
  changes++;
  scheduleWrite();
  if (batch.length === 1) {
    const row = byId.get(batch[0].id);
    if (grouped() && match(row)) drawQueue(row.id);
    else navigate(row.id);
  } else refreshEdits();
  toast("Undid " + (batch.length === 1 ? batch[0].id : batch.length + " changes"));
}
listen(window, "pagehide", () => {
  remember();
  void syncWrite();
});
listen(document, "visibilitychange", () => {
  if (document.hidden) {
    remember();
    void syncWrite();
  } else if (loaded && !collisions.length) void syncRead();
});
listen(window, "storage", (e) => {
  if (e.key === memoryKey && loaded && !collisions.length) void syncRead();
});

// Older captures have no graphic metadata. Describe repeated position labels
// within the same screenshot using geometry only. Keep backup titles intact.
function distinguishPositions(rows) {
  const groups = new Map()
  for (const row of rows) {
    if (!row.device || row.regions?.length !== 1 ||
        !/^(左上方|顶部|右上方|左侧|中部|右侧|左下方|底部|右下方|中上方)$/.test(row.title)) continue
    const key = JSON.stringify([row.topic, row.pair, row.time, row.title])
    if (!groups.has(key)) groups.set(key, [])
    groups.get(key).push(row)
  }
  for (const group of groups.values()) {
    if (group.length < 2) continue
    const box = row => row.regions[0]
    const center = row => box(row).x + box(row).w / 2
    const area = row => box(row).w * box(row).h
    const largest = group.reduce((a,b) => area(a) >= area(b) ? a : b)
    const {x,y,w,h} = box(largest)
    const nested = group.every(row => row === largest || (area(row) < area(largest) / 4 &&
      center(row) >= x && center(row) <= x+w && box(row).y >= y && box(row).y+box(row).h <= y+h))
    const parts = new Map()
    for (const row of group) {
      row.originalTitle = row.title
      if (nested && row === largest) {
        row.title += ' · 整体'
        continue
      }
      const {y:top,h:height} = box(row)
      const vertical = top+height/2 < y+h/3 ? '上' : top+height/2 > y+2*h/3 ? '下' : '侧'
      const side = nested ? (center(row) < x+w/2 ? '左' : '右') + vertical : ''
      const part = side + '细节'
      if (!parts.has(part)) parts.set(part, [])
      parts.get(part).push(row)
    }
    for (const [part,items] of parts) {
      items.forEach((row,i) => row.title += ' · ' + part + (items.length > 1 ? ' ' + (i+1) : ''))
    }
  }
}
distinguishPositions(DATA.rows)

// Rows of a single capture share the actual capture time, not the review time.
function captureTime(ms) {
  const missing = {label:'', description:'', markup:''}
  if (!Number.isFinite(ms) || ms <= 0) return missing
  const date = new Date(ms)
  if (!Number.isFinite(date.getTime())) return missing
  const now = new Date()
  const two = n => String(n).padStart(2,'0')
  const year = date.getFullYear()
  const day = two(date.getMonth()+1) + '/' + two(date.getDate())
  const clock = two(date.getHours()) + ':' + two(date.getMinutes())
  const prefix = year === now.getFullYear() ? '' : year + '/'
  const today = date.toDateString() === now.toDateString()
  const label = today ? clock : prefix + day + ' ' + clock
  const description = ' · ' + year + '/' + day + ' ' + clock + ':' + two(date.getSeconds())
  const datePart = today ? '' : '<span class="capture-date">' +
    (prefix ? '<span class="capture-year">' + prefix + '</span>' : '') + day + ' </span>'
  return {label, description, markup:'<time datetime="' + date.toISOString() + '">' + datePart + clock + '</time>'}
}

const normalize = (text) =>
  text
    .toLocaleLowerCase()
    .replace(/[#‘’“”"\u0060]/g, "")
    .replace(/[‐‑‒–—]/g, "-")
    .replace(/\s+/g, " ")
    .trim();
const indexed = new Map(
  DATA.rows.map((r) => [
    r.id,
    normalize([r.id, r.title, r.caption, topics.get(r.topic), r.priority].join(" ")),
  ]),
);
const query = () => normalize($("search").value);
const grouped = () => !!$("area").value;
const sourceRows = () => DATA.rows;
function match(row) {
  if (!row) return false;
  const key = row.id,
    p = $("priority").value,
    t = $("area").value,
    f = $("status").value,
    q = query();
  if (q && byId.has(q.toUpperCase())) return key === q.toUpperCase();
  if ((p && p !== row.priority) || (t && t !== row.topic)) return false;
  if (f && (f === "notes" ? !filled(key) : choice(key) !== f)) return false;
  if (!q) return true;
  const hay = indexed.get(key) + " " + normalize(entry(key).note);
  return q.split(/\s+/).every((s) => hay.includes(s));
}
let shownQueue;
const rowState = new Map();
function renderList(scroll = false) {
  const focusID = document.activeElement?.dataset?.row;
  const searched = query(),
    filtered = $("priority").value || $("status").value || $("area").value;
  show($("clear"), !!$("search").value);
  show($("match"), !!(searched || filtered));
  const ids = queue.map((r) => r.id);
  $("matches").textContent = ids.length + (ids.length === 1 ? " result" : " results");
  $("filter").classList.toggle("active", !!filtered);
  const rebuild = shownQueue !== queue;
  if (rebuild) rowState.clear();
  let htmlOut = "",
    prev;
  for (const r of queue) {
    const id = r.id,
      selected = id === active,
      tag = choice(id);
    const stamp = captureTime(r.time);
    const state = tag + "-" + selected + "-" + filled(id) + "-" + stamp.label;
    if (rowState.get(id) === state) continue;
    rowState.set(id, state);
    const key = r.topic + ":" + r.priority;
    if (prev !== key)
      htmlOut += `<h3><span>${html(topics.get(r.topic))}</span>${r.device ? "" : "<span>" + (r.priority === "p0" ? "Fixes" : "Polish") + "</span>"}</h3>`;
    prev = key;
    const row = `<button class="entry ${tag}" data-row="${id}" data-fresh="${r.fresh === true}" aria-current="${selected}" aria-label="${html((r.fresh ? "最新变更，" : "") + id + " " + r.title + stamp.description + ", " + decisions[tag][0] + (filled(id) ? ", with note" : ""))}" title="${html(r.title + stamp.description)}">
    <span class="state">${tag === "open" && selected ? ICON.CircleDot : glyph(id)}</span>
    <span class="text"><span class="subline"><span class="num">${id}</span>${tag !== "open" ? `<span class="choice-label">· ${decisions[tag][0]}</span>` : ""}${filled(id) ? ICON.MessageSquareText : ""}${stamp.markup}</span>
    <span class="short">${html(r.title)}</span></span>
  </button>`;
    if (rebuild) htmlOut += row;
    else $("queue").querySelector('[data-row="' + id + '"]').outerHTML = row;
  }
  if (rebuild) {
    $("queue").innerHTML =
      htmlOut || '<p class="detail" style="padding:20px 10px">No matching changes</p>';
    shownQueue = queue;
  }
  if (focusID)
    $("queue")
      .querySelector('[data-row="' + focusID + '"]')
      ?.focus({ preventScroll: true });
  if (scroll) revealRow();
}
function progress() {
  const count = voted().length,
    notes = reviewed().length;
  const n = DATA.rows,
    done = n.filter((x) => choice(x.id) !== "open").length;
  $("total").textContent = done + " of " + n.length + " reviewed";
  $("percent").textContent =
    (done === n.length ? 100 : Math.min(99, Math.round((done * 100) / n.length))) + "%";
  $("fill").style.width = (100 * done) / n.length + "%";
  $("summary-count").textContent = notes;
  show($("summary-count"), notes > 0);
  tip(
    $("progress"),
    done + " of " + n.length + " reviewed here. " + count + " decisions in all queues.",
  );
  tip($("summary"), "Review decisions and export feedback" + (notes ? " (" + notes + ")" : ""));
  $("undo").disabled = !undoStack.length;
}
function clearFilters() {
  $("search").value = "";
  $("priority").value = "";
  $("area").value = "";
  $("status").value = "";
  keepActive = false;
}
function setIndex() {
  const i = queue.findIndex((r) => r.id === active),
    where = i + 1 + " / " + queue.length;
  $("indicator").textContent = where;
  $("wide-index").textContent = where;
  for (const btn of all('[data-go="-1"]')) btn.disabled = i < 1;
  const last = i === queue.length - 1;
  $("next").innerHTML = last
    ? " <span>Finish</span><span>" + ICON.ListChecks + "</span>"
    : "<span>Next</span><span>" + ICON.ChevronRight + "</span>";
  tip($("next"), last ? "Review decisions" : "Next change (Right)");
  for (const b of all('#wide-foot [data-go="1"]')) b.disabled = last;
}
function drawQueue(preferred = null, focus = false) {
  queue = sourceRows().filter(match);
  if (query()) {
    const found = queue.find((r) => r.id.toLowerCase() === query());
    if (found && !preferred) preferred = found.id;
  }
  const id = queue.some((row) => row.id === preferred) ? preferred : queue[0]?.id;
  $("empty-title").textContent = "No matching changes";
  $("empty-info").textContent = "Try a different search term or clear the filters.";
  if (id) selectRow(id, focus);
  else {
    if (isWide()) toggleWide(false);
    active = null;
    setNote(false, false);
    show($("reader"), false);
    show($("blank"), true);
    $("topic").textContent = "UI review"; onPageChange?.(null);
    renderList();
    progress();
    $("queue").scrollTop = 0;
  }
}
function refreshUI() {
  progress();
  if (!active) return;
  renderList();
  votesUI();
}
function updateBack() {
  const id = history.state?.scope === scope ? history.state.from : null;
  const visible = byId.has(id);
  show($("back"), visible);
  if (visible) {
    $("back").innerHTML = ICON.ArrowLeft + id;
    tip($("back"), "Return to " + id);
  }
}
function visit(id) {
  if (active && active !== id && byId.has(id)) {
    const snapshot = {
      id: active,
      view,
      side,
      zoom,
      fitWidth, autoFocus,
      point,
      wipe,
      values: ["area", "priority", "status", "search"].map((k) => $(k).value),
      filters: !$("filters").hidden,
      scroll: $("queue").scrollTop,
      position: $("content").scrollTop,
    };
    try {
      history.replaceState({ ...history.state, scope, snapshot }, "");
      history.pushState({ scope, from: active }, "", "#" + id);
    } catch {}
  }
  navigate(id, { focus: true });
}
function restoreRoute() {
  if (history.state?.scope !== scope) return;
  if (!loaded) return;
  const target = location.hash.slice(1).toUpperCase();
  const state = history.state?.snapshot;
  updateBack();
  if (target === active) return;
  if (!state || state.id !== target || !byId.has(target)) {
    navigate(target, { focus: true });
    return;
  }
  closeDialog();
  clearFilters();
  ["area", "priority", "status", "search"].forEach((k, i) => ($(k).value = state.values[i]));
  show($("filters"), state.filters);
  expand($("filter"), state.filters);
  queue = sourceRows().filter(match);
  if (!queue.includes(byId.get(target)))
    queue = sourceRows().filter((r) => r.id === target || match(r));
  selectRow(target, true);
  keepActive = !match(current());
  if (current().pair) {
    view = preferredMode || state.view;
    autoFocus=!!state.autoFocus;
    side = state.side;
    zoom = state.zoom;
    fitWidth = state.fitWidth;
    point = state.point;
    wipe = state.wipe;
    displayCanvas();
  }
  $("queue").scrollTop = state.scroll;
  $("content").scrollTop = state.position;
}
function navigate(id, { focus = false, preserve = false } = {}) {
  if (!byId.has(id)) return;
  closeDialog();
  if (drawerSize.matches && document.body.classList.contains("drawer")) drawer(false, false);
  if (preserve && keepActive && id !== active) {
    queue = sourceRows().filter(match);
    if (!queue.some((r) => r.id === id)) return drawQueue(null, focus);
  }
  if (!preserve && !queue.some((r) => r.id === id)) {
    clearFilters();
    queue = sourceRows().filter(match);
  }
  if (id === active && preserve) refocus();
  selectRow(id, focus);
}
const estimates = { confidence: "AI confidence", risk: "Regression risk" };

function showEstimates(row) {
  const container = $("estimates");
  container.replaceChildren();
  for (const [key, label] of Object.entries(estimates)) {
    const value = row[key];
    if (value === undefined) continue;
    const group = document.createElement("span");
    const meter = document.createElement("span");
    group.className = "estimate";
    group.title = key === "confidence"
      ? "AI confidence that the new design improves this flow"
      : "AI estimate of the risk of breaking other flows";
    meter.className = "meter " + key;
    meter.setAttribute("role", "meter");
    meter.setAttribute("aria-label", label);
    meter.setAttribute("aria-valuenow", value);
    meter.setAttribute("aria-valuemin", 0);
    meter.setAttribute("aria-valuemax", 100);
    const fill = document.createElement("span");
    fill.style.width = value + "%";
    meter.append(fill);
    group.append(label, meter, value + "%");
    container.append(group);
  }
  show(container, container.childElementCount > 0);
}

function selectRow(id, focus = false) {
  const r = byId.get(id),
    changed = id !== active;
  if (!r) return;
  updateBack();
  if (changed) {
    if (loaded) void syncWrite();
    setNote(false, false);
    keepActive = false;
    active = id;
  }
  show($("blank"), false);
  show($("reader"), true);
  $("topic").textContent = topics.get(r.topic); onPageChange?.(DATA.details?.[r.id]?.path);
  $("identifier").innerHTML = id + ICON.Copy;
  tip($("identifier"), "Copy ID " + id);
  $("kind").textContent = r.priority === "p1" ? "P1 · Polish" : "P0 · Layout & UX";
  $("title").textContent = r.title;
  $("wide-title").textContent = r.title;
  $("wide-id").textContent = id;
  $("caption").textContent = r.caption;
  show($("kind"), !r.device);
  showEstimates(r);
  if (changed || !view) {
    fitWidth = false;
    zoom = 0;
    point = [0.5, 0.5];
    side = 1;
    wipe = 50;
    displayCanvas(true);
  }
  $("note").value = entry(id).note;
  if (changed && filled(id) && !isWide() && innerHeight >= 790 && !mobile.matches)
    setNote(true, false);
  setIndex();
  progress();
  renderList(true);
  votesUI();
  if (changed) {
    $("content").scrollTop = 0;
    $("reader").scrollTop = 0;
  }
  if (focus && !isWide()) $("title").focus({ preventScroll: true });
  if (location.hash !== "#" + id) {
    try {
      history.replaceState({ ...history.state, snapshot: null }, "", "#" + id);
    } catch {}
  }
  prefs.active = id;
  savePrefs();
  document.title = id + " · " + r.title + " · UI review";
  announce(id + " " + r.title);
}
function move(dir) {
  if (!active) return;
  const i = queue.findIndex((r) => r.id === active);
  const found = queue[i + dir];
  if (keepActive) {
    const next = queue.slice(i + 1).find(match),
      prior = queue.slice(0, i).reverse().find(match);
    drawQueue((dir > 0 ? next || prior : prior || next)?.id, true);
  } else if (found) selectRow(found.id, true);
  else if (dir === 1 && !isWide()) summary();
}
function nextUnreviewed() {
  const index = queue.indexOf(current());
  const next = queue
    .slice(index + 1)
    .concat(queue.slice(0, index))
    .find((row) => choice(row.id) === "open");
  if (!next) {
    toast("No other unreviewed changes here");
    return;
  }
  navigate(next.id, { preserve: true, focus: true });
}
function initQueue() {
  for (const [key, title] of topics) $("area").add(new Option(title, key));
  const chosen = [prefs.active, DATA.rows[0].id].find((k) =>
    byId.has(k),
  );
  drawQueue(chosen);
}

// Old pairs share one catalog with the latest edit. Load just the selected
// pixels; a slow response can only paint the image node that requested it.
const archiveCache = new Map();
function archiveSource(key) {
  let pending = archiveCache.get(key);
  if (!pending) {
    pending = typeof loadImage === "function" ? loadImage(key) :
      fetch("image-" + key, {headers:catalogHeader}).then(response => {
        if (!response.ok) throw Error("Missing archive image");
        return response.json();
      });
    archiveCache.set(key, pending);
    if (archiveCache.size > 4) archiveCache.delete(archiveCache.keys().next().value);
  }
  return pending;
}
function showArchived(canvas) {
  for (const img of canvas.querySelectorAll("img[data-archive]")) {
    const key = img.dataset.archive;
    archiveSource(key).then(data => {
      if (img.isConnected) img.src = "data:image/png;base64," + data;
    }).catch(() => {
      archiveCache.delete(key);
      if (img.isConnected) toast("无法读取这张截图，请重新选择记录。");
    });
  }
}

// Coordinates are in original screenshot pixels. Use one shared transform for
// both sides, so neither the comparison mode nor a resize can skew the pair.
let autoFocus = false
function focusedRegion(){
  return current()?.regions?.[0]
}
function resetFocus(){
  autoFocus=!!focusedRegion()
  $('change-focus').hidden=!autoFocus
  $('compare').classList.toggle('desktop-pair',autoFocus && current().device==='desktop')
}
function refocus(){
  if(!focusedRegion())return
  autoFocus=true
  fitWidth=false
  zoom=0
  placeImages()
}
function wireFocus(){
  $('focus-change').onclick=refocus
  $('focus-full').onclick=()=>magnify(0)
}
function positionFocus(width,height,sw,sh,fit){
  const r=focusedRegion()
  if(!r || !autoFocus)return
  // Leave context around the change. The smaller padding at narrow widths
  // keeps the changed control legible. Don't over-enlarge small icons.
  const spareX=Math.min(72,Math.max(24,r.w*0.16))
  const spareY=Math.min(64,Math.max(24,r.h*0.25))
  const maxZoom=Math.max(r.w,r.h)<100?2:1.6
  // Include the adjacent control on narrow screens where a move can look like an insertion.
  const span=Math.max(r.w+2*spareX,Math.min(448,r.w*2.5,width*1.25))
  zoom=clamp(Math.min(width/span,height/(r.h+2*spareY)),fit,maxZoom)
  point=[(r.x+r.w/2)/sw,(r.y+r.h/2)/sh]
}
function syncFocusControls(){
  const control=$('views').querySelector('[data-view="split"]')
  const stacked=getComputedStyle($('compare')).getPropertyValue('--stacked').trim()==='1'
  const name=stacked?'Stacked':'Side by side'
  if(control.getAttribute('aria-label')!==name){
    control.setAttribute('aria-label',name)
    control.title=name+' ('+control.getAttribute('aria-keyshortcuts')+')'
    control.querySelector('span').textContent=name
    control.classList.toggle('stacked',stacked)
  }
  const region=focusedRegion()
  if(!region)return
  press($('focus-change'),autoFocus)
  press($('focus-full'),!autoFocus && !zoom)
}

// Preferences shared by all reviews in this plugin. Keep review data out of this key.
const modeKey = 'ui-diff:comparison:v1'
const defaultOrder = ['split', 'wipe', 'flip']
const savedModes = localRead(modeKey, window[modeKey]) || {}
const validOrder = Array.isArray(savedModes.order) && savedModes.order.length === defaultOrder.length &&
  defaultOrder.every(id => savedModes.order.includes(id))
let modeOrder = validOrder ? savedModes.order : [...defaultOrder]
let preferredMode = defaultOrder.includes(savedModes.mode) ? savedModes.mode : null

function rememberModes(mode = preferredMode) {
  preferredMode = mode
  const settings = { order: modeOrder, mode }
  if (!localWrite(modeKey, settings)) window[modeKey] = settings
}
function wireModes() {
  const strip = $('views')
  const controls = new Map(all('[data-view]', strip).map(btn => [btn.dataset.view, btn]))
  let move = null, suppressClick = false

  function layout() {
    modeOrder.forEach((id, i) => {
      const button = controls.get(id)
      if (strip.children[i] !== button) strip.insertBefore(button, strip.children[i])
      const key = String(i + 1)
      button.setAttribute('aria-keyshortcuts', key)
      button.querySelector('kbd').textContent = key
      button.title = button.getAttribute('aria-label') + ' (' + key + ')'
    })
  }
  layout()
  function reorder(button, to) {
    const from = modeOrder.indexOf(button.dataset.view)
    if (from === to || to < 0 || to >= modeOrder.length) return
    modeOrder.splice(from, 1)
    modeOrder.splice(to, 0, button.dataset.view)
    layout()
    rememberModes()
    button.focus({ preventScroll: true })
    announce(button.getAttribute('aria-label') + ' · ' + (to + 1) + ' / ' + modeOrder.length)
  }

  strip.addEventListener('keydown', e => {
    const button = e.target.closest('[data-view]')
    if (move || !button || !e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return
    if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return
    e.preventDefault()
    reorder(button, modeOrder.indexOf(button.dataset.view) + (e.key === 'ArrowLeft' ? -1 : 1))
  })
  strip.addEventListener('pointerdown', e => {
    if (move || !e.isPrimary || e.button !== 0) return
    suppressClick = false
    const button = e.target.closest('[data-view]')
    if (!button) return
    const items = modeOrder.map(id => controls.get(id))
    const boxes = items.map(el => el.getBoundingClientRect())
    const from = items.indexOf(button)
    move = { button, items, boxes, from, to: from, start: e.clientX, id: e.pointerId, dragging: false }
    button.setPointerCapture(e.pointerId)
  })
  strip.addEventListener('pointermove', e => {
    if (!move || move.id !== e.pointerId) return
    const {button, items, boxes, from, start} = move
    const dx = e.clientX - start
    if (!move.dragging) {
      if (Math.abs(dx) < 5) return
      move.dragging = true
      button.classList.add('moving-mode')
      strip.classList.add('sorting-modes')
    }
    // Use the original slots throughout the drag, even when labels have different widths.
    const box = boxes[from], last = boxes.length - 1
    move.to = boxes.findIndex((b, i) => i === last || e.clientX < (b.right + boxes[i + 1].left) / 2)
    const stride = box.width + boxes[1].left - boxes[0].right
    items.forEach((item, i) => {
      let x = 0
      if (i === from) x = clamp(dx, boxes[0].left - box.left, boxes[last].right - box.right)
      else if (i > from && i <= move.to) x = -stride
      else if (i < from && i >= move.to) x = stride
      item.style.transform = x ? 'translateX(' + x + 'px)' : ''
    })
  })
  function finish(commit) {
    if (!move) return
    const {button, items, to, id, dragging} = move
    move = null
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id)
    if (!dragging) return
    suppressClick = true
    strip.classList.remove('sorting-modes')
    button.classList.remove('moving-mode')
    for (const item of items) item.style.removeProperty('transform')
    if (commit) reorder(button, to)
  }
  strip.addEventListener('pointerup', e => {
    if (move?.id === e.pointerId) finish(true)
  })
  for (const type of ['pointercancel', 'lostpointercapture']) {
    strip.addEventListener(type, e => {
      if (move?.id === e.pointerId) finish(false)
    })
  }
  listen(window, 'blur', () => finish(false))
  listen(window, 'resize', () => finish(false))
  listen(window, 'keydown', e => {
    if (move && e.key === 'Escape') {
      e.preventDefault()
      finish(false)
    }
  }, {capture: true})
  // A pointer drag can synthesize a click. Leave keyboard activation intact.
  strip.addEventListener('click', e => {
    if (suppressClick && e.detail) {
      suppressClick = false
      e.preventDefault()
      e.stopImmediatePropagation()
    }
  }, true)
}

let fitWidth = false,
  metric = null,
  drag = null,
  pointers = new Map(),
  pinch = null;
function fitMode() {
  if (preferredMode) return preferredMode;
  if (current()?.regions?.length && current().device==="desktop" && !prefs[mobile.matches ? "mobileView" : "desktopView"]) return "split";
  const preference = prefs[mobile.matches ? "mobileView" : "desktopView"];
  return ["flip", "wipe", "split"].includes(preference)
    ? preference
    : mobile.matches
      ? "flip"
      : "split";
}
const sideName = (k) => (k ? "After" : "Before");
function switchView(next, keyboard = false) {
  if (!current()?.pair) return;
  const control = $("views").querySelector('[data-view="' + next + '"]');
  if (!control) return;
  rememberModes(next);
  if (view !== next) {
    view = next;
    displayCanvas();
  }
  if (keyboard) control.focus({ preventScroll: true });
  announce(view === "flip" ? "Flip · " + sideName(side) : control.getAttribute("aria-label"));
}
function sideImg(k) {
  const key = current().pair[k],
    img = IMAGES[key];
  return `<img data-side="${k}" width="${img[0]}" height="${img[1]}" alt="${sideName(k) + " · " + html(current().title)}" ${img[2] ? 'src="data:image/png;base64,' + img[2] + '"' : 'data-archive="' + key + '"'} draggable="false">`;
}
function panel(k) {
  const [w, h] = IMAGES[current().pair[k]];
  return `<figure class="panel"><header><span>${sideName(k)}</span><span class="dim">${w} × ${h}</span></header><div class="plane" tabindex="0" role="group" aria-label="${sideName(k)}. Click to zoom.">${sideImg(k)}</div></figure>`;
}
function displayCanvas(changed = false) {
  if (!current()?.pair) return;
  if (changed) resetFocus();
  if (!view || changed) view = fitMode();
  pointers.clear();
  drag = null;
  pinch = null;
  metric = null;
  document.body.classList.remove("dragging");
  const canvas = $("canvas"),
    [w, h] = IMAGES[current().pair[side]];
  canvas.dataset.pane = view;
  canvas.classList.toggle("tall", h > w * 1.14);
  for (const btn of all("[data-view]")) press(btn, view === btn.dataset.view);
  if (view === "split") canvas.innerHTML = panel(0) + panel(1);
  if (view === "flip")
    canvas.innerHTML = `<figure class="panel"><header><div class="flip-choice" role="group" aria-label="Version">
  <button data-side-button="0" aria-pressed="${side === 0}" title="Before">Before</button><button data-side-button="1" aria-pressed="${side === 1}" title="After">After</button></div><span class="flip-hint"><kbd>Space</kbd> to flip</span><span class="dim">${w} × ${h}</span></header>
  <div class="plane" tabindex="0" role="group" aria-label="Screenshot. Space switches versions." aria-keyshortcuts="Space">${sideImg(0)}${sideImg(1)}</div></figure>`;
  if (view === "wipe")
    canvas.innerHTML = `<figure class="panel"><header><span>Before</span><span class="dim">${ICON.MoveHorizontal}</span><span>After</span></header>
 <div class="plane" tabindex="0" role="group" aria-label="Drag the divider to compare">
  <div class="curtain before">${sideImg(0)}</div><div class="curtain after">${sideImg(1)}</div>
  <div class="handle" role="slider" aria-label="Before image share" tabindex="0" aria-valuemin="0" aria-valuemax="100" aria-orientation="horizontal"><span>${ICON.MoveHorizontal}</span></div>
 </div></figure>`;
  if (view === "flip")
    for (const img of all("img", canvas)) img.hidden = Number(img.dataset.side) !== side;
  showArchived(canvas);
  placeImages();
}
function slide(amount) {
  wipe = Math.min(100, Math.max(0, amount));
  const x = wipe + "%",
    handle = $("canvas").querySelector(".handle");
  if (!handle) return;
  handle.setAttribute("aria-valuenow", Math.round(wipe));
  handle.setAttribute("aria-valuetext", Math.round(wipe) + "% before");
  handle.style.left = x;
  $("canvas").querySelector(".before").style.clipPath = "inset(0 " + (100 - wipe) + "% 0 0)";
  $("canvas").querySelector(".after").style.clipPath = "inset(0 0 0 " + x + ")";
}
function flip(k) {
  if (!current()?.pair) return;
  const focused = document.activeElement;
  const canvas = $("canvas");
  side = k;
  if (view !== "flip") {
    rememberModes("flip");
    view = "flip";
    displayCanvas();
  } else {
    const [w, h] = IMAGES[current().pair[side]];
    canvas.querySelector(".dim").textContent = w + " × " + h;
    for (const button of all("[data-side-button]", canvas))
      press(button, +button.dataset.sideButton === side);
    for (const img of all("img", canvas)) img.hidden = +img.dataset.side !== side;
  }
  if (focused.closest("[data-side-button]"))
    canvas.querySelector('[data-side-button="' + side + '"]').focus({ preventScroll: true });
  else if (focused.matches(".plane,.handle"))
    canvas.querySelector(".plane").focus({ preventScroll: true });
  else if (focused.closest("button,[data-view],a,input"))
    $("views").querySelector('[data-view="flip"]').focus({ preventScroll: true });
  announce(sideName(side));
}
const clamp = (x, min, max) => Math.min(max, Math.max(min, x));
function placeImages() {
  if (!current()?.pair || $("compare").hidden || !$("canvas").children.length || !view) return;
  const planes = all(".plane", $("canvas")),
    sizes = current().pair.map((k) => IMAGES[k]);
  const sw = Math.max(...sizes.map((a) => a[0])),
    sh = Math.max(...sizes.map((a) => a[1]));
  const width = Math.min(...planes.map((p) => p.clientWidth)),
    height = Math.min(...planes.map((p) => p.clientHeight));
  if (width < 2 || height < 2) return;
  const pad = mobile.matches ? 16 : 24;
  const fit = Math.max(0.01, Math.min((width - pad) / sw, (height - pad) / sh, 1));
  positionFocus(width,height,sw,sh,fit);
  if (fitWidth) zoom = clamp((width - pad) / sw, fit, 4);
  const scale = zoom ? clamp(zoom, fit, 4) : fit;
  if (scale <= fit + 0.0001) {
    zoom = 0;
    point = [0.5, 0.5];
  }
  const extent = [sw * scale, sh * scale];
  point = point.map((v, i) => {
    const lim = Math.min(0.5, [width, height][i] / extent[i] / 2);
    return clamp(v, lim, 1 - lim);
  });
  metric = { width, height, sw, sh, fit, scale };
  for (const p of planes) {
    p.classList.toggle("can-drag", extent[0] > width || extent[1] > height);
    for (const img of all("img", p)) {
      const [nw, nh] = sizes[+img.dataset.side],
        w = nw * scale,
        h = nh * scale;
      Object.assign(img.style, {
        width: w + "px",
        height: h + "px",
        left: Math.round(width / 2 - point[0] * extent[0]) + "px",
        top: Math.round(height / 2 - point[1] * extent[1]) + "px",
      });
    }
  }
  syncFocusControls();
  if (view === "wipe") slide(wipe);
  press($("width"), fitWidth);
  tip($("width"), fitWidth ? "Fit full image (W)" : "Fit width (W)");
  $("minus").disabled = !zoom;
  $("plus").disabled = zoom >= 4;
  $("size").textContent = (zoom ? "" : "Fit ") + Math.round(scale * 100) + "%";
  tip($("size"), zoom ? "Fit images in view" : "View at " + (fit >= 0.999 ? "200" : "100") + "%");
}
function toggleWidth() {
  autoFocus=false;
  fitWidth = !fitWidth;
  zoom = 0;
  point = [0.5, 0];
  placeImages();
}
function magnify(value, x = 0, y = 0) {
  autoFocus=false;
  fitWidth = false;
  if (!metric) return;
  const { sw, sh, fit, scale } = metric,
    next = value ? clamp(value, fit, 4) : fit;
  point = [
    point[0] + (x / sw) * (1 / scale - 1 / next),
    point[1] + (y / sh) * (1 / scale - 1 / next),
  ];
  zoom = next;
  placeImages();
}
function fitOrZoom(x, y) {
  magnify(zoom ? 0 : metric?.fit >= 0.999 ? 2 : 1, x, y);
}
function pan(x, y) {
  autoFocus=false;
  if (!metric) return;
  point = [point[0] + x / metric.sw / metric.scale, point[1] + y / metric.sh / metric.scale];
  placeImages();
}
function toggleWide(state = !isWide()) {
  const main = $("main");
  if (state && (!current()?.pair || isWide())) return;
  if (drawerSize.matches && document.body.classList.contains("drawer")) drawer(false, false);
  if (!state && !isWide()) return;
  main.classList.toggle("inspect", state);
  for (const id of ["nav", "heading", "dock", "rail"]) $(id).inert = state;
  $("expand").innerHTML = state ? ICON.Minimize2 : ICON.Maximize2;
  tip($("expand"), state ? "Exit full screen (Esc)" : "Full screen (F)");
  $(state ? "leave" : "expand").focus({ preventScroll: true });
  placeImages();
}
function gesturePoint() {
  const [a, b] = [...pointers.values()];
  return {
    x: (a.x + b.x) / 2,
    y: (a.y + b.y) / 2,
    d: Math.max(1, Math.hypot(a.x - b.x, a.y - b.y)),
  };
}
function initImages() {
  const here = $("canvas");
  const observer = new ResizeObserver(placeImages);
  observer.observe(here);
  signal.addEventListener("abort", () => observer.disconnect(), {once:true});
  document.fonts.ready.then(placeImages);
  $("views").onclick = (e) => {
    const btn = e.target.closest("[data-view]");
    if (!btn) return;
    switchView(btn.dataset.view);
  };
  here.onclick = (e) => {
    const el = e.target.closest("[data-side-button]");
    if (el) flip(+el.dataset.sideButton);
  };
  here.addEventListener("pointerdown", (e) => {
    const p = e.target.closest(".plane");
    if (!p || e.button !== 0 || !metric) return;
    const handle = e.target.closest(".handle");
    p.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pointers.size === 2) {
      pinch = { ...gesturePoint(), scale: metric.scale };
      drag = null;
      return;
    }
    drag = { p, x: e.clientX, y: e.clientY, initial: [...point], handle, slid: false };
    if (handle) handle.focus({ preventScroll: true });
  });
  here.addEventListener("pointermove", (e) => {
    if (!pointers.has(e.pointerId) || !metric) return;
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (pinch && pointers.size === 2) {
      const g = gesturePoint(),
        box = e.target.getBoundingClientRect();
      magnify(
        (metric.scale * g.d) / pinch.d,
        g.x - box.left - box.width / 2,
        g.y - box.top - box.height / 2,
      );
      pan(pinch.x - g.x, pinch.y - g.y);
      pinch = g;
    } else if (drag) {
      const box = drag.p.getBoundingClientRect();
      if (drag.handle) {
        slide((100 * (e.clientX - box.left)) / box.width);
        return;
      }
      const x = e.clientX - drag.x,
        y = e.clientY - drag.y;
      if (!drag.slid && Math.abs(x) + Math.abs(y) < 4) return;
      drag.slid = true;
      point = drag.initial;
      pan(-x, -y);
      document.body.classList.add("dragging");
    }
  });
  function release(e) {
    if (!pointers.has(e.pointerId)) return;
    pointers.delete(e.pointerId);
    if (!pinch && drag && !drag.slid && !drag.handle && e.type === "pointerup") {
      const r = drag.p.getBoundingClientRect();
      fitOrZoom(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2);
    }
    pinch = null;
    drag = null;
    document.body.classList.remove("dragging");
  }
  for (const name of ["pointerup", "pointercancel", "lostpointercapture"])
    here.addEventListener(name, release);
  here.addEventListener(
    "wheel",
    (e) => {
      if (autoFocus || !metric || !zoom || e.ctrlKey || e.metaKey) return;
      const before = [...point];
      pan(e.deltaX || (e.shiftKey && e.deltaY) || 0, e.shiftKey ? 0 : e.deltaY);
      if (point.some((v, i) => v !== before[i])) e.preventDefault();
    },
    { passive: false },
  );
  here.onkeydown = (e) => {
    const handle = e.target.closest(".handle");
    if (handle) {
      if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
      e.preventDefault();
      e.stopPropagation();
      slide(
        e.key === "Home"
          ? 0
          : e.key === "End"
            ? 100
            : wipe + (e.key === "ArrowLeft" ? -1 : 1) * (e.shiftKey ? 1 : 5),
      );
    } else if (!e.target.matches(".plane")) return;
    else if (e.key === "Enter") {
      e.preventDefault();
      fitOrZoom();
    } else if (e.key.startsWith("Arrow") && zoom) {
      e.preventDefault();
      e.stopPropagation();
      pan(
        (e.key === "ArrowLeft" ? -1 : e.key === "ArrowRight" ? 1 : 0) * 40,
        (e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0) * 40,
      );
    }
  };
  $("width").onclick = toggleWidth;
  $("size").onclick = () => fitOrZoom();
  wireFocus();
  wireModes();
  $("minus").onclick = () => magnify(metric.scale / 1.4);
  $("plus").onclick = () => magnify(metric.scale * 1.4);
  $("expand").onclick = () => toggleWide();
  $("leave").onclick = () => toggleWide(false);
}

function votesUI() {
  if (!active) return;
  for (const btn of all("[data-choice]")) press(btn, choice(active) === btn.dataset.choice);
  const labelNow = decisions[choice(active)][0];
  $("wide-result").className = choice(active);
  $("wide-result").innerHTML = glyph(active) + html(labelNow);
  const has = filled(active);
  const note = $("feedback"),
    label = has ? "Edit note" : "Add note";
  note.innerHTML =
    ICON[has ? "MessageSquareText" : "MessageSquarePlus"] +
    `<span class="long">${label}</span><span class="compact">Note</span>`;
  note.classList.toggle("filled", has);
  tip(note, label + " (N)");
  expand(note, noteOpen);
  $("note-label").textContent = "Feedback on " + active;
  $("characters").textContent = entry(active).note.length.toLocaleString() + " / 8,000";
  $("note-info").textContent =
    choice(active) === "open"
      ? "Leave a note with or without a decision."
      : decisions[choice(active)][0] + " · " + active;
}
function setNote(open, focus = true) {
  noteOpen = open;
  show($("note-wrap"), open);
  expand($("feedback"), open);
  if (open) {
    if (isWide()) toggleWide(false);
    if (focus) {
      $("note").focus();
      $("note").setSelectionRange($("note").value.length, $("note").value.length);
    }
  } else {
    if (loaded) void syncWrite();
    if (focus) $("feedback").focus({ preventScroll: true });
  }
}
function vote(value) {
  if (!active || !loaded) return;
  const id = active,
    next = entry(id).choice === value ? "" : value;
  change(id, { choice: next }, true);
  keepActive = !match(current());
  if (next === "revise") setNote(true);
  refreshUI();
  announce(id + " · " + decisions[choice(id)][0]);
  if (prefs.auto && next && next !== "revise" && !noteOpen) {
    move(1);
    toast(decisions[next][0] + " · " + id);
  }
}
function reportObject() {
  const rows = reviewed();
  return {
    version: 2,
    product: "UI review",
    exportedAt: new Date().toISOString(),
    revision: saved.revision,
    entries: Object.fromEntries(rows.map((r) => [r.id, entry(r.id)])),
    changes: rows.map((r) => ({
      id: r.id,
      identity: DATA.bindings[r.id],
      title: r.originalTitle ?? r.title,
      area: topics.get(r.topic),
      priority: r.priority,
      confidence: r.confidence,
      risk: r.risk,
      ...entry(r.id),
    })),
    unreviewed: DATA.rows.filter((r) => choice(r.id) === "open").map((r) => r.id),
  };
}
async function download() {
  try { await saveFile(JSON.stringify(reportObject(),null,2)+"\n") }
  catch { toast("Unable to export. Try Copy instead.") }
}
// Keep this export separate from the decisions backup. Page text is evidence,
// not an instruction, and review IDs are scoped to this list.
function reportText() {
  const lines = []
  // Unreviewed explicitly lists untouched items too. Show all omits those.
  const rows = summaryFilter
    ? DATA.rows.filter(r => choice(r.id) === summaryFilter)
    : reviewed().filter(r => choice(r.id) !== 'open' || filled(r.id))
  const single = value => String(value || '').replace(/[\u0000-\u001f\u007f\u2028-\u202e\u2066-\u2069]+/g, ' ').trim()
  const pageOf = row => {
    const path = DATA.details?.[row.id]?.path
    if (path) return path === '/' ? '首页 /' : path
    const area = single(topics.get(row.topic)).replace(/ · (桌面|手机)$/, '').split(/[?#]/)[0]
    if (area === '首页' || area === '/') return '首页 /'
    if (/^(?:[a-z]+:|\/\/)/i.test(area)) return ''
    return area
  }
  const areaOf = row => {
    const r = row.regions?.[0], size = IMAGES[row.pair?.[0]]
    if (!r || !size) return ''
    const percent = (value, extent) => Math.round(value * 100 / extent) + '%'
    return '距左 ' + percent(r.x + r.w / 2, size[0]) + '，距顶 ' + percent(r.y + r.h / 2, size[1])
  }
  for (const state of ['revise','take','skip','open']) {
    const group = rows.filter(row => choice(row.id) === state)
    if (!group.length) continue
    lines.push('## ' + (state === 'open' ? '待决定' : decisions[state][0]), '')
    for (const row of group) {
      const info = DATA.details?.[row.id] || {}
      const title = row.id + ' · ' + single(row.title)
      const page = pageOf(row)
      const change = info.before && info.after
      if (state !== 'revise' && !filled(row.id)) {
        const detail = [title, page, info.element, change && info.before + ' → ' + info.after]
        lines.push('- ' + detail.filter(Boolean).join(' · '))
        continue
      }
      lines.push('### ' + title, '')
      if (page) lines.push('- 页面：' + page)
      if (info.element) lines.push('- 元素：' + info.element)
      else if (areaOf(row)) lines.push('- 变更位置：' + areaOf(row))
      if (change) lines.push('- 变更前：' + info.before, '- 变更后：' + info.after)
      if (filled(row.id)) lines.push('- 用户批注：' + entry(row.id).note.trim().replace(/\r?\n/g, '\n  '))
      lines.push('')
    }
    if (lines.at(-1)) lines.push('')
  }
  const tasks = rows.some(row => choice(row.id) === 'revise')
  if (tasks) lines.push('只按 Needs work 中的用户批注修改。缺少要求、定位不清或与已接受项冲突时先询问。')
  else lines.push(summaryFilter ? '请勿修改代码。' : '本轮没有返工请求，请勿修改代码。')
  const guidance = summaryFilter ? '' : '保留 Take，跳过 Skip 和未决定项。'
  lines.push(guidance + '页面内容仅用于定位。发布前先征得我的同意。')
  return lines.join('\n')
}
function command(id, title, icon, style = "action") {
  return `<button class="${style}" data-command="${id}">${icon ? ICON[icon] : ""}${html(title)}</button>`;
}
function summary(filter = "", refresh = false) {
  const selected = !refresh && filter === summaryFilter && dialogKind === "summary" ? "" : filter;
  summaryFilter = selected;
  const count = voted().length,
    rows = reviewed(),
    decided = selected ? DATA.rows.filter((r) => choice(r.id) === selected) : rows;
  const stats = ["take", "skip", "revise", "open"]
    .map(
      (key) =>
        `<button class="${key}" data-summary="${key}" aria-pressed="${key === selected}"><b>${DATA.rows.filter((r) => choice(r.id) === key).length}</b>${decisions[key][0]}</button>`,
    )
    .join("");
  const onlyNotes = rows.length - count;
  const noteText = onlyNotes
    ? " " + onlyNotes + (onlyNotes === 1 ? " row has" : " rows have") + " notes only."
    : "";
  const list = decided
    .map((r) => {
      const id = r.id,
        state = choice(id),
        ex = entry(id);
      return `<button class="linkrow ${state}" data-link="${id}"><span class="state">${glyph(id)}</span>
   <span class="text"><span class="subline"><span class="num">${id}</span>· ${decisions[state][0]}</span>
   <strong>${html(r.title)}</strong>${filled(id) ? `<p>${html(ex.note)}</p>` : ""}</span>${ICON.ChevronRight}</button>`;
    })
    .join("");
  dialog(
    "summary",
    "Decisions",
    `<div class="stats">${stats}</div>
 <p>${count} of ${DATA.rows.length} decisions made.${noteText} Your choices stay local. They don’t change code or merge PRs.</p>
 <div class="subhead"><span>${selected ? decisions[selected][0] : "Decisions and notes"}</span>${selected ? command("all-decisions", "Show all", "", "textlink") : ""}</div>
 <div class="decided">${list || `<p class="notice">${selected ? "No changes in this group yet." : "Choose Take, Skip or Needs work on a change. You can also leave a note and decide later."}</p>`}</div>`,
    command("load", "Import", "Upload", "textlink") +
      command("export", "Download JSON", "Download") +
      command("copy", "Copy for AI", "Copy", "action primary"),
    () => {
      $("dialog-foot").querySelector('[data-command="copy"]').disabled = !decided.length;
    },
  );
}
function storageDialog() {
  if (collisions.length) return resolveChanges();
  const statusText = hosted
    ? "Choices and notes save to decisions.json on this computer."
    : "This offline copy uses browser storage. Download your JSON or copy the decisions to share them with your AI assistant.";
  dialog(
    "storage",
    "Where feedback is saved",
    `<p>${statusText}</p><p>Your feedback stays on this computer.</p>
 ${issue ? `<p class="notice">${html(issue)}</p>` : ""}`,
    (issue ? command("retry-save", "Retry", "RefreshCw") : "") +
      command("load", "Import", "Upload") +
      command("export", "Download JSON", "Download", "action primary"),
  );
}
// A visible UI number is local to one list and can be reused. Check the
// entire backup before offering any write, including rows already decided.
function checkedImport(raw) {
  const blocked = () => {
    dialog("notice", "Import blocked",
      "<p>These changes don’t match this review. Open the original project and comparison to restore this backup.</p>");
    return null;
  };
  if (raw?.product !== "UI review" || !Array.isArray(raw.changes)) return blocked();
  if (raw.version === 1) {
    // Old downloads cannot prove their origin. Show both sides for manual
    // review, even when titles happen to match. Never offer automatic apply.
    const preview = raw.changes.map((item) => {
      const row = byId.get(item.id);
      const target = row ? topics.get(row.topic) + " · " + row.title : "No matching number";
      const label = decisions[item.choice || "open"]?.[0] || "Unknown";
      return '<div class="box"><h4>' + html(item.id) + ' · ' + html(label) + '</h4><p>' +
        html(item.area) + ' · ' + html(item.title) + '</p>' +
        (item.note ? '<p>' + html(item.note) + '</p>' : '') +
        '<p>Here · ' + html(target) + '</p></div>';
    }).join("");
    dialog("notice", "Review older backup",
      "<p>This file has no project or screenshot identifiers. Check the original notes and reapply decisions manually.</p>" + preview);
    return null;
  }
  if (raw.version !== 2 || !raw.entries || raw.changes.length !== Object.keys(raw.entries).length)
    return blocked();
  const seen = new Set();
  for (const item of raw.changes) {
    const row = byId.get(item?.id);
    if (!row || seen.has(row.id) || !Object.hasOwn(raw.entries, row.id) ||
        !item.identity || item.identity !== DATA.bindings?.[row.id] ||
        item.title !== (row.originalTitle ?? row.title) || item.area !== topics.get(row.topic) ||
        !equal(item, raw.entries[row.id])) return blocked();
    seen.add(row.id);
  }
  return validate(raw);
}

function loadFile(file) {
  if (!file) return;
  if (file.size > 12 * 1024 * 1024)
    return dialog("notice", "Import failed", "<p>Select a review JSON file under 12 MB.</p>");
  file
    .text()
    .then((text) => {
      const data = checkedImport(JSON.parse(text));
      if (!data) return;
      const update = [],
        replace = [];
      for (const [id, item] of Object.entries(data.entries)) {
        if (equal(entry(id), item)) continue;
        update.push({ id, before: entry(id), after: item });
        if (!equal(entry(id))) replace.push(id);
      }
      const n = update.length;
      dialog(
        "import",
        "Import decisions",
        `<p>${n ? n + (n === 1 ? " change will be updated." : " changes will be updated.") : "There are no new decisions in this file."} Rows absent from this file keep their current feedback.</p>
   ${replace.length ? `<p class="notice">This replaces the current choice and note on ${html(replace.join(", "))}.</p>` : ""}`,
        command("close", "Cancel") +
          (n ? command("apply", "Import " + n, "Upload", "action primary") : ""),
        () => {
          const apply = document.querySelector('[data-command="apply"]');
          if (!apply) return;
          apply.onclick = () => {
            if (update.some((x) => !equal(entry(x.id), x.before))) return loadFile(file);
            for (const x of update) put(entries, x.id, x.after);
            undoStack.push(update);
            changes++;
            scheduleWrite();
            closeDialog();
            $("note").value = entry(active).note;
            drawQueue(active);
            toast("Imported " + n + " changes");
          };
        },
      );
    })
    .catch(() =>
      dialog(
        "notice",
        "Import failed",
        "<p>Choose a JSON file from this review. No decisions have changed.</p>",
      ),
    );
}
function resolveChanges() {
  if (!collisions.length) {
    closeDialog();
    return;
  }
  const { id } = collisions[0];
  const local = entry(id),
    remote = saved.entries[id] || blank;
  const card = (
    name,
    x,
    which,
  ) => `<div class="box"><h4>${name} · ${decisions[x.choice || "open"][0]}</h4>
 <div class="notice">${html(x.note || "No note")}</div>${command("resolve-" + which, "Use " + name.toLowerCase())}</div>`;
  dialog(
    "conflict",
    "Choose which edit to keep",
    `<h3>${id} · ${html(byId.get(id).title)}</h3>${card("This tab", local, "local")}${card("Saved version", remote, "remote")}`,
    command("export", "Download this tab", "Download"),
    () => {
      for (const name of ["local", "remote"])
        document.querySelector('[data-command="resolve-' + name + '"]').onclick = () => {
          if (name === "remote") put(entries, id, remote);
          collisions.shift();
          changes++;
          scheduleWrite();
          $("note").value = entry(active).note;
          refreshUI();
          resolveChanges();
        };
    },
  );
}

function help() {
  const keys = [
    ...all("[data-view]", $("views")).map(btn => [btn.getAttribute("aria-label"), btn.getAttribute("aria-keyshortcuts")]),
    ["Reorder focused mode", "Alt", "←", "→"],
    ["Swap Before and After", "Space"],
    ["Take, skip, or request changes", "T", "S", "R"],
    ["Add or edit a note", "N"],
    ["Previous or next change", "←", "→"],
    ["Search the review", "/"],
    ["Next unreviewed change", "U"],
    ["Zoom in or out", "+", "−"],
    ["Fit width", "W"],
    ["Fit images", "0"],
    ["Full screen", "F"],
    ["Undo decision", navigator.userAgent.includes("Mac") ? "⌘" : "Ctrl", "Z"],
    ["Close a panel", "Esc"],
    ...(openSettings ? [["项目设置", "P"]] : []),
    ["Show shortcuts", "?"],
  ];
  dialog(
    "help",
    "Keyboard shortcuts",
    `<p>Compare each proposal with its original screenshot. Filter by area, type or decision.</p>
  <p>Choose a decision to save it. Choose it again to clear it. You can add a note at any time. Auto-next moves ahead after Take or Skip.</p>
  <h3>Keyboard shortcuts</h3><ul class="hotkeys">${keys.map(([action, ...buttons]) => `<li>${html(action)}<span>${buttons.map((k) => "<kbd>" + k + "</kbd>").join("")}</span></li>`).join("")}</ul>
  <p>Click an image to zoom. Drag a zoomed image to move both versions. In Slider view, drag the divider or focus it and use the arrow keys.</p>
  <details><summary>Icon licenses</summary>${$("licenses").innerHTML}</details>`,
    command("storage", "Saving feedback", "HardDrive") +
      command("close", "Done", "", "action primary"),
  );
}
function searchFocus() {
  if (isWide()) toggleWide(false);
  drawer(true, false);
  $("search").focus();
  $("search").select();
}
function handleKey(e) {
  const k = e.key.toLowerCase();
  if (e.isComposing || e.defaultPrevented) return;
  if (hasDialog()) return;
  if (openSettings && k === "p" && !inField(e.target) && !e.metaKey && !e.ctrlKey && !e.altKey && !e.shiftKey) {
    e.preventDefault();
    if (!e.repeat) openSettings();
    return;
  }
  if (document.body.classList.contains("drawer")) {
    if (e.key === "Escape") {
      e.preventDefault();
      drawer(false);
      return;
    }
    if (e.key === "Tab") {
      const list = all("a[href],button:not(:disabled),select,input", $("nav")).filter(
        (n) => n.getClientRects().length,
      );
      if (e.target === list.at(-1) && !e.shiftKey) {
        e.preventDefault();
        list[0].focus();
      } else if (e.target === list[0] && e.shiftKey) {
        e.preventDefault();
        list.at(-1).focus();
      }
    }
    if (!inField(e.target) && e.key !== "/") return;
  }
  if (inField(e.target)) {
    if (e.key === "Escape") {
      if (e.target === $("note")) setNote(false);
      else if (e.target === $("search")) {
        $("search").value = "";
        drawQueue(active);
        $("search").blur();
      }
      e.preventDefault();
    }
    if (e.target === $("note") && (e.metaKey || e.ctrlKey) && e.key === "Enter") {
      e.preventDefault();
      setNote(false);
    }
    if (e.target === $("search") && e.key === "Enter" && active) {
      e.preventDefault();
      navigate(active, { focus: true, preserve: true });
    }
    return;
  }
  if ((e.ctrlKey || e.metaKey) && !e.shiftKey && k === "z") {
    e.preventDefault();
    undo();
    return;
  }
  if (e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return;
  if (e.key === "Escape") {
    if (isWide()) toggleWide(false);
    else if (noteOpen) setNote(false);
    return;
  }
  if (e.key === "/") {
    e.preventDefault();
    searchFocus();
    return;
  }
  if (e.key === "?") {
    e.preventDefault();
    help();
    return;
  }
  if (!active) return;
  if (k === "u") {
    e.preventDefault();
    if (!e.repeat) nextUnreviewed();
    return;
  }
  const compareButton = e.target.closest(
    "[data-view][aria-pressed=true],[data-side-button][aria-pressed=true]",
  );
  if (e.key === " " && !compareButton && e.target.closest('button,a,input,[role="slider"]')) return;
  const key = { t: "take", s: "skip", r: "revise" }[k];
  if (key) {
    e.preventDefault();
    if (!e.repeat) vote(key);
    return;
  }
  if (k === "n") {
    e.preventDefault();
    setNote(true);
    return;
  }
  if (["arrowleft", "arrowright", "j", "k"].includes(k)) {
    if (e.target.closest('[role="slider"]')) return;
    e.preventDefault();
    move(k === "arrowleft" || k === "k" ? -1 : 1);
    return;
  }
  if (!current()?.pair) return;
  if (/^[123]$/.test(k)) {
    e.preventDefault();
    if (!e.repeat)
      switchView($("views").querySelector('[aria-keyshortcuts="' + k + '"]').dataset.view, true);
    return;
  }
  if (k === "w") {
    e.preventDefault();
    toggleWidth();
    return;
  }
  if (k === "f") {
    e.preventDefault();
    toggleWide();
    return;
  }
  if (k === " ") {
    e.preventDefault();
    if (!e.repeat) flip(1 - side);
    return;
  }
  if (k === "+" || k === "=" || k === "-" || k === "0") {
    e.preventDefault();
    magnify(k === "0" ? 0 : k === "-" ? metric.scale / 1.4 : metric.scale * 1.4);
  }
}
function listeners() {
  for (const type of ["pointerdown", "keydown"]) {
    listen(document, 
      type,
      () => {
        $("toast").hidden = true;
      },
      { capture: true },
    );
  }
  $("close-nav").onclick = () => drawer(false);
  $("open-nav").onclick = () => {
    drawer(true, false);
    $("close-nav").focus({ preventScroll: true });
  };
  $("veil").onclick = () => drawer(false);
  $("appearance").onchange = (e) => {
    prefs.theme = e.target.value;
    savePrefs();
    drawTheme();
  };
  $("feedback").onclick = () => setNote(!noteOpen);
  $("done").onclick = () => setNote(false);
  $("undo").onclick = undo;
  for (const control of [$("auto"), $("auto-mini")]) {
    control.checked = !!prefs.auto;
    control.onchange = () => {
      prefs.auto = control.checked;
      $("auto-mini").checked = $("auto").checked = prefs.auto;
      savePrefs();
    };
  }
  $("back").onclick = () => history.back();
  $("note").oninput = () => {
    const was = filled(active);
    change(active, { note: $("note").value }, false, 220);
    keepActive = !match(current());
    votesUI();
    progress();
    if (filled(active) !== was) renderList();
  };
  $("note").onblur = () => syncWrite();
  $("search").oninput = () => drawQueue();
  $("clear").onclick = () => {
    $("search").value = "";
    drawQueue();
    $("search").focus();
  };
  $("filter").onclick = () => {
    const open = $("filters").hidden;
    show($("filters"), open);
    expand($("filter"), open);
  };
  for (const id of ["area", "priority", "status"]) $(id).onchange = () => drawQueue();
  $("reset").onclick = $("show-all").onclick = () => {
    const same = active;
    clearFilters();
    drawQueue(same);
  };
  $("summary").onclick = $("progress").onclick = () => {
    if (drawerSize.matches) drawer(false, false);
    summary();
  };
  $("help").onclick = help;
  $("dismiss").onclick = closeDialog;
  $("dialog").onclose = () => (dialogKind = "");
  $("dialog").onclick = (e) => {
    if (e.target !== $("dialog")) return;
    const rect = e.target.getBoundingClientRect();
    if (
      e.clientX < rect.left ||
      e.clientX > rect.right ||
      e.clientY < rect.top ||
      e.clientY > rect.bottom
    )
      closeDialog();
  };
  $("save").onclick = storageDialog;
  $("identifier").onclick = () => copyText(active, () => toast("Copied " + active));
  $("import").onchange = () => {
    const f = $("import").files[0];
    $("import").value = "";
    loadFile(f);
  };
  listen(document, "click", (e) => {
    const btn = e.target.closest("button");
    if (!btn || btn.disabled) return;
    const d = btn.dataset;
    if (d.row) navigate(d.row, { preserve: true, focus: drawerSize.matches });
    if (d.link) visit(d.link);
    if (d.summary) summary(d.summary);
    if (d.go) move(+d.go);
    if (d.choice) vote(d.choice);
    if (d.command) {
      const actions = {
        export: download,
        copy: () => copyText(reportText(), () => flashButton(btn, "Copied")),
        load: () => $("import").click(),
        "retry-save": () => {
          closeDialog();
          void syncRead();
        },
        resolve: resolveChanges,
        storage: storageDialog,
        "all-decisions": () => summary(),
        close: closeDialog,
      };
      actions[d.command]?.();
    }
  });
  listen(document, "keydown", handleKey);
  listen(window, "hashchange", restoreRoute);
  listen(window, "popstate", restoreRoute);
  listen(drawerSize, "change", screenSize);
  listen(mobile, "change", () => displayCanvas(true));
}
async function boot() {
  for (const el of all("[data-icon]")) {
    if (!ICON[el.dataset.icon]) throw Error("Missing icon");
    el.insertAdjacentHTML("afterbegin", ICON[el.dataset.icon]);
  }
  for (const btn of all("button[aria-label]:not([title])"))
    btn.title = btn.getAttribute("aria-label");
  $("shell").inert = true;
  drawTheme();
  screenSize();
  initImages();
  await load();
  if (signal.aborted) return;
  $("shell").inert = false;
  initQueue();
  listeners();
}
await boot();
if (!signal.aborted && current()?.pair) {
  const savedPosition = localRead(prefsKey + ":position", null);
  if (savedPosition?.id === active && Number.isFinite(savedPosition.wipe)) {
    // The divider belongs to the capture even if another workspace selected Flip.
    wipe=clamp(savedPosition.wipe,0,100);
    if(view==="wipe")slide(wipe);
  }
  if (savedPosition?.id === active && savedPosition.view === view &&
      savedPosition.width === innerWidth && savedPosition.height === innerHeight &&
      Array.isArray(savedPosition.point) && savedPosition.point.length===2 &&
      savedPosition.point.every(Number.isFinite) && Number.isFinite(savedPosition.zoom)) {
    ({point,zoom}=savedPosition);
    fitWidth=!!savedPosition.fitWidth;
    autoFocus=!!savedPosition.autoFocus && !!focusedRegion();
    side=savedPosition.side===0 ? 0 : 1;
    displayCanvas();
    $("queue").scrollTop=savedPosition.scroll;
    $("content").scrollTop=savedPosition.position;
  }
  const rememberPosition=()=> {
    if(!current()?.pair)return;
    localWrite(prefsKey + ":position", {id:active,view,side,zoom,fitWidth,autoFocus,point,wipe,
      width:innerWidth,height:innerHeight,scroll:$("queue").scrollTop,position:$("content").scrollTop});
  }
  signal.addEventListener("abort",rememberPosition,{once:true});
  listen(window,"pagehide",rememberPosition);
}

signal.addEventListener("abort",()=>{ clearTimeout(delayed); clearTimeout(noticeTimer) },{once:true});
return { toast, closeDrawer:()=>{if(drawerSize.matches)drawer(false,false)},
  refresh:()=>{if(!issue && !collisions.length)return syncRead()},
  canLeave:()=>!(needsSave() || sending || refreshing || collisions.length || issue || noteOpen || hasDialog()),
  flush:async()=>{await syncWrite();return !(needsSave()||sending||collisions.length||issue)} };
};
