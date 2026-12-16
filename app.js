/* ことば帳 - local-first Japanese vocabulary app */
const STORAGE_KEY = "kotobacho_data_v1";

let appData = loadData();
let session = { queue: [], index: 0, direction: "kanji-hira", answerType: "choice", current: null, answered: false, question: null };
let toastTimer;

function nowISO(){ return new Date().toISOString(); }
function loadData(){
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
    if(saved && Array.isArray(saved.words)) return {...saved, words:saved.words};
  } catch(e){ console.warn("저장 데이터 읽기 실패", e); }
  const createdAt = nowISO();
  const initial = {version:1, createdAt, lastBackupAt:null, restoredFrom:null, words:[]};
  localStorage.setItem(STORAGE_KEY, JSON.stringify(initial));
  return initial;
}
function persist(){ localStorage.setItem(STORAGE_KEY, JSON.stringify(appData)); renderWords(); renderBackupMeta(); }
function escapeHTML(value){ return String(value ?? "").replace(/[&<>"']/g, c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c])); }
function formatDate(value){ if(!value) return "-"; return new Intl.DateTimeFormat("ko-KR",{dateStyle:"medium",timeStyle:"short"}).format(new Date(value)); }
function showToast(message){ const el=document.getElementById("toast"); el.textContent=message; el.classList.add("show"); clearTimeout(toastTimer); toastTimer=setTimeout(()=>el.classList.remove("show"),2800); }

function goPage(name){
  document.querySelectorAll(".page").forEach(p=>p.classList.remove("active"));
  const page=document.getElementById(`page-${name}`); if(page) page.classList.add("active");
  document.querySelectorAll(".nav-link").forEach(b=>b.classList.toggle("active",b.dataset.page===name));
  document.getElementById("mainNav").classList.remove("open");
  window.scrollTo({top:0,behavior:"smooth"});
}
document.querySelectorAll("[data-page]").forEach(el=>el.addEventListener("click",e=>{e.preventDefault();goPage(el.dataset.page);}));
document.getElementById("menuToggle").addEventListener("click",()=>document.getElementById("mainNav").classList.toggle("open"));

function renderWords(){
  const q=document.getElementById("searchInput").value.trim().toLowerCase();
  const status=document.getElementById("statusFilter").value;
  const words=appData.words.filter(w=>(status==="all"||w.status===status)&&[w.kanji,w.hiragana,w.meaning].some(v=>String(v).toLowerCase().includes(q)));
  document.getElementById("wordCount").textContent=appData.words.length;
  document.getElementById("emptyState").style.display=words.length?"none":"block";
  const tbody=document.getElementById("wordTableBody");
  tbody.innerHTML=words.map(w=>`<tr>
    <td>${escapeHTML(w.kanji)}</td><td>${escapeHTML(w.hiragana)}</td><td>${escapeHTML(w.meaning)}</td>
    <td><span class="status-pill ${w.status==="memorized"?"memorized":""}">${w.status==="memorized"?"암기":"미암기"}</span></td>
    <td><div class="row-actions"><button class="small-action" data-edit="${w.id}">수정</button><button class="small-action" data-delete="${w.id}">삭제</button></div></td>
  </tr>`).join("");
  tbody.querySelectorAll("[data-delete]").forEach(b=>b.addEventListener("click",()=>deleteWord(b.dataset.delete)));
  tbody.querySelectorAll("[data-edit]").forEach(b=>b.addEventListener("click",()=>editWord(b.dataset.edit)));
}
document.getElementById("searchInput").addEventListener("input",renderWords);
document.getElementById("statusFilter").addEventListener("change",renderWords);

function addWords(items){
  let added=0, skipped=0;
  for(const item of items){
    const kanji=String(item.kanji||"").trim(), hiragana=String(item.hiragana||"").trim(), meaning=String(item.meaning||"").trim();
    if(!kanji||!hiragana||!meaning){skipped++;continue;}
    if(appData.words.some(w=>w.kanji===kanji)){skipped++;continue;}
    appData.words.push({id:crypto.randomUUID?crypto.randomUUID():`${Date.now()}_${Math.random()}`,kanji,hiragana,meaning,status:"unmemorized",createdAt:nowISO()}); added++;
  }
  persist(); return {added,skipped};
}
function deleteWord(id){ const word=appData.words.find(w=>w.id===id); if(!word)return; if(!confirm(`「${word.kanji}」 단어를 삭제할까요?`))return; appData.words=appData.words.filter(w=>w.id!==id);persist();showToast("단어를 삭제했어요.");}
function editWord(id){
  const w=appData.words.find(x=>x.id===id);if(!w)return;
  const kanji=prompt("한자",w.kanji);if(kanji===null)return;
  const hiragana=prompt("히라가나 발음",w.hiragana);if(hiragana===null)return;
  const meaning=prompt("한글 뜻",w.meaning);if(meaning===null)return;
  if(!kanji.trim()||!hiragana.trim()||!meaning.trim()){showToast("세 항목을 모두 입력해 주세요.");return;}
  w.kanji=kanji.trim();w.hiragana=hiragana.trim();w.meaning=meaning.trim();persist();showToast("단어를 수정했어요.");
}

const modal=document.getElementById("textModal");
function closeModal(){modal.hidden=true;}
document.getElementById("openTextModal").addEventListener("click",()=>{modal.hidden=false;document.getElementById("bulkText").focus();});
document.getElementById("closeTextModal").addEventListener("click",closeModal);
document.getElementById("cancelText").addEventListener("click",closeModal);
modal.addEventListener("click",e=>{if(e.target===modal)closeModal();});
document.getElementById("addTextWords").addEventListener("click",()=>{
  const raw=document.getElementById("bulkText").value.trim();if(!raw){showToast("단어를 입력해 주세요.");return;}
  const lines=raw.split(/\r?\n/).filter(x=>x.trim());
  const items=lines.map(line=>{const parts=line.split("\t");return {kanji:parts[0],hiragana:parts[1],meaning:parts.slice(2).join(" ").trim()};});
  const malformed=items.filter(x=>!x.kanji||!x.hiragana||!x.meaning).length;
  if(malformed){showToast(`${malformed}개 줄의 탭 구분을 확인해 주세요.`);return;}
  const result=addWords(items);document.getElementById("bulkText").value="";closeModal();showToast(`${result.added}개 추가, ${result.skipped}개 건너뜀`);
});

// PDF.js layout-aware extraction. Coordinates help distinguish columns and repeated headers/footers.
async function extractPdfLines(file){
  if(!window.pdfjsLib) throw new Error("PDF 읽기 모듈을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.");
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const pdf=await pdfjsLib.getDocument({data:await file.arrayBuffer()}).promise;
  const pages=[];
  for(let pageNo=1;pageNo<=pdf.numPages;pageNo++){
    const page=await pdf.getPage(pageNo), content=await page.getTextContent(), viewport=page.getViewport({scale:1});
    const items=content.items.filter(x=>x.str&&x.str.trim()).map(x=>({text:x.str.trim(),x:x.transform?.[4]||0,y:x.transform?.[5]||0,width:x.width||0}));
    const groups=[];
    for(const item of items){
      let group=groups.find(g=>Math.abs(g.y-item.y)<3.2);
      if(!group){group={y:item.y,items:[]};groups.push(group);}
      group.items.push(item);
    }
    const lines=groups.map(g=>{
      g.items.sort((a,b)=>a.x-b.x);let text="",prev=null;
      for(const it of g.items){
        if(prev){const gap=it.x-(prev.x+prev.width);text+=(gap>7?"\t":gap>2?" ":"");}
        text+=it.text;prev=it;
      }
      return {page:pageNo,y:g.y,pageHeight:viewport.height,text:text.replace(/\s+/g,m=>m.includes("\t")?"\t":" ").trim()};
    }).filter(x=>x.text);
    pages.push(...lines);
  }
  return {pages,totalPages:pdf.numPages};
}
const RX={
  hira:/^[\u3040-\u309Fー・\s]+$/u,
  korean:/[\uAC00-\uD7A3]/u,
  kanji:/[\u3400-\u4DBF\u4E00-\u9FFF々]/u,
  japanese:/[\u3040-\u30FF\u3400-\u4DBF\u4E00-\u9FFF]/u
};
function cleanCell(v){return String(v||"").replace(/[※＊*†‡]/g,"").replace(/^[-・●■□\s]+|[-・●■□\s]+$/g,"").trim();}
function looksLikeNoise(line){
  const t=line.trim();
  if(!t||/^\d{1,4}(\s*[/／-]\s*\d{1,4})?$/.test(t))return true;
  if(/^(第\s*\d+\s*[課章回]|目次|索引|解答|정답|목차|차례|학습목표)/i.test(t))return true;
  if(/copyright|all rights reserved|무단 복제|출판|出版社|ページ|page\s*\d+/i.test(t))return true;
  if(t.length>100)return true;
  return false;
}
function parseCandidateLine(line){
  const raw=line.text;
  if(looksLikeNoise(raw))return null;
  let cells=raw.includes("\t")?raw.split(/\t+/).map(cleanCell):raw.split(/\s{2,}/).map(cleanCell);
  cells=cells.filter(Boolean);
  if(cells.length<3)return null;
  // Most common layout: Japanese headword, hiragana reading, Korean gloss.
  let kanji="",hiragana="",meaning="";
  for(let i=0;i<cells.length-2;i++){
    const a=cells[i],b=cells[i+1],c=cells.slice(i+2).join(" ");
    if(RX.japanese.test(a)&&RX.hira.test(b)&&RX.korean.test(c)){kanji=a;hiragana=b;meaning=c;break;}
  }
  if(!kanji||!hiragana||!meaning)return null;
  if(kanji.length>24||hiragana.length>30||meaning.length>70)return null;
  const confidence=(RX.kanji.test(kanji)?0.96:0.78)+(meaning.length>30?-0.15:0);
  return {kanji,hiragana,meaning,confidence:Math.max(0.55,Math.min(0.99,confidence)),page:line.page,source:raw};
}
function buildPdfCandidates(extracted){
  const counts=new Map();
  for(const line of extracted.pages){const key=line.text.replace(/\s+/g," ").trim();counts.set(key,(counts.get(key)||0)+1);}
  const candidates=[],seen=new Set();let excluded=0;
  for(const line of extracted.pages){
    const key=line.text.replace(/\s+/g," ").trim();
    const nearEdge=line.y<38||line.y>line.pageHeight-38;
    if(looksLikeNoise(key)||(counts.get(key)>1&&nearEdge)){excluded++;continue;}
    const candidate=parseCandidateLine(line);
    if(!candidate){excluded++;continue;}
    const dedupe=`${candidate.kanji}|${candidate.hiragana}|${candidate.meaning}`;
    if(seen.has(dedupe)){excluded++;continue;}
    seen.add(dedupe);candidates.push(candidate);
  }
  return {candidates,excluded};
}
let pendingPdfCandidates=[];
function closePdfReview(){document.getElementById("pdfReviewModal").hidden=true;pendingPdfCandidates=[];}
function renderPdfReview(candidates,excluded,fileName){
  pendingPdfCandidates=candidates;
  const tbody=document.getElementById("pdfReviewRows");
  document.getElementById("pdfReviewSummary").textContent=`${fileName} · 후보 ${candidates.length}개 · 제외한 줄 ${excluded}개. 등록할 항목을 확인하세요.`;
  document.getElementById("reviewCount").textContent=`후보 ${candidates.length}개`;
  document.getElementById("selectAllCandidates").checked=true;
  if(!candidates.length){tbody.innerHTML='<tr><td colspan="5" class="review-empty">단어 후보를 찾지 못했습니다. 텍스트형 PDF인지, 단어가 한자·히라가나·뜻 순서로 정렬되어 있는지 확인해 주세요.</td></tr>';}
  else tbody.innerHTML=candidates.map((w,i)=>`<tr data-review-row="${i}">
    <td><input type="checkbox" class="candidate-check" checked aria-label="${escapeHTML(w.kanji)} 등록"></td>
    <td><input type="text" data-field="kanji" value="${escapeHTML(w.kanji)}"></td>
    <td><input type="text" data-field="hiragana" value="${escapeHTML(w.hiragana)}"></td>
    <td><input type="text" data-field="meaning" value="${escapeHTML(w.meaning)}"></td>
    <td><span class="review-badge ${w.confidence<0.85?"review-low":""}">${w.confidence<0.85?"확인 필요":"형식 일치"}</span></td>
  </tr>`).join("");
  document.getElementById("pdfReviewModal").hidden=false;
}
document.getElementById("closePdfReview").addEventListener("click",closePdfReview);
document.getElementById("cancelPdfReview").addEventListener("click",closePdfReview);
document.getElementById("pdfReviewModal").addEventListener("click",e=>{if(e.target.id==="pdfReviewModal")closePdfReview();});
document.getElementById("selectAllCandidates").addEventListener("change",e=>document.querySelectorAll(".candidate-check").forEach(c=>c.checked=e.target.checked));
document.getElementById("confirmPdfImport").addEventListener("click",()=>{
  const rows=[...document.querySelectorAll("#pdfReviewRows tr[data-review-row]")];
  const items=[];
  for(const row of rows){if(!row.querySelector(".candidate-check")?.checked)continue;
    const item={};row.querySelectorAll("[data-field]").forEach(input=>item[input.dataset.field]=input.value.trim());
    if(item.kanji&&item.hiragana&&item.meaning)items.push(item);
  }
  if(!items.length){showToast("등록할 단어를 선택해 주세요.");return;}
  const result=addWords(items);closePdfReview();showToast(`${result.added}개 추가, ${result.skipped}개 중복 또는 형식 오류로 제외`);
});
document.getElementById("pdfInput").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  if(file.type!=="application/pdf"){showToast("PDF 파일만 선택할 수 있어요.");return;}
  const button=document.querySelector(".file-button");button.style.opacity=".55";
  showToast("PDF의 글자와 배치를 분석하고 있어요.");
  try{
    const extracted=await extractPdfLines(file);
    if(!extracted.pages.length)throw new Error("PDF에서 텍스트를 읽지 못했습니다. 스캔 이미지 PDF는 OCR이 필요합니다.");
    const result=buildPdfCandidates(extracted);
    renderPdfReview(result.candidates,result.excluded,file.name);
  }catch(err){alert(err.message);}
  finally{button.style.opacity="1";}
});

function getDirection(){
  const value=document.querySelector('input[name="direction"]:checked')?.value||"kanji-hira";
  return value==="random"?["kanji-hira","hira-kanji","korean-hira","hira-korean","korean-kanji","kanji-korean"][Math.floor(Math.random()*6)]:value;
}
const directions={
  "kanji-hira":{q:"kanji",a:"hiragana",hint:"한자를 보고 히라가나 발음을 고르세요.",label:"한자 → 히라가나"},
  "hira-kanji":{q:"hiragana",a:"kanji",hint:"히라가나를 보고 한자 표기를 고르세요.",label:"히라가나 → 한자"},
  "korean-hira":{q:"meaning",a:"hiragana",hint:"한글 뜻을 보고 히라가나 발음을 고르세요.",label:"한글 뜻 → 히라가나"},
  "hira-korean":{q:"hiragana",a:"meaning",hint:"히라가나를 보고 한글 뜻을 고르세요.",label:"히라가나 → 한글 뜻"},
  "korean-kanji":{q:"meaning",a:"kanji",hint:"한글 뜻을 보고 한자 표기를 고르세요.",label:"한글 뜻 → 한자"},
  "kanji-korean":{q:"kanji",a:"meaning",hint:"한자를 보고 한글 뜻을 고르세요.",label:"한자 → 한글 뜻"}
};
function shuffle(array){return [...array].sort(()=>Math.random()-.5);}
function startStudy(){
  if(!appData.words.length){showToast("먼저 단어 목록에 단어를 추가해 주세요.");goPage("words");return;}
  const only=document.getElementById("onlyUnmemorized").checked;
  const pool=appData.words.filter(w=>!only||w.status==="unmemorized");
  if(!pool.length){showToast("학습할 미암기 단어가 없습니다.");return;}
  const answerType=document.querySelector('input[name="answerType"]:checked').value;
  if(answerType==="choice" && pool.length<4){showToast("4지선다 학습에는 출제 대상 단어가 4개 이상 필요합니다.");return;}
  session={queue:shuffle(pool),index:0,direction:document.querySelector('input[name="direction"]:checked').value,answerType,current:null,answered:false,question:null};
  goPage("session");renderQuestion();
}
document.getElementById("startStudy").addEventListener("click",startStudy);
document.getElementById("endStudy").addEventListener("click",()=>goPage("study"));
function renderQuestion(){
  session.completed=false;
  document.getElementById("toggleMemorized").style.display="";
  const word=session.queue[session.index];if(!word){finishStudy();return;}
  session.current=word;session.answered=false;
  const direction=getDirection(),config=directions[direction];session.question={direction,config};
  document.getElementById("progressLabel").textContent=`${session.index+1} / ${session.queue.length}`;
  document.getElementById("progressBar").style.width=`${(session.index/session.queue.length)*100}%`;
  document.getElementById("questionTypeLabel").textContent=config.label;
  document.getElementById("questionPrompt").textContent=word[config.q];
  document.getElementById("questionHint").textContent=config.hint;
  document.getElementById("feedback").textContent="";document.getElementById("feedback").className="feedback";
  document.getElementById("nextWord").disabled=true;
  document.getElementById("toggleMemorized").textContent=word.status==="unmemorized"?"미암기":"암기";
  const area=document.getElementById("answerArea");area.innerHTML="";
  if(session.answerType==="choice"){
    const distractors=shuffle(appData.words.filter(w=>w.id!==word.id)).slice(0,3);
    const options=shuffle([word,...distractors]).map(w=>w[config.a]);
    area.innerHTML=`<div class="answer-options">${options.map((v,i)=>`<button class="answer-option" data-answer="${i}">${escapeHTML(v)}</button>`).join("")}</div>`;
    area.querySelectorAll("button").forEach((b,i)=>b.addEventListener("click",()=>checkAnswer(options[i],b)));
  }else{
    area.innerHTML=`<div class="written-row"><input id="writtenAnswer" type="text" autocomplete="off" placeholder="정답 입력"><button class="button button-secondary" id="submitWritten">확인</button></div>`;
    const input=document.getElementById("writtenAnswer");document.getElementById("submitWritten").addEventListener("click",()=>checkAnswer(input.value.trim()));
    input.addEventListener("keydown",e=>{if(e.key==="Enter")checkAnswer(input.value.trim());});input.focus();
  }
}
function normalizeAnswer(v){return String(v||"").trim().replace(/\s+/g,"").toLowerCase();}
function checkAnswer(value,button){
  if(session.answered)return;const correct=session.current[session.question.config.a];const ok=normalizeAnswer(value)===normalizeAnswer(correct);
  session.answered=true;
  const feedback=document.getElementById("feedback");feedback.className=`feedback ${ok?"good":"bad"}`;
  feedback.textContent=ok?"정답입니다.":"아쉬워요. 정답은 "+correct+" 입니다.";
  if(ok)session.current.status="memorized";
  if(session.answerType==="choice"){
    document.querySelectorAll(".answer-option").forEach(b=>{b.disabled=true;if(normalizeAnswer(b.textContent)===normalizeAnswer(correct))b.classList.add("correct");else if(b===button)b.classList.add("wrong");});
  }else{document.getElementById("writtenAnswer").disabled=true;document.getElementById("submitWritten").disabled=true;}
  document.getElementById("toggleMemorized").textContent=session.current.status==="unmemorized"?"미암기":"암기";
  persist();document.getElementById("nextWord").disabled=false;
}
document.getElementById("toggleMemorized").addEventListener("click",()=>{
  if(!session.current)return;session.current.status=session.current.status==="unmemorized"?"memorized":"unmemorized";
  document.getElementById("toggleMemorized").textContent=session.current.status==="unmemorized"?"미암기":"암기";persist();
});
document.getElementById("nextWord").addEventListener("click",()=>{if(session.completed){goPage("study");return;}session.index++;if(session.index<session.queue.length)renderQuestion();else finishStudy();});
function finishStudy(){
  session.completed=true;
  document.getElementById("progressBar").style.width="100%";
  document.getElementById("questionTypeLabel").textContent="STUDY COMPLETE";
  document.getElementById("questionPrompt").textContent="학습 완료";
  document.getElementById("questionHint").textContent=`${session.queue.length}개 단어를 확인했어요.`;
  document.getElementById("answerArea").innerHTML="";
  document.getElementById("feedback").textContent="단어 목록에서 암기 상태를 확인할 수 있습니다.";
  document.getElementById("toggleMemorized").style.display="none";
  const next=document.getElementById("nextWord");next.disabled=false;next.textContent="설정으로 돌아가기";
}

function renderBackupMeta(){
  const label=appData.restoredFrom?`복원 파일: ${appData.restoredFrom}`:`최초 생성: ${formatDate(appData.createdAt)}`;
  document.getElementById("backupMeta").textContent=label;
}
document.getElementById("backupButton").addEventListener("click",()=>{
  const date=new Date();const pad=n=>String(n).padStart(2,"0");
  const filename=`kotobacho_backup_${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}_${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}.json`;
  appData.lastBackupAt=nowISO();persist();
  const blob=new Blob([JSON.stringify(appData,null,2)],{type:"application/json"});
  const url=URL.createObjectURL(blob);const a=document.createElement("a");a.href=url;a.download=filename;a.click();URL.revokeObjectURL(url);
  showToast("단어장 백업 파일을 만들었어요.");
});
document.getElementById("restoreInput").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  if(!confirm("현재 단어장을 백업 파일의 내용으로 교체할까요?"))return;
  try{
    const parsed=JSON.parse(await file.text());
    if(!parsed||!Array.isArray(parsed.words)||!parsed.words.every(w=>w.kanji&&w.hiragana&&w.meaning))throw new Error("올바른 단어장 백업 파일이 아닙니다.");
    appData={version:1,createdAt:parsed.createdAt||nowISO(),lastBackupAt:parsed.lastBackupAt||null,restoredFrom:file.name,words:parsed.words.map(w=>({...w,status:w.status==="memorized"?"memorized":"unmemorized"}))};
    persist();showToast("백업 파일을 복원했어요.");
  }catch(err){alert(err.message);}
});

renderWords();renderBackupMeta();
