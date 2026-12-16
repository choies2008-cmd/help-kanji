/* ことば帳 - local-first Japanese vocabulary app */
const STORAGE_KEY = "kotobacho_data_v1";
const API_KEY_STORAGE = "kotobacho_gemini_key";
const MODEL = "gemini-2.5-flash";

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

async function extractPdfText(file){
  if(!window.pdfjsLib) throw new Error("PDF 읽기 모듈을 불러오지 못했습니다. 인터넷 연결을 확인해 주세요.");
  pdfjsLib.GlobalWorkerOptions.workerSrc="https://cdnjs.cloudflare.com/ajax/libs/pdf.js/3.11.174/pdf.worker.min.js";
  const buffer=await file.arrayBuffer();const pdf=await pdfjsLib.getDocument({data:buffer}).promise;
  let text="";
  for(let i=1;i<=pdf.numPages;i++){const page=await pdf.getPage(i);const content=await page.getTextContent();text+=content.items.map(x=>x.str).join(" ")+"\n";}
  return text.trim();
}
async function parseWithGemini(text){
  const key=localStorage.getItem(API_KEY_STORAGE);if(!key)throw new Error("먼저 설정 페이지에서 Google AI API 키를 저장해 주세요.");
  const chunks=[];const max=14000;for(let i=0;i<text.length;i+=max)chunks.push(text.slice(i,i+max));
  let all=[];
  for(let i=0;i<chunks.length;i++){
    const prompt=`다음 일본어 학습 자료에서 단어 목록을 추출해 JSON 배열로만 반환하세요. 각 객체는 kanji(표기), hiragana(정확한 히라가나 읽기), meaning(간결한 한국어 뜻) 필드를 가져야 합니다. 예문 전체나 문장, 문법 설명, 중복 항목, 고유명사로 보이는 항목은 제외하고 단어만 추출하세요. 한자 표기가 없는 단어는 원문 표기를 kanji 필드에 넣으세요. 읽기가 확실하지 않은 항목은 제외하세요. 마크다운 코드블록 없이 JSON만 출력하세요.\n\n자료 (${i+1}/${chunks.length}):\n${chunks[i]}`;
    const response=await fetch(`https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent`,{
      method:"POST",headers:{"Content-Type":"application/json","x-goog-api-key":key},
      body:JSON.stringify({contents:[{parts:[{text:prompt}]}],generationConfig:{temperature:0.1,responseMimeType:"application/json"}})
    });
    const data=await response.json();
    if(!response.ok)throw new Error(data.error?.message||`Gemini API 오류 (${response.status})`);
    const output=data.candidates?.[0]?.content?.parts?.map(p=>p.text||"").join("")||"";
    let parsed;try{parsed=JSON.parse(output.replace(/^```(?:json)?\s*/i,"").replace(/\s*```$/,""));}catch(e){throw new Error("AI 응답을 단어 목록으로 변환하지 못했습니다. PDF 내용을 확인해 주세요.");}
    if(Array.isArray(parsed))all=all.concat(parsed);else if(Array.isArray(parsed.words))all=all.concat(parsed.words);
  }
  return all;
}
document.getElementById("pdfInput").addEventListener("change",async e=>{
  const file=e.target.files[0];e.target.value="";if(!file)return;
  if(file.type!=="application/pdf"){showToast("PDF 파일만 선택할 수 있어요.");return;}
  const button=document.querySelector(".file-button");button.style.opacity=".55";
  showToast("PDF 텍스트를 읽고 있어요. 잠시 기다려 주세요.");
  try{
    const text=await extractPdfText(file);if(!text){throw new Error("PDF에서 텍스트를 추출하지 못했습니다. 스캔 이미지 PDF는 현재 지원하지 않습니다.");}
    const words=await parseWithGemini(text);if(!words.length)throw new Error("추출된 단어가 없습니다.");
    const result=addWords(words);showToast(`${result.added}개 단어를 추가했어요. ${result.skipped}개는 중복 또는 형식 오류로 제외했어요.`);
  }catch(err){alert(err.message); }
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

document.getElementById("apiKeyInput").value=localStorage.getItem(API_KEY_STORAGE)||"";
document.getElementById("saveApiKey").addEventListener("click",()=>{const key=document.getElementById("apiKeyInput").value.trim();if(!key){localStorage.removeItem(API_KEY_STORAGE);showToast("API 키를 삭제했어요.");return;}localStorage.setItem(API_KEY_STORAGE,key);showToast("API 키를 이 브라우저에 저장했어요.");});
document.getElementById("toggleApiKey").addEventListener("click",()=>{const input=document.getElementById("apiKeyInput");input.type=input.type==="password"?"text":"password";document.getElementById("toggleApiKey").textContent=input.type==="password"?"표시":"숨기기";});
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
