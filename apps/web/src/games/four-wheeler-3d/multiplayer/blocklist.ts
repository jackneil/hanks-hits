/**
 * The words the chat and nickname filters remove. ROT13-encoded on purpose:
 * this repo is read aloud next to kids, so the list should not sit there in
 * plain text. textFilter.ts decodes it once at load. To add a word, encode it
 * with ROT13 (a<->n, b<->o, ...) and add it to the right list.
 *
 * STEMS match anywhere inside a word (minus ALLOWLIST in textFilter.ts).
 * WORDS match whole words only, so "class" and "pass" never trip "ass".
 * PHRASES match across words.
 */
export const STEMS = ["shpx","shx","shd","cuhpx","cuhx","fuvg","phag","avttre","avttn","avtt","snttbg","sntbg","ovgpu","ovngpu","juber","fyhg","cbea","qvyqb","jnax","gjng","wvmm","zbgures","nffubyr","cravf","intvan","obbo","ergneq","chffl","chffvrf","onfgneq","obyybpx","oybjwbo","unaqwbo","gvggvrf","betnfz","uragnv","encvfg","zbyrfg","crqb"];
export const WORDS = ["spx","spxvat","sx","sxvat","fug","fulg","ogpu","nff","nffrf","nefr","nmm","qhzonff","wnpxnff","fznegnff","onqnff","nffung","qvpx","qvpxf","qvx","pbpx","pbpxf","pbx","gvg","gvgf","gvggl","gjngf","phz","phzzvat","frk","frkl","frkgvat","ahqr","ahqrf","anxrq","ubeal","obare","zvys","afsj","kkk","encr","encrq","encvat","snt","sntf","qlxr","ubzb","fcvp","fcvpx","puvax","xvxr","tbbx","pbba","ornare","jrgonpx","genaal","gbjryurnq","enturnq","qnza","qnzzvg","qnzavg","tbqqnza","uryy","penc","penccl","cvff","cvffrq","ohyypenc","qbhpur","qbhpuront","cevpx","fynt","fxnax","gubg","xlf","fgsh","jgs","bzst","tgsb","sphx","sphxvat","frttf","frpxf","avoon","avoore","gneq","gneqf","xarrtebj","xarrtebjf","arrtebj","ubr","ubrf","ovfu","ovbgpu","ovbgpurf","zs","zsre","frtf"];
export const PHRASES = ["xvyy lbhefrys","xvyy hefrys","tb qvr"];
